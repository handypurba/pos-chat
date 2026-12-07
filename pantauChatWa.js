// Baca status "sudah/belum dibalas" dari chat list WhatsApp Web & Shopee Seller Center, dan
// status koneksi sederhana tiap tab (WA/Shopee/Tokped) — dipakai main.js buat lapor berkala ke
// pos.hanmar.id (lihat PosChatStatusController). Riset struktur DOM WA dilakukan manual (Agustus
// 2026): tiap baris kontak = [data-testid="cell-frame-container"]; kalau ada ikon status
// kirim/dibaca (title mengandung "read"/"check"/dst) di baris itu, berarti pesan TERAKHIR
// dikirim OLEH kita (sudah dibalas) — kalau tidak ada, pesan terakhir MASUK dari lawan chat
// (belum dibalas).
//
// Shopee diriset manual juga (6 Sep 2026, dari outerHTML yang dikirim owner): tiap baris kontak
// = [data-cy="webchat-conversation-cell-container"], nama & waktu & cuplikan pesan masing-masing
// punya data-cy sendiri (stabil, bukan hash acak seperti class CSS-nya). Tanda "sudah dibalas"
// = elemen SETELAH [data-cy="webchat-conversation-cell-message"] (kotak ikon centang/pin di
// kanan pesan) ADA ISINYA; kalau kosong berarti pesan terakhir dari pelanggan (belum dibalas).
// Sengaja tidak pakai nama class-nya sendiri (mis. ".qOuhYMblK-") karena class hash begini biasa
// berubah tiap Shopee update frontend-nya -- pakai posisi relatif dari data-cy yang stabil.
//
// Tokped/TikTok Seller Center diriset manual juga (6 Sep 2026): nama kontak ada di
// [data-testid="chat.chatroom.conversation_card_username"], waktu di elemen <time
// class="chatd-time">. TIDAK ada tanda "belum dibalas" yang kelihatan dari 1 baris chat saja
// (beda dari WA/Shopee) -- satu-satunya cara yang ditemukan adalah folder filter bawaan
// "Belum dibalas" di sidebar (data-uid="menu.item_chat_v2-menu-UNREPLIED"), yang cuma bisa
// dibuka dengan KLIK (bukan URL terpisah, SPA). Konsekuensinya: bacaBelumDibalasTokped() klik
// folder itu, baca isinya, lalu klik balik ke folder semula secepatnya (~1 detik) -- disengaja
// owner (6 Sep 2026) walau berarti tab Tokped POS Chat bisa sempat "berkedip" pindah folder
// tiap ~30 detik kalau admin sedang pakai tab itu manual bersamaan.

const SKRIP_EKSTRAK_WA = `
(function () {
    function dumpBaris(el) {
        const potongan = [];
        // Ikon avatar grup (dipakai deteksi "ini grup, bukan kontak personal" -- lihat
        // analisisBarisWa) -- WhatsApp Web pakai data-icon="default-group" di SVG avatar kalau
        // grupnya TIDAK punya foto custom. Dicek terpisah dari loop teks di bawah karena SVG
        // tidak punya title/aria-label/teks langsung yang biasa ditangkap.
        const adaIkonGrup = !!el.querySelector('[data-icon*="group" i]');
        el.querySelectorAll('*').forEach((node) => {
            const teks = (node.getAttribute('title') || node.getAttribute('aria-label') || '').trim();
            const langsung = Array.from(node.childNodes)
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent.trim())
                .join('');
            if (teks || langsung) potongan.push({ tag: node.tagName, t: teks, x: langsung });
        });
        return { potongan, adaIkonGrup };
    }
    const baris = document.querySelectorAll('[data-testid="cell-frame-container"]');
    return JSON.stringify(Array.from(baris).map((b) => dumpBaris(b)));
})()
`;

const POLA_WAKTU = /^(\d{1,2}:\d{2}|Kemarin|Hari ini|Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu|\d{1,2}\/\d{1,2}\/\d{2,4})$/i;

// WA cuma pakai format jam:menit polos ("10:42") utk pesan HARI INI -- "Kemarin", nama hari
// (2-6 hari lalu), atau tanggal lengkap (lebih lama) dipakai utk pesan BUKAN hari ini. Dipakai
// buat filter kontakTerlihat (lihat bacaBelumDibalasWa()) -- JANGAN dipakai buat keperluan lain
// tanpa sadar konsekuensinya (mis. badge "belum dibalas" TETAP pakai POLA_WAKTU biasa di atas,
// tidak boleh ikut kena filter ini, karena pesan belum dibalas yang genuinely lama tetap valid
// utk pengingat).
const POLA_JAM_HARI_INI = /^\d{1,2}:\d{2}$/;
const POLA_IKON_STATUS_KIRIM = /read|check|dblcheck|msg-|sent|delivered/i;

// Baris terakhir pesan GRUP biasanya diawali "Nama Pengirim: isi pesan" (WA nampilin nama
// pengirim di depan cuplikan) -- 1-1 chat tidak pernah begitu. Dipakai sebagai sinyal CADANGAN
// kalau grupnya PAKAI foto custom (data-icon default-group cuma ada kalau TIDAK ada foto).
// Ditemukan owner 8 Sep 2026: chat masuk grup ("Mini Tim", "Manajemen Hanmar Kost", dst) ikut
// kebaca jadi Lead -- jelas bukan calon pelanggan, harus disaring sebelum sampai ke server.
const POLA_AWALAN_PENGIRIM_GRUP = /^[^:]{1,40}:\s.+/;

function analisisBarisWa(baris) {
    const { potongan, adaIkonGrup } = baris;
    const namaEntry = potongan.find((p) => p.tag === 'SPAN' && p.t && p.t === p.x);
    const nama = namaEntry ? namaEntry.x : null;

    const waktuEntry = potongan.find((p) => p.tag === 'SPAN' && !p.t && POLA_WAKTU.test((p.x || '').trim()));
    const waktuMentah = waktuEntry ? waktuEntry.x.trim() : null;

    const sudahDibalas = potongan.some((p) => p.tag === 'TITLE' && POLA_IKON_STATUS_KIRIM.test(p.x || ''));

    // Cuplikan pesan: span polos (tanpa title) yang bukan nama/waktu/pemisah ":" — biasanya
    // urutan aslinya [nama, waktu, ..., cuplikan pesan], jadi ambil kandidat TERAKHIR yang cocok.
    const kandidatPesan = potongan.filter((p) =>
        p.tag === 'SPAN' && p.x && !p.t && p.x !== nama && p.x !== waktuMentah && p.x !== ':'
    );
    const pesanCuplikan = kandidatPesan.length ? kandidatPesan[kandidatPesan.length - 1].x : null;

    const kemungkinanGrup = adaIkonGrup || (!!pesanCuplikan && POLA_AWALAN_PENGIRIM_GRUP.test(pesanCuplikan));

    return { nama: namaBersih(nama), waktuMentah, sudahDibalas, pesanCuplikan, kemungkinanGrup };
}

