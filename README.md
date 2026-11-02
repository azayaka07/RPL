# SPKOM

Sistem Pengelolaan Kegiatan Organisasi Mahasiswa berbasis Express, SQLite, dan HTML/CSS/JavaScript biasa. Seluruh menu dan pesan antarmuka menggunakan Bahasa Indonesia.

## Persyaratan

- Node.js 20 atau lebih baru
- npm

## Instalasi dan menjalankan

Di PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env`. Ganti `SESSION_SECRET` dengan nilai acak minimal 32 karakter. Nilai dapat dibuat dengan:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Kemudian instal dependensi dan jalankan aplikasi:

```powershell
npm install
npm start
```

Buka `http://localhost:3000`. Saat server mulai, tabel database dibuat dan akun seed ditambahkan bila belum ada. Inisialisasi seed dapat dijalankan secara terpisah dengan `npm run seed`.

## Akun seed

Nilai awal di `.env.example`:

| Peran | Username | Kata sandi awal |
|---|---|---|
| Ketua | `ketua` | `KetuaDemo2026!` |

Ganti kata sandi seed sebelum dipakai di luar demo lokal. Seed menyimpan hash bcrypt, bukan kata sandi. Pengunjung dapat mendaftar sebagai Peserta, Panitia, Ketua, atau Pembina. Akun Peserta langsung aktif; permohonan akun Panitia, Ketua, dan Pembina harus disetujui oleh akun Ketua yang sudah aktif. Akun Ketua seed diperlukan untuk persetujuan pertama. Akun Panitia dan Pembina dibuat melalui pendaftaran website setelah permohonan disetujui.

## Konfigurasi `.env`

| Variabel | Fungsi |
|---|---|
| `PORT` | Port HTTP, bawaan `3000` |
| `SESSION_SECRET` | Rahasia session, wajib minimal 32 karakter; ganti placeholder |
| `SESSION_SECURE` | `true` untuk cookie HTTPS; `false` untuk pengembangan lokal |
| `DB_PATH` | Lokasi file SQLite, bawaan `./data/spkom.sqlite`; gunakan `:memory:` hanya untuk tes |
| `BACKUP_DIR` | Folder keluaran cadangan, bawaan `./backups` |
| `SEED_KETUA_*` | Username, nama, email, dan kata sandi akun seed Ketua |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Pengaturan server email opsional |
| `SMTP_USER`, `SMTP_PASSWORD` | Kredensial SMTP opsional |
| `SMTP_FROM` | Alamat pengirim; bersama `SMTP_HOST` mengaktifkan pengiriman bukti pendaftaran |

Tanpa konfigurasi SMTP, aplikasi mencatat bahwa email tidak dikirim dan tetap menampilkan bukti pendaftaran di halaman Peserta. Jika SMTP digunakan, data pendaftaran dikirim ke server yang dikonfigurasi.

## Struktur dan batas proses

- `srcproses1_pendaftaran.js`: pengajuan/keputusan kegiatan, registrasi, dan kuota.
- `srcproses2_kehadiran.js`: presensi, verifikasi, dan rekap.
- `srcproses3_pelaporan.js`: laporan, pengesahan, dan sertifikat.
- `srcproses4_autentikasi.js`: akun, login, session, dan pengecekan peran.
- `srcdb.js`: skema serta akses SQLite. D1–D4 menggunakan nama tabel dan kolom sesuai kamus data.
- `D5`: tabel tambahan minimal untuk menyimpan keputusan Pembina secara persisten; diperlukan karena keputusan itu tidak memiliki kolom di D1–D4 dan D3 tetap hanya dibaca oleh Proses 3.0.
- `D6`: antrean permohonan akun dengan peran pengelola; akun baru dibuat di D4 setelah disetujui Ketua.
- `srcroutes.js`, `server.js`: route, middleware session/peran, dan konfigurasi Express.
- `public/`: halaman serta aset frontend.

Semua query menggunakan prepared statement. Proses 1.0–3.0 tidak membaca D4; Proses 4.0 tidak mengakses D1–D3. Cookie session memakai `httpOnly`, `sameSite=lax`, dan `secure` yang dapat diatur melalui `.env`. Setelah waktu kegiatan lewat, status kegiatan yang masih `Dibuka` otomatis berubah menjadi `Selesai` paling lambat pada siklus pemeriksaan berikutnya (60 detik).

