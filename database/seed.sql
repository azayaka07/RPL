-- ============================================================
-- SPKOM - Seed data (jalankan dari D1 Console SETELAH schema.sql)
-- Membuat 1 akun Admin.
-- ============================================================
PRAGMA foreign_keys = ON;

-- Akun Admin awal (username: admin, password: AdminSPKOM2026!)
-- Ganti kata sandi segera setelah login pertama kali.
INSERT INTO pengguna (
  id_pengguna,
  username,
  nama_pengguna,
  email,
  password_hash,
  peran,
  status_akun,
  gagal_login
) VALUES (
  'PGN-0001',
  'admin',
  'Administrator SPKOM',
  'admin@spkom.local',
  'pbkdf2_sha256$100000$da26d599f2fa312c79a736ac0f0571e3$20fb7df58a01dbb3a307db858e6d61896139d47d33e8d9da6d470a586349f3864cf7f394baa52ddba535df6d0ee01ac02dd410863da0e88ef343aac10119dcc9',
  'Admin',
  'Aktif',
  0
);