// Kalau nama koma cuma dikit bagiannya (2-3), kemungkinan besar itu nama toko + alamat yang
// SENGAJA ditulis pakai koma (mis. "ANZ STORE Jl. Rw. Bening, Sidomulyo Bar.") -- BUKAN kontak
// dobel. Ambil "bagian terakhir" di kasus itu malah menghilangkan nama tokonya. Pola nyata
// kontak dobel (banyak nama beda disimpan buat 1 nomor) selalu 4+ bagian. Ditemukan owner
// 7 Sep 2026 setelah command pembersih data lama sempat salah proses nama+alamat.
const AMBANG_BAGIAN_NAMA_GABUNGAN = 4;

/** Kalau 1 nomor tersimpan sebagai BANYAK kontak berbeda di HP, WhatsApp Web menampilkan
 * SEMUA nama itu digabung dipisah koma (mis. "TARI PT ALSINDO, Putri Cust Baru, Aris Cust Jl.,
 * Cust Baru, Aling Diana, Prima") -- diminta owner 7 Sep 2026: ambil nama TERAKHIR saja (yang
 * paling baru disimpan), jangan digabung semua supaya kartu Leads tidak berantakan. Cuma
 * berlaku kalau bagiannya 4+ (lihat AMBANG_BAGIAN_NAMA_GABUNGAN) -- yang lebih sedikit
 * dibiarkan apa adanya (kemungkinan nama+alamat biasa). */
function namaBersih(nama) {
    if (!nama || !nama.includes(',')) return nama;

    const bagian = nama.split(',').map((s) => s.trim()).filter(Boolean);

    if (bagian.length < AMBANG_BAGIAN_NAMA_GABUNGAN) return nama;

    return bagian.length ? bagian[bagian.length - 1] : nama;
}

/** Ubah label waktu WA ("10:42", "Kemarin", nama hari, dst) jadi Date perkiraan — dipakai server
 * buat hitung "sudah berapa menit belum dibalas". Kalau bukan format jam:menit (berarti bukan
 * hari ini), cukup dianggap "kemarin" — yang penting jadi pasti >4 menit yang lalu. */
function waktuMentahKeAbsolut(waktuMentah) {
    if (!waktuMentah) return null;
    const sekarang = new Date();
    const cocokJam = waktuMentah.match(/^(\d{1,2}):(\d{2})$/);

    if (cocokJam) {
        const hasil = new Date(sekarang);
        hasil.setHours(Number(cocokJam[1]), Number(cocokJam[2]), 0, 0);
        if (hasil > sekarang) hasil.setDate(hasil.getDate() - 1); // jaga-jaga lewat tengah malam
        return hasil;
    }

    const hasil = new Date(sekarang);
    hasil.setDate(hasil.getDate() - 1);
    hasil.setHours(12, 0, 0, 0);
    return hasil;
}

const SKRIP_EKSTRAK_SHOPEE = `
(function () {
    const baris = document.querySelectorAll('[data-cy="webchat-conversation-cell-container"]');
    return JSON.stringify(Array.from(baris).map((el) => {
        const namaEl = el.querySelector('[data-cy="webchat-conversation-cell-name"]');
        const waktuEl = el.querySelector('[data-cy="webchat-conversation-cell-timestamp"]');
        const pesanEl = el.querySelector('[data-cy="webchat-conversation-cell-content-text"]');
        const pesanWrap = el.querySelector('[data-cy="webchat-conversation-cell-message"]');
        const indikatorWrap = pesanWrap ? pesanWrap.nextElementSibling : null;
        return {
            nama: namaEl ? (namaEl.getAttribute('title') || namaEl.textContent.trim()) : null,
            waktuMentah: waktuEl ? waktuEl.textContent.trim() : null,
            pesanCuplikan: pesanEl ? (pesanEl.getAttribute('title') || pesanEl.textContent.trim()) : null,
            sudahDibalas: !!(indikatorWrap && indikatorWrap.children.length > 0),
        };
    }));
})()
`;

/** Waktu Shopee formatnya beda dari WA -- bisa "14:23" (hari ini) atau "28/02/25" (tanggal
 * lengkap, chat lama). Format lain yang belum dikenal (mis. "Kemarin") dianggap kemarin jam 12
 * siang, sama seperti fallback WA -- yang penting pasti kehitung lewat batas waktu. */
function waktuMentahShopeeKeAbsolut(waktuMentah) {
    if (!waktuMentah) return null;

    const cocokJam = waktuMentah.match(/^(\d{1,2}):(\d{2})$/);
    if (cocokJam) {
        const sekarang = new Date();
        const hasil = new Date(sekarang);
        hasil.setHours(Number(cocokJam[1]), Number(cocokJam[2]), 0, 0);
        if (hasil > sekarang) hasil.setDate(hasil.getDate() - 1);
        return hasil;
    }

    const cocokTanggal = waktuMentah.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (cocokTanggal) {
        const [, tgl, bln, thnMentah] = cocokTanggal;
        const tahun = thnMentah.length === 2 ? Number('20' + thnMentah) : Number(thnMentah);
        return new Date(tahun, Number(bln) - 1, Number(tgl), 12, 0, 0);
    }

    const hasil = new Date();
    hasil.setDate(hasil.getDate() - 1);
    hasil.setHours(12, 0, 0, 0);
    return hasil;
}

/** Baca daftar kontak yang pesan terakhirnya belum dibalas dari 1 tab Shopee Seller Center --
 * DAN kontakTerlihat (buat bikin Lead walau admin balas lebih cepat dari jeda polling, sama
 * seperti WA) -- diperbaiki 12 Sep 2026, sebelumnya Shopee TIDAK PERNAH punya kontakTerlihat
 * sama sekali (cuma WA), jadi Shopee masih rawan kena masalah "balas cepat tidak tertangkap"
 * yang WA sudah dibereskan 8 Sep 2026. Sekarang Shopee pakai pola & pengecekan stabilitas yang
 * SAMA PERSIS dengan WA (lihat prosesStabilitasBaris()). */