## Endpoint utama

| Endpoint | Peran | Fungsi |
|---|---|---|
| `POST /api/auth/register` | Publik | Buat akun Peserta |
| `POST /api/auth/request-role` | Publik | Ajukan akun Panitia, Ketua, atau Pembina untuk persetujuan |
| `POST /api/auth/login` | Publik | Login semua peran |
| `GET /api/akun/permohonan` | Ketua | Lihat permohonan akun |
| `PATCH /api/akun/permohonan/:id/keputusan` | Ketua | Setujui atau tolak permohonan akun |
| `POST /api/auth/logout` | Session | Logout |
| `GET /api/kegiatan` | Peserta | Lihat kegiatan yang dibuka |
| `POST /api/kegiatan` | Panitia | Ajukan kegiatan |
| `GET /api/pengajuan` | Ketua | Lihat pengajuan |
| `PATCH /api/pengajuan/:id/keputusan` | Ketua | Setujui atau tolak |
| `POST /api/kegiatan/:id/pendaftaran` | Peserta | Daftar kegiatan |
| `GET /api/kegiatan/:id/peserta` | Panitia | Lihat pendaftar |
| `POST /api/presensi` | Peserta | Catat presensi |
| `GET /api/kegiatan/:id/kehadiran` | Panitia | Lihat dan verifikasi kehadiran |
| `PATCH /api/kehadiran/:id/verifikasi` | Panitia | Verifikasi kehadiran |
| `GET /api/kegiatan/:id/rekap` | Panitia | Lihat jumlah dan persentase hadir |
| `GET /api/laporan` | Pembina | Lihat laporan kegiatan yang selesai |
| `PATCH /api/laporan/:id/keputusan` | Pembina | Sahkan atau tolak laporan |
| `GET /api/sertifikat` | Peserta | Lihat sertifikat milik sendiri |

Route halaman dan API selain login/buat akun memerlukan session dan pengecekan peran.

## Pengujian

Jalankan tes otomatis:

```powershell
npm test
```

Skenario uji manual:

1. **Buat akun dan login:** buka `/buat-akun`. Peserta dapat langsung membuat akun dengan NIM 12 digit; akun Panitia, Ketua, dan Pembina harus menunggu persetujuan Ketua. Masuk setelah akun aktif.
2. **Login salah dan akun terkunci:** masukkan kata sandi yang salah lima kali. Respons harus selalu generik tanpa informasi sisa percobaan; akun lalu terkunci. Buka kembali hanya melalui `npm run unlock -- <nim>`.
3. **Perlindungan halaman:** logout, lalu buka `/peserta` atau `/panitia`; browser harus diarahkan ke `/login`. Login sebagai Peserta lalu buka `/panitia`; server harus menolak dengan HTTP 403.
4. **Alur kegiatan sampai sertifikat:**
   - Login sebagai Panitia dan ajukan kegiatan. Waktu selesai harus sama dengan waktu mulai; tanggal tutup pendaftaran harus sama dengan tanggal buka.
   - Login sebagai Ketua dan setujui pengajuan.
   - Buat/login sebagai Peserta dan daftar pada tanggal pendaftaran.
   - Pada waktu kegiatan, kirim presensi dengan kode registrasi. Waktu yang dimasukkan harus berada dalam rentang kegiatan.
   - Login sebagai Panitia, verifikasi kehadiran sebagai valid, lalu lihat rekap.
   - Setelah waktu kegiatan lewat, login sebagai Pembina, periksa laporan, lalu sahkan. Jika ditolak, Panitia dapat memperbaiki status verifikasi dan Pembina dapat memeriksa ulang.
   - Login kembali sebagai Peserta dan buka sertifikat. Sertifikat dapat dicetak atau disimpan ke PDF dari dialog cetak browser; akun lain tidak dapat melihatnya.

## Utilitas CLI

- Buka akun terkunci tanpa UI: `npm run unlock -- <username>`
- Buat snapshot SQLite: `npm run backup`

`npm run backup` dapat dijadwalkan harian melalui Windows Task Scheduler. File cadangan tersimpan di `BACKUP_DIR`.
