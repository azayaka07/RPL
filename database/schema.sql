-- ============================================================
-- SPKOM - Sistem Pengelolaan Kegiatan Organisasi Mahasiswa
-- Schema SQL untuk Cloudflare D1 (jalankan dari D1 Console)
-- ============================================================
PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------------
-- Tabel pengguna (akun) - kamus data: id_pengguna, username,
-- password_hash, peran, status_akun, gagal_login
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pengguna (
  id_pengguna   TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  nama_pengguna TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  peran         TEXT NOT NULL
                CHECK (peran IN ('Peserta','Panitia','Ketua Organisasi','Pembina','Admin')),
  status_akun   TEXT NOT NULL DEFAULT 'Aktif'
                CHECK (status_akun IN ('Aktif','Terkunci')),
  gagal_login   INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------------------------
-- Tabel kegiatan - kamus data: id_kegiatan, nama_kegiatan,
-- tanggal_mulai, tanggal_selesai, lokasi, kuota, sisa_kuota,
-- status_kegiatan, alasan_penolakan, tanggal_buka_daftar,
-- tanggal_tutup_daftar
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kegiatan (
  id_kegiatan         TEXT PRIMARY KEY,
  nama_kegiatan       TEXT NOT NULL,
  tanggal_mulai       TEXT NOT NULL,   -- ISO 8601 datetime
  tanggal_selesai     TEXT NOT NULL,
  lokasi              TEXT NOT NULL,
  kuota               INTEGER NOT NULL,
  sisa_kuota          INTEGER NOT NULL,
  status_kegiatan     TEXT NOT NULL DEFAULT 'Diajukan'
                      CHECK (status_kegiatan IN ('Diajukan','Dibuka','Ditolak','Selesai')),
  alasan_penolakan    TEXT,
  tanggal_buka_daftar TEXT NOT NULL,
  tanggal_tutup_daftar TEXT NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------------------------
-- Tabel pendaftaran - kamus data: kode_registrasi, id_kegiatan,
-- nim, nama_peserta, email, tanggal_daftar, status_pendaftaran
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pendaftaran (
  kode_registrasi    TEXT PRIMARY KEY,
  id_kegiatan        TEXT NOT NULL REFERENCES kegiatan(id_kegiatan),
  nim                TEXT NOT NULL,
  nama_peserta       TEXT NOT NULL,
  email              TEXT NOT NULL,
  tanggal_daftar     TEXT NOT NULL DEFAULT (datetime('now')),
  status_pendaftaran TEXT NOT NULL DEFAULT 'Aktif'
                     CHECK (status_pendaftaran IN ('Aktif','Dibatalkan')),
  UNIQUE (id_kegiatan, nim)
);

-- ------------------------------------------------------------------
-- Tabel kehadiran - kamus data: id_kehadiran, id_kegiatan, nim,
-- waktu_presensi, status_verifikasi
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kehadiran (
  id_kehadiran    TEXT PRIMARY KEY,
  id_kegiatan     TEXT NOT NULL REFERENCES kegiatan(id_kegiatan),
  nim             TEXT NOT NULL,
  waktu_presensi  TEXT NOT NULL DEFAULT (datetime('now')),
  status_verifikasi TEXT NOT NULL DEFAULT 'Menunggu'
                    CHECK (status_verifikasi IN ('Menunggu','Terverifikasi','Ditolak')),
  UNIQUE (id_kegiatan, nim)
);

-- ------------------------------------------------------------------
-- Tabel sertifikat - kamus data: no_sertifikat, id_kegiatan, nim,
-- status_pengesahan
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sertifikat (
  no_sertifikat    TEXT PRIMARY KEY,
  id_kegiatan      TEXT NOT NULL REFERENCES kegiatan(id_kegiatan),
  nim              TEXT NOT NULL,
  tanggal_terbit   TEXT NOT NULL DEFAULT (datetime('now')),
  status_pengesahan TEXT NOT NULL DEFAULT 'Belum'
                   CHECK (status_pengesahan IN ('Belum','Sah')),
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (id_kegiatan, nim)
);

-- ------------------------------------------------------------------
-- Tabel laporan kegiatan - model LaporanKegiatan pada diagram kelas
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS laporan_kegiatan (
  id_laporan            TEXT PRIMARY KEY,
  id_kegiatan           TEXT NOT NULL UNIQUE REFERENCES kegiatan(id_kegiatan),
  tanggal_disusun       TEXT NOT NULL DEFAULT (datetime('now')),
  jumlah_hadir          INTEGER NOT NULL DEFAULT 0,
  persentase_kehadiran  REAL NOT NULL DEFAULT 0,
  status_pengesahan     TEXT NOT NULL DEFAULT 'Belum'
                        CHECK (status_pengesahan IN ('Belum','Sah','Ditolak'))
);

-- ------------------------------------------------------------------
-- Tabel notifikasi (simulasi email, ditampilkan di layar)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifikasi (
  id_notifikasi INTEGER PRIMARY KEY AUTOINCREMENT,
  judul         TEXT NOT NULL,
  isi           TEXT NOT NULL,
  target_type   TEXT NOT NULL CHECK (target_type IN ('semua','peran','nim')),
  target_value  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------------------------
-- Tabel sesi (token bertanda tangan, cookie HttpOnly)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesi (
  id_sesi     TEXT PRIMARY KEY,
  id_pengguna TEXT NOT NULL REFERENCES pengguna(id_pengguna),
  token       TEXT NOT NULL UNIQUE,
  expired_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------------------------
-- Index
-- ------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_kegiatan_status     ON kegiatan(status_kegiatan);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_kegiatan ON pendaftaran(id_kegiatan);
CREATE INDEX IF NOT EXISTS idx_pendaftaran_nim      ON pendaftaran(nim);
CREATE INDEX IF NOT EXISTS idx_kehadiran_kegiatan   ON kehadiran(id_kegiatan);
CREATE INDEX IF NOT EXISTS idx_sesi_token           ON sesi(token);
CREATE INDEX IF NOT EXISTS idx_sesi_expired         ON sesi(expired_at);