async function bacaBelumDibalasShopee(view, workspaceId) {
    try {
        const mentah = await view.webContents.executeJavaScript(SKRIP_EKSTRAK_SHOPEE);
        const semuaBaris = JSON.parse(mentah);
        const belumDibalas = [];
        const kontakTerlihat = [];

        for (const b of semuaBaris) {
            if (!b.nama) continue;

            const { terlihatHariIni, stabil } = prosesStabilitasBaris(
                'shopee', workspaceId, b.nama, b.sudahDibalas, b.waktuMentah, b.pesanCuplikan
            );

            if (terlihatHariIni) {
                const waktuAbsolutTerlihat = waktuMentahShopeeKeAbsolut(b.waktuMentah);
                if (waktuAbsolutTerlihat) {
                    kontakTerlihat.push({ nama: b.nama, waktu_pesan_masuk: waktuAbsolutTerlihat.toISOString() });
                }
            }

            if (b.sudahDibalas) continue;
            if (!stabil) continue; // belum konsisten 2 siklus -- lihat catatan prosesStabilitasBaris()

            const waktuAbsolut = waktuMentahShopeeKeAbsolut(b.waktuMentah);
            if (!waktuAbsolut) continue;

            belumDibalas.push({
                kontak_nama: b.nama,
                pesan_cuplikan: b.pesanCuplikan,
                waktu_pesan_masuk: waktuAbsolut.toISOString(),
            });
        }

        return { belumDibalas, kontakTerlihat };
    } catch {
        return { belumDibalas: [], kontakTerlihat: [] };
    }
}

/** Baca SEMUA baris chat WA (1x eksekusi DOM), dipisah jadi dua daftar sekaligus supaya tidak
 * baca DOM 2x tiap siklus:
 * - belumDibalas: buat pengingat "sudah berapa menit belum dibalas" (PosChatPesanMasuk), TETAP
 *   sama seperti sebelumnya, cuma kontak yang PAS SAAT INI belum dibalas.
 * - kontakTerlihat: buat bikin Leads -- SEMUA nama kontak yang tampil di daftar chat, TERLEPAS
 *   dari sudah/belum dibalas. Ditambahkan 8 Sep 2026 (diminta owner): sebelumnya Leads cuma
 *   dibuat dari kontak yang KEBETULAN masih belum dibalas pas polling (tiap 30 detik) -- kalau
 *   admin sempat balas LEBIH CEPAT dari itu, chatnya tidak pernah "tertangkap" sama sekali,
 *   Lead tidak pernah kebuat. Baris chat tetap muncul di daftar cukup lama setelah dibalas
 *   (tidak langsung hilang), jadi laporkan SEMUA nama supaya sistem tetap sempat mencatatnya di
 *   polling berikutnya, seberapa pun cepatnya admin membalas. Server yang memutuskan aman/tidak
 *   bikin Lead baru (kunci_dedup unik, aman dipanggil berkali-kali -- lihat
 *   Lead::buatDariChatOtomatis()). */
// Kontak yang PERNAH terlihat "belum dibalas" (pesan terakhir dari PELANGGAN) sejak aplikasi
// dibuka -- dipakai supaya kontakTerlihat tidak ikut melaporkan chat yang ADMIN mulai duluan
// (broadcast/ajak order manual). Disimpan di memori saja (reset tiap restart aplikasi), keyed
// "platform|workspaceId|namaKontak" (platform ikut disertakan sejak 12 Sep 2026, dipakai
// SEMUA platform yang scan-semua-baris -- WA & Shopee -- bukan cuma WA lagi; Tokped TIDAK
// perlu ini karena caranya beda, lihat bacaBelumDibalasTokped(), cuma baca folder "Belum
// dibalas" bawaan yang sudah pasti isinya pesan pelanggan, tidak mungkin kena masalah "admin
// mulai duluan"). Ditemukan owner 9 Sep 2026: kontak "Naiba Houseware" -- admin yang chat
// duluan hari itu -- salah ikut jadi Lead karena kontakTerlihat sebelumnya melaporkan SEMUA
// kontak yang aktif hari ini tanpa peduli siapa yang mulai duluan.
const pernahBelumDibalas = new Set();

// Baca DOM sesaat setelah reload/reconnect (atau baris yang baru pertama kali dirender, mis.
// habis scroll) kadang menangkap status TRANSISI (ikon centang belum sempat ke-render sempurna,
// atau baris ke-render dulu sebelum isinya lengkap) -- pola bug yang SAMA berulang kali ketemu
// dalam bentuk berbeda-beda (kasus "anwar" 19 Agustus, gerombolan 128 chat lama 8 Sep, "Queen
// Gallery" 10 Sep, dst). Diperbaiki 12 Sep 2026 secara MENYELURUH -- berlaku SEMUA platform
// yang scan-semua-baris (WA & Shopee), bukan tambal 1 kasus/1 platform lagi: status 1 baris
// (sudahDibalas + waktuMentah + pesanCuplikan) HARUS SAMA di 2 kali polling BERTURUT-TURUT
// sebelum dipercaya (3 sinyal sekaligus, bukan cuma 2 -- makin kecil peluang "kebetulan sama"
// pas transisi) -- sekali baca beda dari sebelumnya, dianggap "belum stabil", dilewati dulu
// siklus ini, baru dipercaya siklus berikutnya kalau sudah konsisten. Konsekuensinya: badge
// "belum dibalas" & pembuatan Lead baru bisa telat 1 siklus (~10-30 detik tergantung jeda lapor
// status) -- dampaknya kecil, jauh lebih kecil daripada risiko salah baca yang berulang kali
// kejadian.
const riwayatBaris = new Map();

