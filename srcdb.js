const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

let database;

const schema = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS D1 (
    id_kegiatan TEXT PRIMARY KEY
      CHECK (
        id_kegiatan GLOB 'KGT-[0-9][0-9][0-9][0-9]'
        AND id_kegiatan BETWEEN 'KGT-0001' AND 'KGT-9999'
      ),
    nama_kegiatan TEXT NOT NULL CHECK (length(nama_kegiatan) BETWEEN 5 AND 100),
    tanggal_mulai TEXT NOT NULL,
    tanggal_selesai TEXT NOT NULL CHECK (tanggal_selesai = tanggal_mulai),
    tanggal_buka_daftar TEXT NOT NULL,
    tanggal_tutup_daftar TEXT NOT NULL
      CHECK (tanggal_tutup_daftar = tanggal_buka_daftar),
    lokasi TEXT NOT NULL CHECK (length(lokasi) BETWEEN 3 AND 100),
    kuota INTEGER NOT NULL CHECK (kuota BETWEEN 1 AND 1000),
    sisa_kuota INTEGER NOT NULL CHECK (sisa_kuota BETWEEN 0 AND kuota),
    status_kegiatan TEXT NOT NULL
      CHECK (status_kegiatan IN ('Diajukan', 'Dibuka', 'Ditolak', 'Selesai'))
  );

  CREATE TABLE IF NOT EXISTS D2 (
    kode_registrasi TEXT PRIMARY KEY
      CHECK (kode_registrasi GLOB 'REG-KGT-[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
    id_kegiatan TEXT NOT NULL REFERENCES D1(id_kegiatan),
    nim TEXT NOT NULL CHECK (
      length(nim) = 12 AND nim NOT GLOB '*[^0-9]*'
    ),
    nama_peserta TEXT NOT NULL CHECK (length(nama_peserta) BETWEEN 3 AND 100),
    email TEXT NOT NULL CHECK (length(email) <= 100 AND instr(email, '@') > 1),
    tanggal_daftar TEXT NOT NULL,
    UNIQUE (id_kegiatan, nim)
  );

  CREATE TABLE IF NOT EXISTS D3 (
    id_kehadiran TEXT PRIMARY KEY
      CHECK (
        id_kehadiran GLOB 'HDR-[0-9][0-9][0-9][0-9][0-9][0-9]'
        AND id_kehadiran BETWEEN 'HDR-000001' AND 'HDR-999999'
      ),
    id_kegiatan TEXT NOT NULL REFERENCES D1(id_kegiatan),
    nama_kegiatan TEXT NOT NULL,
    tanggal_mulai TEXT NOT NULL,
    nim TEXT NOT NULL CHECK (
      length(nim) = 12 AND nim NOT GLOB '*[^0-9]*'
    ),
    nama_peserta TEXT NOT NULL,
    waktu_presensi TEXT NOT NULL,
    status_verifikasi TEXT NOT NULL
      CHECK (status_verifikasi IN ('Menunggu', 'Terverifikasi', 'Ditolak')),
    UNIQUE (id_kegiatan, nim)
  );

  CREATE TABLE IF NOT EXISTS D4 (
    id_pengguna TEXT PRIMARY KEY
      CHECK (
        id_pengguna GLOB 'PGN-[0-9][0-9][0-9][0-9]'
        AND id_pengguna BETWEEN 'PGN-0001' AND 'PGN-9999'
      ),
    username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 30),
    nama_pengguna TEXT NOT NULL CHECK (length(nama_pengguna) BETWEEN 3 AND 100),
    email TEXT NOT NULL CHECK (instr(email, '@') > 1),
    password_hash TEXT NOT NULL CHECK (length(password_hash) BETWEEN 60 AND 128),
    peran TEXT NOT NULL CHECK (peran IN ('Peserta', 'Panitia', 'Ketua', 'Pembina')),
    status_akun TEXT NOT NULL CHECK (status_akun IN ('Aktif', 'Terkunci')),
    gagal_login INTEGER NOT NULL CHECK (gagal_login BETWEEN 0 AND 5)
  );

  CREATE TABLE IF NOT EXISTS D5 (
    id_kegiatan TEXT PRIMARY KEY,
    status_pengesahan TEXT NOT NULL
      CHECK (status_pengesahan IN ('Sah', 'Ditolak')),
    tanggal_pengesahan TEXT NOT NULL,
    id_pengesah TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS D6 (
    id_permohonan INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE CHECK (length(username) BETWEEN 3 AND 30),
    nama_pengguna TEXT NOT NULL CHECK (length(nama_pengguna) BETWEEN 3 AND 100),
    email TEXT NOT NULL CHECK (instr(email, '@') > 1),
    password_hash TEXT NOT NULL CHECK (length(password_hash) BETWEEN 60 AND 128),
    peran TEXT NOT NULL CHECK (peran IN ('Panitia', 'Ketua', 'Pembina')),
    tanggal_pengajuan TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_d1_status_tanggal
    ON D1(status_kegiatan, tanggal_buka_daftar);
  CREATE INDEX IF NOT EXISTS idx_d2_kegiatan
    ON D2(id_kegiatan);
  CREATE INDEX IF NOT EXISTS idx_d3_kegiatan_status
    ON D3(id_kegiatan, status_verifikasi);
`;

function getDatabase() {
  if (!database) {
    const configuredPath = process.env.DB_PATH || './data/spkom.sqlite';
    const databasePath = configuredPath === ':memory:'
      ? configuredPath
      : path.resolve(process.cwd(), configuredPath);

    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    }

    database = new Database(databasePath);
    database.pragma('foreign_keys = ON');
    database.pragma('journal_mode = WAL');
  }

  return database;
}

function initializeDatabase() {
  getDatabase().exec(schema);
}

function getNextId(tableName, prefix, digits) {
  const allowedTables = new Set(['D1', 'D4']);
  if (!allowedTables.has(tableName)) {
    throw new Error('Nama data store untuk pembuatan ID tidak dikenal.');
  }

  const row = getDatabase().prepare(
    `SELECT MAX(CAST(substr(id, ?) AS INTEGER)) AS nomor
     FROM (SELECT ${tableName === 'D1' ? 'id_kegiatan' : 'id_pengguna'} AS id FROM ${tableName})`
  ).get(prefix.length + 1);
  const nextNumber = (row.nomor || 0) + 1;
  const maximum = 10 ** digits - 1;

  if (nextNumber > maximum) {
    throw new Error(`Batas jumlah ID untuk ${tableName} telah tercapai.`);
  }

  return `${prefix}${String(nextNumber).padStart(digits, '0')}`;
}

function makeSeedUser(prefix, role) {
  const username = process.env[`${prefix}_USERNAME`];
  const name = process.env[`${prefix}_NAME`];
  const email = process.env[`${prefix}_EMAIL`];
  const password = process.env[`${prefix}_PASSWORD`];

  if (!username || !name || !email || !password) {
    throw new Error(`Konfigurasi seed ${role} belum lengkap di file .env.`);
  }
  if (password.length < 8) {
    throw new Error(`Kata sandi seed ${role} harus minimal 8 karakter.`);
  }

  return { username, name, email, password, role };
}

function seedDefaultUsers() {
  const seeds = [makeSeedUser('SEED_KETUA', 'Ketua')];
  const db = getDatabase();

  const seed = db.transaction(() => {
    const findUser = db.prepare('SELECT id_pengguna, peran FROM D4 WHERE username = ?');
    const addUser = db.prepare(`
      INSERT INTO D4 (
        id_pengguna, username, nama_pengguna, email, password_hash,
        peran, status_akun, gagal_login
      ) VALUES (?, ?, ?, ?, ?, ?, 'Aktif', 0)
    `);

    for (const user of seeds) {
      const existing = findUser.get(user.username);
      if (existing) {
        if (existing.peran !== user.role) {
          throw new Error(`Username seed ${user.username} sudah digunakan untuk peran lain.`);
        }
        continue;
      }

      addUser.run(
        getNextId('D4', 'PGN-', 4),
        user.username,
        user.name,
        user.email,
        bcrypt.hashSync(user.password, 10),
        user.role
      );
    }
  });

  seed();
}

function closeDatabase() {
  if (database) {
    database.close();
    database = undefined;
  }
}

module.exports = {
  closeDatabase,
  getDatabase,
  getNextId,
  initializeDatabase,
  seedDefaultUsers
};
