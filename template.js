const path = require('path');
const fs = require('fs');
const { app } = require('electron');

const FILE_TEMPLATE = () => path.join(app.getPath('userData'), 'template-pesan.json');

/**
 * 24 Template bawaan sopan (12 Hanmar Food / Frozen Food + 12 DLP / Lakban & Bahan Packing)
 * tanpa menyebut nama pelanggan (cukup panggil "kakak"), dilengkapi variasi acak {a|b|c}
 * agar setiap pesan yang terkirim berbeda-beda dan aman anti-banned WhatsApp.
 */
const TEMPLATE_BAWAAN = [
    // ==================== HANMAR FOOD (FROZEN FOOD) — 12 TEMPLATE ====================
    {
        id: 'bawaan-hf-01',
        kategori: 'hanmar_food',
        nama: 'HF #01 — Sapaan Ramah Cek Stok Freezer',
        isi: '{Halo|Hai} kakak 👋 {Semoga sehat dan lancar selalu ya aktivitasnya|Semoga hari kakak menyenangkan selalu} 🙏\n\nIzin menyapa dari *Hanmar Food* ya kak. Mau cek nih, stok *frozen food* di rumah/usaha kakak masih aman? {Kalau sudah mulai menipis|Jika butuh restok}, kami ready lengkap nih kak (sosis, nugget, kentang goreng, bakso, patties, dan lainnya) dan siap antar cepat hari ini 😊\n\nKalau mau lihat daftar harga atau langsung pesan, silakan balas chat ini ya kak 🙏',
    },
    {
        id: 'bawaan-hf-02',
        kategori: 'hanmar_food',
        nama: 'HF #02 — Info Stok Frozen Food Lengkap & Fresh',
        isi: '{Assalamualaikum / Halo|Halo} kakak 😊\n\nKami dari *Hanmar Food Pekanbaru* mau mengabarkan bahwa stok *frozen food* terbaru kami baru masuk dan masih sangat lengkap ya kak — mulai dari kentang goreng, sosis, nugget, dimsum, bakso ikan, sampai kebutuhan kafe & rumahan.\n\n{Kalau kakak lagi butuh restok|Kalau ada rencana belanja frozen food hari ini}, boleh langsung kabari kami ya kak, siap kami siapkan dan antar hari ini juga 🙏✨',
    },
    {
        id: 'bawaan-hf-03',
        kategori: 'hanmar_food',
        nama: 'HF #03 — Pengingat Belanja Praktis & Cepat',
        isi: '{Halo|Permisi} kakak 🙏\n\nTerima kasih sudah pernah belanja *frozen food* di *Hanmar Food* ya kak. {Sudah beberapa waktu nih sejak pesanan terakhir kakak|Mumpung pengiriman hari ini masih jalan}, kalau freezer di rumah atau dapur usaha kakak sudah mulai kosong, kami siap bantu kirimkan lagi ya kak 😊\n\nMau dikirimkan daftar menu & harga terbaru kami kak?',
    },
    {
        id: 'bawaan-hf-04',
        kategori: 'hanmar_food',
        nama: 'HF #04 — Fokus Usaha Kuliner / Kafe / Katering',
        isi: '{Halo|Selamat beraktivitas} kakak 👋\n\nSemoga jualan dan aktivitas kakak hari ini {ramai dan berkah selalu|lancar terus ya kak} 🙏\n\nKami dari *Hanmar Food* siap melayani kebutuhan *frozen food* kakak untuk stok dapur — kualitas terjamin, dingin terjaga, dan harga bersahabat untuk pembelian rutin maupun grosir. {Kalau ada yang perlu ditambah hari ini|Jika butuh dikirim segera}, tinggal chat saja ya kak 😊',
    },
    {
        id: 'bawaan-hf-05',
        kategori: 'hanmar_food',
        nama: 'HF #05 — Pengingat Stok Camilan & Lauk Keluarga',
        isi: '{Hai|Halo} kakak 😊\n\nSekadar menyapa dari *Hanmar Food* nih kak. Persediaan lauk praktis dan camilan *frozen food* seperti kentang, sosis, nugget, dan bakso di rumah masih aman kak?\n\n{Kalau mau isi ulang freezer tanpa ribet keluar rumah|Biar gak kehabisan stok di rumah}, tinggal pesan lewat WA ini ya kak, kurir kami siap antar sampai depan pintu 🙏❄️',
    },
    {
        id: 'bawaan-hf-06',
        kategori: 'hanmar_food',
        nama: 'HF #06 — Tawarkan Cek Harga & Flash Sale Webstore',
        isi: '{Halo|Hai} kakak ✨\n\nTerima kasih sudah menjadi pelanggan setia *Hanmar Food* ya kak 🙏\n\nKalau kakak sedang butuh restok *frozen food*, sekarang stok kami lagi lengkap dan sering ada promo menarik juga lho kak di webstore kami: https://hanmar.id/flash-sale\n\nAtau mau langsung order lewat chat WA ini juga bisa banget kak, tinggal sebutkan saja kebutuhannya 😊',
    },
    {
        id: 'bawaan-hf-07',
        kategori: 'hanmar_food',
        nama: 'HF #07 — Sapaan Singkat & Sopan',
        isi: '{Halo|Permisi} kakak 🙏\n\nIzin menyapa sebentar dari *Hanmar Food*. Apakah hari ini ada kebutuhan *frozen food* yang perlu kami siapkan kak? {Stok kami lengkap dan siap kirim hari ini|Semua varian best-seller kami lagi ready kak} 😊\n\nKalau belum perlu tidak apa-apa ya kak, silakan simpan kontak ini jika sewaktu-waktu butuh. Terima kasih banyak 🙏',
    },
    {
        id: 'bawaan-hf-08',
        kategori: 'hanmar_food',
        nama: 'HF #08 — Pengiriman Cepat Pekanbaru',
        isi: '{Halo|Hai} kakak 👋\n\nMumpung rute pengantaran *Hanmar Food* hari ini masih tersedia, {kalau kakak mau sekalian titip order frozen food|jika stok frozen food kakak sudah menipis}, boleh banget langsung kabari kami sekarang ya kak biar bisa ikut pengiriman terdekat 🚚❄️\n\nTerima kasih banyak kak, sehat selalu ya 🙏',
    },
    {
        id: 'bawaan-hf-09',
        kategori: 'hanmar_food',
        nama: 'HF #09 — Tanyakan Pengalaman Order Sebelumnya',
        isi: '{Halo|Hai} kakak 😊\n\nApa kabar kak? Kami dari *Hanmar Food* ingin menyapa dan memastikan pesanan *frozen food* kakak sebelumnya memuaskan ya kak 🙏\n\nJika sudah waktunya restok lagi — baik eceran maupun partai/reseller — kami siap melayani dengan cepat hari ini. Boleh info saja ya kak kalau mau order ulang ✨',
    },
    {
        id: 'bawaan-hf-10',
        kategori: 'hanmar_food',
        nama: 'HF #10 — Info Harga Grosir & Reseller Frozen Food',
        isi: '{Halo|Selamat beraktivitas} kakak 🙏\n\nKami dari *Hanmar Food Pekanbaru* mau info kalau stok *frozen food* untuk kebutuhan harian, warung, maupun reseller sedang lengkap semua ya kak.\n\n{Beli banyak harganya makin hemat kak|Ada harga khusus juga untuk pembelian grosir/kartonan}. Kalau kakak mau cek pricelist terbaru hari ini, silakan balas chat ini ya kak 😊',
    },
    {
        id: 'bawaan-hf-11',
        kategori: 'hanmar_food',
        nama: 'HF #11 — Sapaan Hangat Tanpa Memaksa',
        isi: '{Hai|Halo} kakak 🌿\n\nSemoga aktivitas kakak hari ini berjalan lancar ya. Kami dari *Hanmar Food* hanya ingin mengingatkan, kalau sewaktu-waktu kakak butuh stok *frozen food* yang fresh dan pengiriman cepat di Pekanbaru, kami selalu ready ya kak 😊\n\nDitunggu kabar baik dan orderan berikutnya ya kak 🙏',
    },
    {
        id: 'bawaan-hf-12',
        kategori: 'hanmar_food',
        nama: 'HF #12 — Pengingat Stok Sebelum Akhir Pekan / Padat',
        isi: '{Halo|Hai} kakak 👋\n\nBiar tidak kehabisan stok *frozen food* favorit saat lagi ramai atau butuh cepat, mumpung barang di *Hanmar Food* masih lengkap semua, yuk sekalian restok hari ini kak 😊\n\n{Bisa langsung kirim hari ini|Bisa ambil di toko atau kami antar via kurir toko}. Tinggal balas chat ini saja ya kak kalau mau pesan 🙏',
    },

    // ==================== DLP (LAKBAN & BAHAN PACKING) — 12 TEMPLATE ====================
    {
        id: 'bawaan-dlp-01',
        kategori: 'dlp',
        nama: 'DLP #01 — Sapaan Ramah Cek Stok Lakban & Packing',
        isi: '{Halo|Hai} kakak 👋 {Semoga usahanya makin ramai dan lancar selalu ya|Semoga hari kakak lancar dan berkah selalu} 🙏\n\nIzin menyapa dari *Distributor Lakban Pekanbaru (DLP)* ya kak. Mau cek nih, persediaan *lakban, bubble wrap, stretch film, atau bahan packing* kakak masih aman? {Kalau sudah mulai menipis|Jika butuh restok}, stok kami ready lengkap dan siap kirim hari ini kak 📦😊',
    },
    {
        id: 'bawaan-dlp-02',
        kategori: 'dlp',
        nama: 'DLP #02 — Info Stok Lakban MPI & KS Lengkap',
        isi: '{Halo|Permisi} kakak 😊\n\nKami dari *Distributor Lakban Pekanbaru* mau info bahwa stok *lakban bening, cokelat, lakban fragile, lakban warna, bubble wrap, plastik wrapping, sampai tali packing* sedang lengkap semua ya kak.\n\n{Kalau kakak butuh tambahan stok untuk operasional minggu ini|Kalau ada kebutuhan packing yang mau direstok}, boleh langsung kabari kami ya kak, siap kami proses cepat hari ini 🙏📦',
    },
    {
        id: 'bawaan-dlp-03',
        kategori: 'dlp',
        nama: 'DLP #03 — Pengingat Order Ulang Bahan Packing',
        isi: '{Halo|Hai} kakak 🙏\n\nTerima kasih sudah pernah mempercayakan kebutuhan packing ke *Distributor Lakban Pekanbaru* ya kak. {Sudah beberapa waktu nih sejak order terakhir kakak|Mumpung kurir kami lagi jalan pengiriman hari ini}, kalau stok lakban atau bahan packing lainnya sudah mau habis, boleh langsung pesan lagi kak supaya pengiriman usaha kakak tidak terhambat 😊',
    },
    {
        id: 'bawaan-dlp-04',
        kategori: 'dlp',
        nama: 'DLP #04 — Fokus Harga Grosir / Dus-dusan',
        isi: '{Halo|Selamat beraktivitas} kakak 👋\n\nSemoga orderan di tempat kakak hari ini makin padat ya kak 🙏\n\nKami dari *Distributor Lakban Pekanbaru* siap bantu suplai kebutuhan *lakban & perlengkapan packing* kakak dengan harga grosir/agen yang bersahabat (bisa satuan, slop, maupun per dus). {Kalau mau cek harga terbaru hari ini|Kalau mau langsung order}, silakan balas chat ini ya kak 📦✨',
    },
    {
        id: 'bawaan-dlp-05',
        kategori: 'dlp',
        nama: 'DLP #05 — Pengiriman Cepat Dalam & Luar Kota',
        isi: '{Hai|Halo} kakak 😊\n\nMumpung jadwal pengantaran *Distributor Lakban Pekanbaru* hari ini masih terbuka, kalau kakak ada kebutuhan *lakban, bubble wrap, plastik polymailer, stiker thermal, atau wrapping*, boleh banget langsung kabari sekarang ya kak biar bisa langsung kami kirim hari ini juga 🚚📦\n\nTerima kasih banyak kak 🙏',
    },
    {
        id: 'bawaan-dlp-06',
        kategori: 'dlp',
        nama: 'DLP #06 — Tawarkan Katalog & Promo Flash Sale',
        isi: '{Halo|Hai} kakak ✨\n\nTerima kasih sudah menjadi pelanggan *Distributor Lakban Pekanbaru* ya kak 🙏\n\nKalau kakak mau cek stok *lakban & bahan packing* lengkap atau lihat promo Flash Sale terbaru kami, bisa juga langsung intip di: https://hanmar.id/flash-sale\n\nAtau mau langsung pesan via WA ini seperti biasa juga siap banget kami bantu kak 😊',
    },
    {
        id: 'bawaan-dlp-07',
        kategori: 'dlp',
        nama: 'DLP #07 — Sapaan Singkat, Sopan & Profesional',
        isi: '{Halo|Permisi} kakak 🙏\n\nIzin menyapa sebentar dari *Distributor Lakban Pekanbaru*. Apakah minggu ini ada kebutuhan *lakban atau bahan packing* yang perlu kami siapkan kak? {Stok kami lengkap dan siap antar hari ini|Semua ukuran lakban & wrapping lagi ready kak} 📦\n\nJika belum perlu tidak apa-apa ya kak, semoga usahanya selalu lancar dan berkembang. Terima kasih 🙏',
    },
    {
        id: 'bawaan-dlp-08',
        kategori: 'dlp',
        nama: 'DLP #08 — Fokus Online Shop & Ekspedisi',
        isi: '{Halo|Hai} kakak 👋\n\nBiar proses packing paket di tempat kakak tetap cepat dan aman, jangan sampai kehabisan *lakban, bubble wrap, polymailer, atau kertas thermal* ya kak 😊\n\nSemua perlengkapan packing di *Distributor Lakban Pekanbaru* lagi ready lengkap. {Tinggal kirim list kebutuhannya di sini|Mau minta daftar harga terbarunya kak?}, langsung kami siapkan hari ini 🙏📦',
    },
    {
        id: 'bawaan-dlp-09',
        kategori: 'dlp',
        nama: 'DLP #09 — Cek Kepuasan Order Sebelumnya',
        isi: '{Halo|Hai} kakak 😊\n\nApa kabar kak? Kami dari *Distributor Lakban Pekanbaru* mau menyapa sekaligus memastikan *lakban / bahan packing* dari pesanan sebelumnya cocok dan memuaskan ya kak 🙏\n\nKalau sudah waktunya restok lagi, kami siap bantu siapkan kirimannya kapan saja. Tinggal balas chat ini ya kak ✨',
    },
    {
        id: 'bawaan-dlp-10',
        kategori: 'dlp',
        nama: 'DLP #10 — Info Varian Lengkap (Bening, Cokelat, Fragile, Warna)',
        isi: '{Halo|Selamat beraktivitas} kakak 🙏\n\nInfo singkat dari *Distributor Lakban Pekanbaru* nih kak: seluruh ukuran lakban (90y, 100y, 200y, 300y, 500y — bening, cokelat, fragile, maupun warna) serta bubble wrap dan stretch film saat ini *ready stock* lengkap ya kak 📦\n\nKalau kakak mau order ulang atau tambah item packing lain, langsung chat kami saja ya kak 😊',
    },
    {
        id: 'bawaan-dlp-11',
        kategori: 'dlp',
        nama: 'DLP #11 — Sapaan Hangat Tanpa Memaksa',
        isi: '{Hai|Halo} kakak 🌿\n\nSemoga pekerjaan dan usaha kakak hari ini berjalan mulus ya. Kami dari *Distributor Lakban Pekanbaru* hanya ingin mengingatkan bahwa kami selalu siap jika kakak sewaktu-waktu membutuhkan restok *lakban atau bahan packing lainnya* dengan pengiriman cepat 😊\n\nDitunggu kabar baik dan orderan berikutnya ya kak 🙏',
    },
    {
        id: 'bawaan-dlp-12',
        kategori: 'dlp',
        nama: 'DLP #12 — Antisipasi Stok Habis Mendadak',
        isi: '{Halo|Hai} kakak 👋\n\nMumpung stok gudang *Distributor Lakban Pekanbaru* masih lengkap dan pengiriman lancar, yuk cek sebentar stok *lakban, bubble wrap, dan wrapping* kakak biar tidak kehabisan mendadak saat lagi banyak kiriman 📦😊\n\nKalau mau langsung order atau tanya harga dus-dusan, boleh langsung balas chat ini ya kak 🙏',
    },
];