/** Dipakai bersama oleh WA & Shopee (Tokped tidak perlu, lihat catatan di atas). DUA pengecekan
 * TERPISAH yang SENGAJA beda perilaku -- percobaan pertama (gabung jadi 1 syarat stabilitas
 * untuk keduanya) ketahuan JUSTRU MERUSAK deteksi balas-cepat waktu diuji simulasi (lihat
 * scratchpad/uji_stabilitas.js, 12 Sep 2026): status "belum dibalas" itu SENGAJA transien kalau
 * admin balas cepat -- mensyaratkan itu bertahan 2 siklus sama saja meniadakan gunanya fitur
 * balas-cepat ini (diminta owner 8 Sep 2026):
 *
 * 1. pernahBelumDibalas -- diisi LANGSUNG dari pembacaan SAAT INI (tanpa syarat stabil). Ini
 *    fakta historis biner ("kontak ini PERNAH kelihatan belum dibalas, iya/tidak") yang harus
 *    tetap responsif terhadap balasan cepat. Perlindungan dari "admin mulai duluan" tetap solid
 *    di sini TANPA butuh syarat stabilitas -- chat yang admin mulai duluan SELALU tampil "sudah
 *    dibalas" sejak baris pertama muncul (checklist terkirim/dibaca ada dalam hitungan detik,
 *    jauh lebih cepat dari jeda polling), jadi baris seperti itu memang TIDAK PERNAH kebaca
 *    "belum dibalas" sama sekali -- bukan soal stabilitas.
 *
 * 2. terlihatHariIni (dipakai bikin Lead) -- BARU dipercaya kalau pembacaan SAAT INI sama persis
 *    dengan siklus SEBELUMNYA (sudahDibalas + waktuMentah + pesanCuplikan semua cocok). Ini
 *    pengaman terhadap baris yang KEBETULAN sesaat kebaca meyakinkan (format waktu valid,
 *    kelihatan konsisten) padahal DOM belum selesai settle (kasus "Queen Gallery" 10 Sep) --
 *    beda dari (1), di sini KEPUTUSAN AKHIR bikin Lead boleh telat 1 siklus demi kepastian,
 *    karena begitu terlihatHariIni true SEKALI, kunci_dedup di server sudah aman dipanggil
 *    berkali-kali (tidak masalah kalaupun telat).
 *
 * 3. stabil (dipakai badge "belum dibalas" / chat_hub_pesan_masuk, ditambahkan 30 Okt 2026) --
 *    SAMA PERSIS syaratnya dengan (2) tapi TANPA syarat POLA_JAM_HARI_INI (badge ini juga
 *    berlaku untuk pesan yang preview waktunya "Kemarin" dst, bukan cuma hari ini). Ditambahkan
 *    setelah ketemu kasus nyata owner 30 Okt 2026: beberapa kontak (WA Admin HF, laptop yang
 *    lama tidak di-restart) ke-baca status "belum dibalas" SECARA FLAKY -- bolak-balik
 *    true/false tiap siklus scan padahal TIDAK ADA perubahan apa pun di WA (dikonfirmasi dari
 *    data server: urutan_ke_hari_ini sampai 70+ dalam sehari untuk kontak yang sama, dan
 *    sebagian pesan_cuplikan yang kebaca cuma 1 huruf "P" -- tanda DOM belum settle saat
 *    di-scan). Sebelumnya badge "belum dibalas" SENGAJA tidak pakai syarat stabilitas demi
 *    respons cepat (lihat (1)) -- percobaan itu TERBUKTI tidak cukup untuk baris yang flaky
 *    terus-menerus (bukan cuma transisi sesaat), jadi sekarang DIWAJIBKAN juga. Konsekuensi:
 *    badge bisa telat ~1 siklus (~30 detik) untuk kontak yang BENERAN baru pertama kali belum
 *    dibalas -- trade-off yang jauh lebih baik daripada banner nyangkut salah berulang-ulang. */
function prosesStabilitasBaris(platform, workspaceId, nama, sudahDibalas, waktuMentah, pesanCuplikan) {
    const kunci = platform + '|' + workspaceId + '|' + nama;

    if (!sudahDibalas) pernahBelumDibalas.add(kunci);

    const sebelumnya = riwayatBaris.get(kunci);
    const stabil = !!sebelumnya
        && sebelumnya.sudahDibalas === sudahDibalas
        && sebelumnya.waktuMentah === waktuMentah
        && sebelumnya.pesanCuplikan === pesanCuplikan;
    riwayatBaris.set(kunci, { sudahDibalas, waktuMentah, pesanCuplikan });

    const terlihatHariIni = stabil && POLA_JAM_HARI_INI.test((waktuMentah || '').trim()) && pernahBelumDibalas.has(kunci);
    return { terlihatHariIni, stabil };
}

async function bacaBelumDibalasWa(view, workspaceId) {
    try {
        const mentah = await view.webContents.executeJavaScript(SKRIP_EKSTRAK_WA);
        const semuaBaris = JSON.parse(mentah);
        const belumDibalas = [];
        const kontakTerlihat = [];

        for (const baris of semuaBaris) {
            const info = analisisBarisWa(baris);
            if (!info.nama || info.kemungkinanGrup) continue;

            const { terlihatHariIni, stabil } = prosesStabilitasBaris(
                'whatsapp', workspaceId, info.nama, info.sudahDibalas, info.waktuMentah, info.pesanCuplikan
            );

            if (terlihatHariIni) {
                // Sertakan waktu_pesan_masuk juga di sini (dulu kontakTerlihat cuma kirim nama
                // kontak polos, TANPA info waktu sama sekali) -- diperbaiki 12 Sep 2026, supaya
                // server BISA cross-check ulang "beneran hari ini" (sama seperti jalur
                // belum_dibalas), bukan 100% percaya begitu saja ke klien.
                const waktuAbsolutTerlihat = waktuMentahKeAbsolut(info.waktuMentah);
                if (waktuAbsolutTerlihat) {
                    kontakTerlihat.push({ nama: info.nama, waktu_pesan_masuk: waktuAbsolutTerlihat.toISOString() });
                }
            }

            if (info.sudahDibalas) continue;
            if (!stabil) continue; // belum konsisten 2 siklus -- lihat catatan prosesStabilitasBaris()

            const waktuAbsolut = waktuMentahKeAbsolut(info.waktuMentah);
            if (!waktuAbsolut) continue;

            belumDibalas.push({
                kontak_nama: info.nama,
                pesan_cuplikan: info.pesanCuplikan,
                waktu_pesan_masuk: waktuAbsolut.toISOString(),
            });
        }

        return { belumDibalas, kontakTerlihat };
    } catch {
        return { belumDibalas: [], kontakTerlihat: [] };
    }
}

const SKRIP_EKSTRAK_TOKPED = `
(function () {
    const namaEls = document.querySelectorAll('[data-testid="chat.chatroom.conversation_card_username"]');
    return JSON.stringify(Array.from(namaEls).map((namaEl) => {
        // Struktur (6 Sep 2026): namaEl -> .pxS4k... -> .Vz43z...(nama+waktu) -> .thuL8G...(baris)
        // -> children[0] = nama+waktu, children[1] = cuplikan pesan. Naik 3 level dari namaEl.
        const baris = namaEl.parentElement && namaEl.parentElement.parentElement
            ? namaEl.parentElement.parentElement.parentElement : null;
        if (!baris || baris.children.length < 2) return null;

        const barisNama = baris.children[0];
        const barisPesan = baris.children[1];
        const waktuEl = barisNama ? barisNama.querySelector('time') : null;

        return {
            nama: namaEl.textContent.trim(),
            waktuMentah: waktuEl ? waktuEl.textContent.trim() : null,
            pesanCuplikan: barisPesan ? barisPesan.textContent.trim() : null,
        };
    }).filter(Boolean));
})()
`;

const SELECTOR_FOLDER_BELUM_DIBALAS_TOKPED = '[data-uid="menu.item_chat_v2-menu-UNREPLIED"]';

const BULAN_ID_TOKPED = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, jun: 5, jul: 6, agu: 7, sep: 8, okt: 9, nov: 10, des: 11 };
const HARI_ID_TOKPED = { minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, sabtu: 6 };

