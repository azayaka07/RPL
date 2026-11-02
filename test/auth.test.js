const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

process.env.DB_PATH = ':memory:';
process.env.SEED_KETUA_USERNAME = 'ketua';
process.env.SEED_KETUA_NAME = 'Ketua Demo';
process.env.SEED_KETUA_EMAIL = 'ketua@example.test';
process.env.SEED_KETUA_PASSWORD = 'KetuaDemo2026!';

const database = require('../srcdb');
const {
  ajukanAkunPeran,
  buatAkunPeserta,
  cekPeran,
  daftarPermohonanAkun,
  loginPengguna,
  pathBeranda,
  putuskanPermohonanAkun,
  setSessionPengguna
} = require('../srcproses4_autentikasi');

test('Proses 4.0: buat akun, login generik, penguncian, dan hak akses', async (t) => {
  database.initializeDatabase();
  database.seedDefaultUsers();
  t.after(() => database.closeDatabase());

  const seeds = database.getDatabase()
    .prepare('SELECT peran, password_hash FROM D4 ORDER BY peran')
    .all();
  assert.equal(seeds.length, 1);
  assert.ok(seeds.every((user) => bcrypt.getRounds(user.password_hash) === 10));

  assert.deepEqual(buatAkunPeserta({
    nim: '12345',
    nama: 'Nama Peserta',
    email: 'peserta@example.test',
    kata_sandi: 'KataSandi123'
  }).success, false);
  assert.equal(buatAkunPeserta({
    nim: '123456789011',
    nama: 'Nama Peserta',
    email: `${'a'.repeat(90)}@example.test`,
    kata_sandi: 'KataSandi123'
  }).success, false);

  const registered = buatAkunPeserta({
    nim: '123456789012',
    nama: 'Nama Peserta',
    email: 'peserta@example.test',
    kata_sandi: 'KataSandi123'
  });
  assert.deepEqual(registered, { success: true });
  assert.equal(
    database.getDatabase().prepare('SELECT peran FROM D4 WHERE username = ?')
      .get('123456789012').peran,
    'Peserta'
  );
  assert.match(
    database.getDatabase().prepare('SELECT password_hash FROM D4 WHERE username = ?')
      .get('123456789012').password_hash,
    /^\$2[aby]\$/
  );
  assert.equal(buatAkunPeserta({
    nim: '123456789012',
    nama: 'Nama Peserta',
    email: 'peserta@example.test',
    kata_sandi: 'KataSandi123'
  }).success, false);

  assert.deepEqual(ajukanAkunPeran({
    username: 'petugas-baru',
    nama: 'Petugas Baru',
    email: 'petugas@example.test',
    kata_sandi: 'KataSandi123',
    peran: 'Panitia'
  }), { success: true });
  assert.equal(loginPengguna('petugas-baru', 'KataSandi123').success, false);
  assert.equal(daftarPermohonanAkun().length, 1);
  assert.equal(daftarPermohonanAkun()[0].password_hash, undefined);
  assert.equal(ajukanAkunPeran({
    username: 'petugas-baru',
    nama: 'Petugas Baru',
    email: 'petugas@example.test',
    kata_sandi: 'KataSandi123',
    peran: 'Ketua'
  }).success, false);
  assert.deepEqual(putuskanPermohonanAkun(1, 'Setuju'), {
    success: true,
    peran: 'Panitia'
  });
  assert.equal(loginPengguna('petugas-baru', 'KataSandi123').user.peran, 'Panitia');

  assert.equal(ajukanAkunPeran({
    username: 'pembina-baru',
    nama: 'Pembina Baru',
    email: 'pembina-baru@example.test',
    kata_sandi: 'KataSandi123',
    peran: 'Pembina'
  }).success, true);
  assert.equal(putuskanPermohonanAkun(2, 'Tolak').success, true);
  assert.equal(loginPengguna('pembina-baru', 'KataSandi123').success, false);
  assert.equal(putuskanPermohonanAkun(2, 'Setuju').statusCode, 404);

  const unknownAccount = loginPengguna('tidak-ada', 'SandiSalah');
  const firstFailure = loginPengguna('123456789012', 'SandiSalah');
  assert.equal(unknownAccount.message, firstFailure.message);
  assert.doesNotMatch(firstFailure.message, /sisa|percobaan|tersisa/i);

  for (let attempt = 2; attempt <= 5; attempt += 1) {
    loginPengguna('123456789012', 'SandiSalah');
  }
  const account = database.getDatabase()
    .prepare('SELECT status_akun, gagal_login FROM D4 WHERE username = ?')
    .get('123456789012');
  assert.deepEqual(account, { status_akun: 'Terkunci', gagal_login: 5 });
  assert.equal(loginPengguna('123456789012', 'KataSandi123').success, false);

  database.getDatabase().prepare(`
    UPDATE D4 SET status_akun = 'Aktif', gagal_login = 0 WHERE username = ?
  `).run('123456789012');
  const successfulLogin = loginPengguna('123456789012', 'KataSandi123');
  assert.equal(successfulLogin.success, true);
  assert.equal(pathBeranda(successfulLogin.user.peran), '/peserta');

  const session = {};
  setSessionPengguna(session, successfulLogin.user);
  assert.equal(session.peran, 'Peserta');
  assert.equal(session.password_hash, undefined);

  const requireOrganizer = cekPeran(['Panitia']);
  let redirectPath;
  requireOrganizer(
    { session: null },
    { redirect: (url) => { redirectPath = url; } },
    () => assert.fail('next tidak boleh dipanggil tanpa login')
  );
  assert.equal(redirectPath, '/login');

  let statusCode;
  let continued = false;
  requireOrganizer(
    { session: { id_pengguna: 'PGN-0004', peran: 'Peserta' } },
    {
      status: (status) => {
        statusCode = status;
        return { json: () => undefined };
      }
    },
    () => { continued = true; }
  );
  assert.equal(statusCode, 403);
  assert.equal(continued, false);

  requireOrganizer(
    { session: { id_pengguna: 'PGN-0001', peran: 'Panitia' } },
    {},
    () => { continued = true; }
  );
  assert.equal(continued, true);
});