function muatSemua() {
    const file = FILE_TEMPLATE();
    let kustom = [];
    if (fs.existsSync(file)) {
        try {
            kustom = JSON.parse(fs.readFileSync(file, 'utf-8'));
            if (!Array.isArray(kustom)) kustom = [];
        } catch {
            kustom = [];
        }
    }
    return [...TEMPLATE_BAWAAN, ...kustom];
}

function simpan({ nama, isi }) {
    const file = FILE_TEMPLATE();
    let kustom = [];
    if (fs.existsSync(file)) {
        try { kustom = JSON.parse(fs.readFileSync(file, 'utf-8')) || []; } catch { kustom = []; }
    }
    const template = { id: 'template-' + Date.now(), nama, isi };
    kustom.push(template);
    fs.writeFileSync(file, JSON.stringify(kustom, null, 2));
    return template;
}

function hapus(id) {
    if (String(id).startsWith('bawaan-')) return;
    const file = FILE_TEMPLATE();
    if (!fs.existsSync(file)) return;
    let kustom = [];
    try { kustom = JSON.parse(fs.readFileSync(file, 'utf-8')) || []; } catch { kustom = []; }
    fs.writeFileSync(file, JSON.stringify(kustom.filter((t) => t.id !== id), null, 2));
}

module.exports = { muatSemua, simpan, hapus };