/** Waktu Tokped ada 3 gaya: "14:23" (hari ini), nama hari ("Rabu", untuk 2-6 hari lalu), atau
 * "Agu 25"/"31/08/2026" (lebih lama). Format tak dikenal dianggap kemarin jam 12 siang, sama
 * seperti fallback WA/Shopee. */
function waktuMentahTokpedKeAbsolut(waktuMentah) {
    if (!waktuMentah) return null;
    const teks = waktuMentah.trim();
    const sekarang = new Date();

    const cocokJam = teks.match(/^(\d{1,2}):(\d{2})$/);
    if (cocokJam) {
        const hasil = new Date(sekarang);
        hasil.setHours(Number(cocokJam[1]), Number(cocokJam[2]), 0, 0);
        if (hasil > sekarang) hasil.setDate(hasil.getDate() - 1);
        return hasil;
    }

    const indeksHari = HARI_ID_TOKPED[teks.toLowerCase()];
    if (indeksHari !== undefined) {
        const hasil = new Date(sekarang);
        let selisih = (sekarang.getDay() - indeksHari + 7) % 7;
        if (selisih === 0) selisih = 7; // nama hari cuma dipakai kalau BUKAN hari ini
        hasil.setDate(hasil.getDate() - selisih);
        hasil.setHours(12, 0, 0, 0);
        return hasil;
    }

    const cocokBulan = teks.match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
    if (cocokBulan && BULAN_ID_TOKPED[cocokBulan[1].toLowerCase()] !== undefined) {
        const bulan = BULAN_ID_TOKPED[cocokBulan[1].toLowerCase()];
        const hasil = new Date(sekarang.getFullYear(), bulan, Number(cocokBulan[2]), 12, 0, 0);
        if (hasil > sekarang) hasil.setFullYear(hasil.getFullYear() - 1);
        return hasil;
    }

    const cocokTanggal = teks.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (cocokTanggal) {
        const [, tgl, bln, thnMentah] = cocokTanggal;
        const tahun = thnMentah.length === 2 ? Number('20' + thnMentah) : Number(thnMentah);
        return new Date(tahun, Number(bln) - 1, Number(tgl), 12, 0, 0);
    }

    const hasil = new Date();
    hasil.setDate(hasil.getDate() - 1);
    hasil.setHours(12, 0, 0, 0);
    return hasil;
}

// Chat Tokped/TikTok jarang ada dibanding WA -- klik-pindah folder tiap 30 detik (jeda lapor
// status biasa) kerasa berlebihan & bikin sidebar "berkedip" terlalu sering kalau admin pas
// pakai tab itu. Owner minta dijarangkan jadi tiap 5 menit (6 Sep 2026). Hasil terakhir per tab
// disimpan di cache ini supaya laporan status TETAP jalan tiap 30 detik seperti biasa (pakai
// data cache) -- yang dijarangkan cuma acara klik-folder-nya sendiri.
const CACHE_BELUM_DIBALAS_TOKPED = new Map(); // workspaceId -> { diperiksaPada, hasil }
const JEDA_CEK_TOKPED_MS = 5 * 60 * 1000;

/** Baca daftar kontak yang belum dibalas dari 1 tab Tokped/TikTok Seller Center -- klik folder
 * "Belum dibalas" dulu (satu-satunya cara tahu status ini di Tokped, lihat catatan di atas),
 * baca isinya, lalu klik balik ke folder semula secepatnya. Di-throttle per workspaceId (lihat
 * cache di atas), TIDAK jalan tiap kali dipanggil. */
async function bacaBelumDibalasTokped(view, workspaceId) {
    const cache = CACHE_BELUM_DIBALAS_TOKPED.get(workspaceId);
    const sekarang = Date.now();
    if (cache && (sekarang - cache.diperiksaPada) < JEDA_CEK_TOKPED_MS) {
        return cache.hasil;
    }

    try {
        const adaTombol = await view.webContents.executeJavaScript(
            `!!document.querySelector('${SELECTOR_FOLDER_BELUM_DIBALAS_TOKPED}')`
        );
        if (!adaTombol) return cache ? cache.hasil : [];

        const semulaUid = await view.webContents.executeJavaScript(`
            (function () {
                const aktif = document.querySelector('.p-menu-item-selected');
                return aktif ? aktif.getAttribute('data-uid') : null;
            })()
        `);

        await view.webContents.executeJavaScript(
            `document.querySelector('${SELECTOR_FOLDER_BELUM_DIBALAS_TOKPED}').click()`
        );
        await new Promise((resolve) => setTimeout(resolve, 800));

        const mentah = await view.webContents.executeJavaScript(SKRIP_EKSTRAK_TOKPED);
        const semuaBaris = JSON.parse(mentah);

        if (semulaUid && semulaUid !== 'menu.item_chat_v2-menu-UNREPLIED') {
            view.webContents.executeJavaScript(`
                (function () {
                    const el = document.querySelector('[data-uid="${semulaUid}"]');
                    if (el) el.click();
                })()
            `).catch(() => {});
        }

        const hasil = [];
        for (const b of semuaBaris) {
            if (!b.nama) continue;

            const waktuAbsolut = waktuMentahTokpedKeAbsolut(b.waktuMentah);
            if (!waktuAbsolut) continue;

            hasil.push({
                kontak_nama: b.nama,
                pesan_cuplikan: b.pesanCuplikan,
                waktu_pesan_masuk: waktuAbsolut.toISOString(),
            });
        }

        CACHE_BELUM_DIBALAS_TOKPED.set(workspaceId, { diperiksaPada: sekarang, hasil });
        return hasil;
    } catch {
        // Gagal baca (mis. lagi loading) -- pakai cache lama daripada dianggap kosong, supaya
        // status "belum dibalas" tidak hilang gara-gara 1x gagal.
        return cache ? cache.hasil : [];
    }
}

/** Status koneksi sederhana per tab — WA pakai tanda chat-list ada/tidak + QR ada/tidak; Shopee
 * dari URL (halaman login vs bukan); Tokped dari ada/tidaknya teks di body (halaman "kosong" =
 * gejala yang sudah didokumentasikan, biasanya perlu login/reload ulang manual). */
