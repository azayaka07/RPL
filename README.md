# SPKOM - Sistem Pengelolaan Kegiatan Organisasi Mahasiswa

Stack: Cloudflare Pages + Pages Functions (Hono, JavaScript) + Cloudflare D1.
Bahasa antarmuka: Indonesia. Tanpa SMTP (bukti pendaftaran dan notifikasi ditampilkan di layar, dicatat di tabel `notifikasi`).

## Akun seed (Admin)

Dibuat oleh `seed.sql`:

| Field | Nilai |
|-------|-------|
| username | `admin` |
| kata sandi | `AdminSPKOM2026!` |
| peran | Admin |

Ganti kata sandi segera setelah login pertama kali.

## Struktur proyek

```
database/             # File database D1
  schema.sql          # Migrasi D1 (jalankan di D1 Console)
  seed.sql            # Seed 1 akun Admin
backend/              # Backend API (Hono, JavaScript)
  functions/api/[[path]].js   # Penghubung route API
frontend/             # Frontend statis (HTML + JS + CSS)
  index.html          # Landing page
  login.html          # Login semua peran
  register.html       # Daftar Peserta (self)
  logout.html         # Logout
  dashboard.html      # Dasbor berbasis peran
  kegiatan.html       # Ajukan/setuju/tolak/revisi kegiatan
  pendaftaran.html    # Daftar/batalkan pendaftaran
  presensi.html       # Presensi + verifikasi panitia
  laporan.html        # Laporan + sertifikat (Pembina) / sertifikat saya (Peserta)
  admin.html          # Kelola akun staf (Admin)
  style.css           # Gaya tampilan
  app.js              # Utilitas bersama
package.json          # Dependensi (hono, wrangler)
wrangler.toml         # Konfigurasi Pages + binding D1
README.md             # Panduan ini
```

## Langkah deploy lewat Cloudflare Dashboard

### A. Buat database D1
1. Masuk ke [dash.cloudflare.com](https://dash.cloudflare.com).
2. Pilih akun Anda → **Workers & Pages** → **D1** → **Create database**.
3. Pilih **Create empty database**, berikan nama (contoh: `spkom`), pilih region.
4. Catat **Database ID** (di halaman database).

### B. Jalankan migrasi dan seed
1. Di halaman database D1, buka tab **SQL** / **Console**.
2. Untuk database baru, salin seluruh isi `database/schema.sql` → **Run**.
   Untuk database yang sudah ada, jalankan `database/migrations/001_align_class_diagram.sql` satu kali.
3. Salin seluruh isi `database/seed.sql` → **Run** (membuat 1 akun Admin).
4. Verifikasi:
   ```sql
   SELECT id_pengguna, username, peran, status_akun FROM pengguna;
   -- harapan: baris admin, status Aktif
   SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;
   -- harapan: kegiatan, kehadiran, laporan_kegiatan, notifikasi, pendaftaran, pengguna, sertifikat, sesi
   ```

### C. Buat Pages project dan binding D1
1. **Workers & Pages** → **Create application** → **Pages**.
2. Pilih **Connect to Git** (rekomendasi, sehingga `npm install` dijalankan otomatis) atau **Direct upload**.
   - Jika Direct upload: unggah isi folder `frontend/` dan sertakan folder `backend/functions` di root proyek upload.
   - Konfigurasikan Functions directory di dashboard menjadi `backend/functions`.
3. Setelah project dibuat: **Settings** → **Functions** → **D1 databases** → **Add binding**.
   - **Variable name**: `DB`
   - **D1 database**: pilih `spkom` dari langkah A.
   - **Save**.
4. **Settings** → **Environment variables** → **Add variable**:
   - `SESSION_SECRET` = string rahasia acak panjang (contoh hasil `openssl rand -hex 32`)
   - `APP_URL` = URL halaman Pages Anda (contoh `https://spkom.pages.dev`)
   - **Save**.
5. **Deploy project**.
   - Lewat CLI: `wrangler pages deploy frontend --functions backend/functions --project-name spkom`

### D. Uji coba aplikasi
1. Buka URL Pages Anda.
2. Login dengan akun seed: username `admin`, kata sandi `AdminSPKOM2026!`.
3. Ganti kata sandi segera setelah login pertama kali (melalui panel Admin atau langsung di database).
4. Coba fitur sesuai peran:
   - **Admin**: buat akun Panitia/Ketua/Pembina, nonaktifkan, buka kunci.
   - **Panitia**: ajukan kegiatan, verifikasi kehadiran.
   - **Ketua Organisasi**: setuju/tolak kegiatan (wajib isi alasan penolakan).
   - **Peserta**: daftar diri, daftar kegiatan, presensi, batalkan pendaftaran, unduh sertifikat.
   - **Pembina**: susun laporan, sahkan sertifikat.

## Catatan keamanan
- Kata sandi tidak disimpan plaintext: hash dengan Web Crypto PBKDF2-SHA256 (salt per akun, 100.000 iterasi).
- Sesi tersimpan di cookie `spkom_sesi` (`HttpOnly`, `SameSite=Lax`); token divalidasi terhadap tabel `sesi` di D1.
- Akun dikunci setelah 5 kali gagal login berturut-turut; hanya Admin yang dapat membuka kunci.
- Jangan commit `SESSION_SECRET` ke repositori; isi via Environment Variables di dashboard.

## Fitur tambahan (versi 1.2)
1. **Alasan penolakan**: Ketua wajib mengisi `alasan_penolakan` saat menolak. Panitia dapat merevisi dan mengajukan ulang (status kembali `Diajukan`, `alasan_penolakan` dikosongkan).
2. **Pembatalan pendaftaran**: Peserta dapat membatalkan sebelum `tanggal_mulai` dan sebelum presensi. `sisa_kuota` bertambah 1, `status_pendaftaran` menjadi `Dibatalkan`, tidak dapat presensi setelah dibatalkan.
3. **Admin**: aktor baru (subclass `Pengguna`) dengan use case `Kelola Akun Staf` (buat, nonaktifkan, buka kunci akun `Terkunci`).
