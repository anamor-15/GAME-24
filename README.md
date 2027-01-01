# Game 24

Game 24 multipemain berbasis web (PWA), bisa dipasang di Android dan iOS. Ada juga mode main sendiri dan alat cek kartu remi, keduanya offline.

## Cara deploy ke GitHub Pages
1. Buat repository baru di GitHub (pilih **Public**), misalnya `game24`.
2. Di halaman repo: **Add file → Upload files**, lalu seret **semua isi folder ini**
   (termasuk folder `js`, `css`, `fonts`, `icons`, `vendor`). `index.html` harus ada di paling luar.
3. Tekan **Commit changes**.
4. Buka **Settings → Pages**. Pada *Source* pilih **Deploy from a branch**, branch `main`, folder `/ (root)`, lalu **Save**.
5. Tunggu 1–2 menit. Game bisa dibuka di `https://USERNAME.github.io/game24/`.

## Pasang di HP
- **Android (Chrome):** menu ⋮ → *Instal aplikasi* / *Tambahkan ke layar utama*.
- **iPhone (Safari):** tombol Bagikan → *Tambah ke Layar Utama*.

## Cara main
1. Satu orang **Buat room baru** (jadi host), lalu membagikan kode 5 karakter.
2. Pemain lain memasukkan nama dan kode, lalu **Gabung**.
3. Host mengatur jumlah pemain, jumlah sesi, menit per sesi, dan tombol kurung, lalu mulai.
4. Tiap sesi: susun jawaban, tekan **Saya tahu!** (jawaban terkunci). Ikon pemain yang sudah menekan bel
   bergetar dan diberi lonceng di layar pemain lain, tanpa tulisan.
5. Sesi selesai saat **waktu habis**, atau saat **tinggal 1 pemain yang belum menjawab** (tidak perlu menunggu waktu).
6. Dari pemain yang belum menjawab, **satu orang dipilih acak** sebagai penentu. Dia punya 20 detik untuk
   menantang **satu** pemain yang sudah menekan bel, atau melewatinya.
7. Hasil diungkap, dengan **satu pop up** di semua layar (tampil sekitar 8,5 detik, ketukan di awal diabaikan):
   - Pemain yang ditantang menjawab **salah**: yang muncul pop up milik pemain itu ("sok tau").
   - Pemain yang ditantang menjawab **benar**, atau tidak ada yang ditantang: yang muncul pop up pemain yang tidak
     menekan bel ("cemen"). Beberapa pemain digabung dalam satu kalimat ("A & B ...").
   - Semua pemain menekan bel dan tidak ada yang salah ditantang: tanpa pop up.
8. Host memulai sesi berikutnya. Tombol chat di pojok kanan atas untuk memanas-manasi lawan
   (pesan cepat atau ketik sendiri, maksimal 80 huruf). Pesan juga muncul sebagai gelembung di atas ikon pengirim.

Ikon pemain: 4 pemain pertama di pojok layar, pemain ke-5 dan seterusnya berjajar di sisi kiri dan kanan.

| Keadaan | Poin |
|---|---|
| Terlambat menekan bel | −1 |
| Menekan bel, tidak ditantang (apa pun jawabannya) | 1 |
| Ditantang, jawaban benar | 2 |
| Ditantang, jawaban salah | −2 |

## Layar memuat dan watermark
Saat game dibuka tampil layar pembuka (logo, animasi, tulisan **@anamorAsset**). Layar serupa muncul lagi saat menyambung
ke room. Tulisan watermark ada di `index.html` (elemen `.watermark`); ubah di situ kalau perlu.

## Aturan bilangan bulat
Hasil **setiap** operasi harus bilangan bulat, termasuk hasil antara. 8 ÷ 4 boleh, 8 ÷ 3 tidak boleh, dan jawaban
seperti 8 ÷ (3 − 8 ÷ 3) dianggap salah. Soal hanya dipilih dari kombinasi yang punya jalan keluar bilangan bulat
(tanpa kurung 195 soal, dengan kurung 397 soal). Alat Cek kartu 24 memakai aturan yang sama.

## Avatar
Sebelum bermain, pilih avatar di beranda (tombol bulat di samping kolom nama). Ada 16 gambar kartun benda
(roket, pizza, payung, bohlam, kaktus, cupcake, kunci, perahu layar, balon udara, teko, kamera, es krim, awan,
planet, kado, jangkar), tanpa wajah, hewan, atau manusia. Setiap pemain di satu room punya avatar berbeda: kalau
pilihanmu sudah dipakai, kamu diberi yang masih kosong. Di ruang tunggu, ketuk avatarmu (tulisan **Ganti**) untuk
menggantinya. Avatar muncul di ikon pemain, ruang tunggu, papan skor, hasil sesi, dan pop up.
Gambarnya ada di `js/avatars.js` (SVG, gampang ditambah).

## Efek suara
Semua suara dibuat langsung oleh browser (tanpa file audio): detak jam di 10 detik terakhir, bel saat ada pemain
yang tahu, suara pop up yang ceria saat pop up akhir sesi muncul, bunyi waktu habis, tepuk tangan, dan lainnya.
Tidak ada suara tawa atau sorakan. Tombol speaker di
bagian atas (atau tautan **Suara** di beranda) untuk membisukan. Pilihan ini diingat di perangkat.
Browser baru mengizinkan suara setelah layar disentuh sekali, jadi suara mulai berbunyi setelah sentuhan pertama.

## Main sendiri (latihan)
Tombol **Main sendiri** di beranda. Tidak butuh teman dan **tidak butuh internet** setelah game dibuka sekali.
Ada stopwatch (tanpa batas waktu), tombol Lewati dan Lihat jawaban, serta statistik (benar, beruntun, tercepat)
yang disimpan di perangkat.

## Cek kartu 24 (solver)
Tombol **Cek kartu 24** di beranda, juga offline. Pilih empat kartu remi, lalu aplikasi menjawab apakah bisa
jadi 24 dan menampilkan cara-caranya. A = 1, J/Q/K = 11/12/13 (ada pilihan agar J, Q, K bernilai 10).
Satu jenis kartu maksimal 4. Kalau angka dari permainan bisa 1–13, semua kombinasi sudah dicek terhadap
pencarian menyeluruh di tes.

## Hal yang perlu diketahui
- **HP host memegang permainan.** Host sebaiknya tidak menutup game atau pindah aplikasi terlalu lama.
- Para pemain terhubung lewat **server relay MQTT publik gratis** (EMQX, cadangan HiveMQ).
  Tidak ada jaminan selalu aktif, dan datanya tidak privat, jadi jangan pakai nama atau data sensitif.
  Untuk pemakaian serius, ganti alamatnya di `js/config.js` dengan broker milikmu.
- Pemeriksaan jawaban dilakukan di HP host. Cocok untuk main bareng teman, bukan untuk lomba berhadiah.

## Isi folder
| File | Fungsi |
|---|---|
| `js/logic.js` | Aturan, soal, poin, solver 24 |
| `js/sound.js` | Efek suara sintetis |
| `js/avatars.js` | 16 avatar benda (SVG) |
| `js/net.js`, `js/config.js` | Sambungan antar pemain |
| `js/app.js`, `css/style.css` | Tampilan |
| `manifest.webmanifest`, `sw.js`, `icons/` | Agar bisa dipasang di HP |
| `tests/` | Tes aturan: `node --test tests/logic.test.mjs` |

Pustaka: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT). Font: Bricolage Grotesque dan Figtree (OFL).