async function bacaStatusKoneksi(view, platform) {
    try {
        const url = view.webContents.getURL();

        if (platform === 'whatsapp') {
            const hasil = await view.webContents.executeJavaScript(`
                JSON.stringify({
                    adaChatList: document.querySelectorAll('[data-testid="cell-frame-container"]').length > 0,
                    adaQr: !!document.querySelector('canvas'),
                })
            `);
            const { adaChatList, adaQr } = JSON.parse(hasil);
            if (adaChatList) return 'terhubung';
            if (adaQr) return 'menunggu_scan';
            return 'terputus';
        }

        if (platform === 'shopee') {
            if (/seller\/login|accounts\.shopee/.test(url)) return 'perlu_login';
            return 'terhubung';
        }

        if (platform === 'tokped') {
            // Dulu cuma cek halaman punya isi teks apa saja -- SANGAT longgar, tab yang login
            // tapi kebetulan pindah ke halaman lain di Seller Center (dashboard, produk, dst,
            // BUKAN ruang chat) tetap kebaca "Terhubung" padahal deteksi chat tidak jalan sama
            // sekali di situ. Diperbaiki 8 Sep 2026: cek folder sidebar "Belum dibalas" --
            // elemen ini SELALU ada di struktur halaman ruang chat, walau 0 percakapan, dan
            // TIDAK ada di halaman Seller Center lain. Kalau tidak ketemu, anggap TIDAK
            // terhubung (baik karena belum login ATAU cuma tidak sedang di ruang chat -- efeknya
            // sama: deteksi chat masuk tidak jalan sampai balik ke ruang chat).
            const diRuangChat = await view.webContents.executeJavaScript(
                `!!document.querySelector('${SELECTOR_FOLDER_BELUM_DIBALAS_TOKPED}')`
            );
            return diRuangChat ? 'terhubung' : 'terputus';
        }

        return 'terhubung';
    } catch {
        return 'terputus';
    }
}

// ===== Asisten draf balasan AI (owner minta 27-28 Okt 2026) =====
// Riset struktur HTML dilakukan manual bareng owner 28 Okt 2026 (outerHTML asli dikirim lewat
// chat, bukan tebakan). 2 penanda stabil yang dipakai (bukan nama class acak WhatsApp Web):
//
// 1. [data-pre-plain-text] -- ada di SETIAP gelembung pesan teks, isinya format baku WhatsApp
//    "[jam, tanggal] Nama Pengirim: " -- dari situ kita dapat JAM dan NAMA PENGIRIM sekaligus,
//    tanpa perlu baca header percakapan terpisah.
// 2. [data-id] di salah satu elemen leluhur bubble (±9 level ke atas) -- awalnya dikira
//    [data-testid="msg-meta"] yang jadi penanda "pesan kita", TERNYATA SALAH (ditemukan owner +
//    outerHTML asli 28 Okt 2026): msg-meta ADA DI SEMUA bubble (dipakai juga buat tampilkan jam
//    di pesan MASUK, cuma pesan KELUAR yang nambahin ikon centang di dalamnya). Penanda yang
//    benar-benar stabil: value data-id pesan yang KITA KIRIM SENDIRI selalu diawali "3EB0" (id
//    pesan dibuatkan oleh klien pengirim sendiri -- pola umum WhatsApp), sedangkan pesan MASUK
//    dari lawan chat data-id-nya hex 32 karakter TANPA awalan itu (dibuat perangkat/server
//    pengirim). Dikonfirmasi lewat 2 contoh nyata (outgoing "3EB0E195E9221D4E0A48DE" vs incoming
//    "ACA859194CA0F6019885CED6B7EF9AB0"), BUKAN tebakan.
//
// Teks pesan sendiri ada di [data-testid="selectable-text"] di dalam tiap gelembung.
const SKRIP_PESAN_TERAKHIR_WA = `
(function () {
    var bubbles = document.querySelectorAll('[data-pre-plain-text]');
    if (!bubbles.length) return null;
    var terakhir = bubbles[bubbles.length - 1];
    var elBerId = terakhir.closest('[data-id]');
    var dataId = elBerId ? (elBerId.getAttribute('data-id') || '') : '';
    var dariKita = /^3EB0/i.test(dataId);
    var teksEl = terakhir.querySelector('[data-testid="selectable-text"]');
    if (!teksEl) return null; // bukan pesan teks (gambar/video/dsb) -- dilewati, AI cuma balas teks

    var meta = terakhir.getAttribute('data-pre-plain-text') || '';
    var cocok = meta.match(/^\\[(.+?)\\]\\s*(.+?):\\s*$/);

    return {
        teks: teksEl.textContent || '',
        dariKita: dariKita,
        namaPengirim: cocok ? cocok[2] : null,
        kunciUnik: meta + '|' + (teksEl.textContent || '').slice(0, 50),
    };
})()
`;

/** Pesan TERAKHIR di percakapan yang SEDANG TERBUKA di tab ini, kalau itu dari pelanggan (bukan
 * dari kita) dan berupa teks. Null kalau tidak ada percakapan terbuka / pesan terakhir dari kita
 * sendiri / bukan teks. */
async function pesanTerakhirDariPelanggan(view) {
    try {
        const hasil = await view.webContents.executeJavaScript(SKRIP_PESAN_TERAKHIR_WA);
        if (!hasil || hasil.dariKita || !hasil.teks.trim()) return null;

        return { teks: hasil.teks.trim(), namaPengirim: hasil.namaPengirim, kunciUnik: hasil.kunciUnik };
    } catch {
        return null;
    }
}

/** Isi draf ke kotak ketik WA Web -- TIDAK PERNAH mengirim otomatis, cuma mengisi teksnya,
 * karyawan yang baca/edit/klik kirim sendiri (lihat kesepakatan dgn owner 27 Okt 2026 soal
 * keamanan akun WA: mengisi kotak ketik itu operasi LOKAL di layar, tidak pernah dikirim ke
 * server WhatsApp sampai ada yang benar-benar klik kirim -- beda total dari auto-send).
 *
 * document.execCommand('insertText', ...) dipakai (bukan set .textContent/.innerText langsung)
 * karena kotak ketik WA Web adalah editor rich-text (Lexical, dikonfirmasi dari atribut
 * data-lexical-editor="true" di outerHTML asli) -- cara itu memicu event input NATIF yang
 * dikenali Lexical, sedangkan ubah teks langsung lewat DOM tidak akan tersinkron ke state
 * internalnya (kotak akan kelihatan terisi tapi WA Web tidak "menganggap" ada isinya).
 *
 * Jeda acak sebelum mengisi (owner minta 27 Okt 2026, supaya tidak terlihat seperti bot) --
 * pola sama dengan jedaAcak() di broadcast.js, walau di sini risikonya jauh lebih kecil (tidak
 * pernah terkirim ke server WA), tetap dipasang sebagai kehati-hatian tambahan. */
async function isiKotakKetikWa(view, teks, opsi = {}) {
    const hanyaJikaKosong = !!opsi.hanyaJikaKosong;
    const jedaMs = Math.floor(400 + Math.random() * 900);
    await new Promise((resolve) => setTimeout(resolve, jedaMs));

    const teksAman = JSON.stringify(teks);
    const skrip = `
    (function () {
        var kotak = document.querySelector('[data-testid="conversation-compose-box-input"]');
        if (!kotak) return false;
        var isiSekarang = (kotak.innerText || kotak.textContent || '').replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim();
        // Owner minta 2 Des 2026: kalau draf sebelumnya belum dipakai / kotak ketik masih ada isinya,
        // JANGAN tempel draf AI lagi supaya tidak menumpuk dobel-dobel dan tidak mengganggu ketikan admin.
        if (${hanyaJikaKosong ? 'true' : 'false'} && isiSekarang.length > 0) {
            return false;
        }
        kotak.focus();
        if (isiSekarang.length > 0) {
            var range = document.createRange();
            range.selectNodeContents(kotak);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            document.execCommand('delete', false);
            // Cadangan bila Lexical mengabaikan execCommand('delete'): kirim BeforeInput deleteContent
            var sisa = (kotak.innerText || kotak.textContent || '').replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim();
            if (sisa.length > 0) {
                kotak.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
            }
        }

        // Di editor Lexical WhatsApp Web, gunakan ClipboardEvent('paste') sintetis
        // agar Lexical memproses setiap karakter baris baru persis seperti Ctrl+V.
        var teks = ${teksAman};
        try {
            var dt = new DataTransfer();
            dt.setData('text/plain', teks);
            var pasteEvt = new ClipboardEvent('paste', {
                clipboardData: dt,
                bubbles: true,
                cancelable: true
            });
            kotak.dispatchEvent(pasteEvt);
            kotak.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, composed: true }));
        } catch (e) {
            document.execCommand('insertText', false, teks);
        }
        return true;
    })()
    `;
    try {
        return !!(await view.webContents.executeJavaScript(skrip));
    } catch {
        return false;
    }
}

/**
 * Buka chat nomor tujuan di tab WhatsApp Web yang SUDAH tertaut (Admin DLP / Admin HF)
 * tanpa reload halaman penuh, lalu kirim pesan teks (atau gambar + caption) dengan jeda
 * mengetik alami. 0 slot perangkat tertaut tambahan!
 *
 * @param {Electron.BrowserView} view
 * @param {string} nomorDigit - format 628xxx
 * @param {string} teks
 * @param {{ path: string, tipe: string } | null} lampiran
 * @param {{ aktif?: boolean, kecepatan?: string }} simulasiMengetik
 * @param {{ nativeImage?: any, clipboard?: any, sedangAktifDiLayar?: () => boolean }} helper
 * @returns {Promise<{ ok: boolean, status?: string, pesanError?: string }>}
 */
async function kirimPesanViaTabWa(view, nomorDigit, teks, lampiran, simulasiMengetik, helper = {}) {
    const tunda = (ms) => new Promise((r) => setTimeout(r, ms));
    const wc = view?.webContents;
    if (!wc || wc.isDestroyed()) {
        return { ok: false, pesanError: 'Tab WhatsApp Web belum siap.' };
    }

    // 1. Jika admin sedang membuka tab ini DAN kotak ketik sedang ada isinya, tunggu sampai kosong (maks 60 dtk)
    //    supaya tidak memotong admin yang sedang membalas chat pelanggan.
    for (let tunggu = 0; tunggu < 30; tunggu++) {
        if (helper.sedangAktifDiLayar && helper.sedangAktifDiLayar()) {
            const adaKetikan = await wc.executeJavaScript(`
                (function () {
                    var k = document.querySelector('[data-testid="conversation-compose-box-input"]');
                    if (!k) return false;
                    return (k.innerText || k.textContent || '').replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim().length > 0;
                })()
            `).catch(() => false);
            if (adaKetikan) {
                await tunda(2000);
                continue;
            }
        }
        break;
    }

    // 2. Buka room chat target secara LANGSUNG & PASTI ke nomor tujuan lewat URL resmi
    //    https://web.whatsapp.com/send?phone=628xxx.
    //    Tandai halaman lama dengan window.__hanmarPrevNav = true SEBELUM loadURL agar kita
    //    TIDAK PERNAH salah mengetik & mengirim ke chat pelanggan sebelumnya jika reload lambat
    //    atau batal!
    const nomorBersih = String(nomorDigit).replace(/\D/g, '');
    await wc.executeJavaScript('window.__hanmarPrevNav = true;').catch(() => {});

    const urlTarget = `https://web.whatsapp.com/send?phone=${encodeURIComponent(nomorBersih)}`;
    try {
        await wc.loadURL(urlTarget);
    } catch {
        // loadURL kadang melempar ERR_ABORTED saat WA Web redirect internal — lanjut tunggu DOM baru
    }

    // Tunggu WA Web BENAR-BENAR selesai reload (window.__hanmarPrevNav harus sudah hilang/undefined)
    // lalu membuka chat nomor tujuan (atau muncul popup nomor tidak valid).
    await tunda(3500);
    let roomSiap = false;
    for (let i = 0; i < 60; i++) {
        const cek = await wc.executeJavaScript(`
            (function () {
                if (window.__hanmarPrevNav === true) return 'tunggu_reload';
                var popup = document.querySelector('[data-animate-modal-popup="true"]');
                if (popup) {
                    var txt = (popup.innerText || '').toLowerCase();
                    if (txt.includes('tidak valid') || txt.includes('invalid') || txt.includes('not on whatsapp') || txt.includes('tidak terdaftar')) {
                        var btnOk = popup.querySelector('[data-testid="popup-controls-ok"], button');
                        if (btnOk) btnOk.click();
                        return 'tidak_terdaftar';
                    }
                    // Masih proses "Memulai chat..." / "Starting chat..."
                    if (txt.includes('memulai chat') || txt.includes('starting chat')) {
                        return 'tunggu';
                    }
                }
                var kotak = document.querySelector('[data-testid="conversation-compose-box-input"]');
                var header = document.querySelector('#main header');
                return (kotak && header) ? 'siap' : 'tunggu';
            })()
        `).catch(() => 'tunggu');

        if (cek === 'tidak_terdaftar') {
            return { ok: false, status: 'tidak_terdaftar' };
        }
        if (cek === 'siap') {
            // Tunggu 1,2 detik ekstra lalu pastikan ulang tidak ada popup "tidak valid" yang telat muncul
            // dan jika header menampilkan nomor telepon mentah (+62 ...), pastikan digitnya cocok dgn target.
            await tunda(1200);
            const verifikasi = await wc.executeJavaScript(`
                (function () {
                    var popup = document.querySelector('[data-animate-modal-popup="true"]');
                    if (popup) {
                        var txt = (popup.innerText || '').toLowerCase();
                        if (txt.includes('tidak valid') || txt.includes('invalid') || txt.includes('not on whatsapp') || txt.includes('tidak terdaftar')) {
                            var btnOk = popup.querySelector('[data-testid="popup-controls-ok"], button');
                            if (btnOk) btnOk.click();
                            return { status: 'tidak_terdaftar' };
                        }
                    }
                    var header = document.querySelector('#main header');
                    var judulEl = header ? (header.querySelector('span[dir="auto"]') || header) : null;
                    var judul = judulEl ? (judulEl.innerText || judulEl.textContent || '').trim() : '';
                    return { status: 'ok', judul: judul };
                })()
            `).catch(() => ({ status: 'ok', judul: '' }));

            if (verifikasi?.status === 'tidak_terdaftar') {
                return { ok: false, status: 'tidak_terdaftar' };
            }
            // Jika judul header berupa nomor telepon (+62 xxx / 08xxx), pastikan 9 digit terakhir cocok!
            const judulStr = String(verifikasi?.judul || '');
            if (/^[\+\d\s\-\(\)]{8,}$/.test(judulStr)) {
                const digitJudul = judulStr.replace(/\D/g, '');
                if (digitJudul.length >= 9 && nomorBersih.length >= 9 && digitJudul.slice(-9) !== nomorBersih.slice(-9)) {
                    return { ok: false, pesanError: 'Nomor di chat WA Web tidak cocok dengan target (' + judulStr + '), dibatalkan agar tidak salah kirim.' };
                }
            }
            roomSiap = true;
            break;
        }
        await tunda(600);
    }

    if (!roomSiap) {
        return { ok: false, pesanError: 'Chat tujuan gagal terbuka di WhatsApp Web (timeout).' };
    }

    // 3. Simulasi jeda mengetik manusiawi (sebanding panjang teks, maks 15 dtk di WA Web)
    if (!simulasiMengetik || simulasiMengetik.aktif !== false) {
        const cps = simulasiMengetik?.kecepatan === 'cepat' ? 10 : (simulasiMengetik?.kecepatan === 'lambat' ? 3.5 : 6);
        const jedaKetikMs = Math.min(15000, Math.max(2000, Math.round((String(teks || '').length / cps) * 1000)));
        // Fokus kotak ketik dulu + tunggu seperti orang membaca & mengetik
        await wc.executeJavaScript(`
            (function () {
                var k = document.querySelector('[data-testid="conversation-compose-box-input"]');
                if (k) k.focus();
            })()
        `).catch(() => {});
        await tunda(jedaKetikMs);
    }

    // 4. Jika ada lampiran GAMBAR: tempel lewat clipboard ke WA Web, lalu isi caption & kirim
    if (lampiran && lampiran.tipe === 'image' && lampiran.path && helper.nativeImage && helper.clipboard) {
        try {
            const img = helper.nativeImage.createFromPath(lampiran.path);
            if (!img.isEmpty()) {
                helper.clipboard.writeImage(img);
                await wc.executeJavaScript(`
                    (function () {
                        var k = document.querySelector('[data-testid="conversation-compose-box-input"]');
                        if (k) k.focus();
                    })()
                `);
                wc.paste();
                await tunda(1800);

                // Tempel caption di kotak caption pratinjau media (jika ada teks)
                if (teks) {
                    const teksAman = JSON.stringify(teks);
                    await wc.executeJavaScript(`
                        (function () {
                            var kotak = document.querySelector('[data-testid="media-caption-input-container"] [contenteditable="true"]')
                                || document.querySelector('div[aria-label*="keterangan" i][contenteditable="true"]')
                                || document.querySelector('div[aria-label*="caption" i][contenteditable="true"]')
                                || document.querySelector('[data-testid="conversation-compose-box-input"]');
                            if (!kotak) return false;
                            kotak.focus();
                            try {
                                var dt = new DataTransfer();
                                dt.setData('text/plain', ${teksAman});
                                kotak.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
                                kotak.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, composed: true }));
                            } catch (e) {
                                document.execCommand('insertText', false, ${teksAman});
                            }
                            return true;
                        })()
                    `).catch(() => {});
                    await tunda(700);
                }

                // Klik tombol kirim pada pratinjau media
                const terkirimMedia = await wc.executeJavaScript(`
                    (function () {
                        var btn = document.querySelector('[data-testid="send"]')
                            || document.querySelector('div[role="button"][aria-label="Kirim"]')
                            || document.querySelector('div[role="button"][aria-label="Send"]')
                            || document.querySelector('button[aria-label="Kirim"]')
                            || document.querySelector('button[aria-label="Send"]')
                            || (document.querySelector('span[data-icon="send"], span[data-icon="wds-ic-send-filled"]') || {}).closest?.('button, div[role="button"]');
                        if (btn) { btn.click(); return true; }
                        return false;
                    })()
                `).catch(() => false);

                if (terkirimMedia) {
                    await tunda(1500);
                    return { ok: true };
                }
            }
        } catch {
            // fallback ke kirim teks biasa di bawah
        }
    }

    // 5. Tempel teks ke kotak ketik WA Web (Lexical paste) lalu klik tombol Kirim
    const terisi = await isiKotakKetikWa(view, teks, { hanyaJikaKosong: false });
    if (!terisi) {
        return { ok: false, pesanError: 'Gagal mengisi pesan ke kotak ketik WhatsApp Web.' };
    }

    await tunda(500 + Math.floor(Math.random() * 500));

    const diklik = await wc.executeJavaScript(`
        (function () {
            var btn = document.querySelector('button[aria-label="Kirim"]')
                || document.querySelector('button[aria-label="Send"]')
                || document.querySelector('[data-testid="send"]')
                || document.querySelector('[data-testid="compose-btn-send"]');
            if (!btn) {
                var ikon = document.querySelector('span[data-icon="send"], span[data-icon="wds-ic-send-filled"]');
                if (ikon) btn = ikon.closest('button, div[role="button"]') || ikon;
            }
            if (btn) {
                btn.click();
                return true;
            }
            var k = document.querySelector('[data-testid="conversation-compose-box-input"]');
            if (k) {
                k.focus();
                k.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
                return true;
            }
            return false;
        })()
    `).catch(() => false);

    if (!diklik) {
        return { ok: false, pesanError: 'Tombol Kirim WhatsApp Web tidak ditemukan.' };
    }

    await tunda(1200);
    return { ok: true };
}

module.exports = {
    bacaBelumDibalasWa, bacaBelumDibalasShopee, bacaBelumDibalasTokped, bacaStatusKoneksi,
    pesanTerakhirDariPelanggan, isiKotakKetikWa, kirimPesanViaTabWa,
};
