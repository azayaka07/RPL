const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
const database = require('../srcdb');
const {
  ajukanKegiatan,
  daftarKegiatanDibuka,
  daftarPeserta,
  daftarPesertaKegiatan,
  putuskanKegiatan,
  tandaiKegiatanSelesai
} = require('../srcproses1_pendaftaran');

test('Proses 1.0: pengajuan, keputusan, dan pendaftaran atomik', (t) => {
  database.initializeDatabase();
  t.after(() => database.closeDatabase());

  const invalid = ajukanKegiatan({
    nama_kegiatan: 'Tes',
    lokasi: 'A',
    kuota: 0
  });
  assert.equal(invalid.success, false);

  const event = ajukanKegiatan({
    nama_kegiatan: 'Seminar RPL',
    tanggal_mulai: '2026-11-02T09:00',
    tanggal_selesai: '2026-11-02T09:00',
    tanggal_buka_daftar: '2026-11-02',
    tanggal_tutup_daftar: '2026-11-02',
    lokasi: 'Aula Kampus',
    kuota: 1
  });
  assert.equal(event.kegiatan.id_kegiatan, 'KGT-0001');
  assert.equal(event.kegiatan.status_kegiatan, 'Diajukan');
  assert.equal(event.kegiatan.sisa_kuota, 1);
  assert.equal(daftarKegiatanDibuka().length, 0);

  assert.equal(putuskanKegiatan(event.kegiatan.id_kegiatan, 'Setuju').kegiatan.status_kegiatan, 'Dibuka');
  const peserta = {
    username: '123456789012',
    nama_pengguna: 'Nama Peserta',
    email: 'peserta@example.test'
  };
  const now = new Date(2026, 10, 2, 12, 0, 0);
  const registration = daftarPeserta(event.kegiatan.id_kegiatan, peserta, now);
  assert.equal(registration.success, true);
  assert.equal(registration.pendaftaran.kode_registrasi, 'REG-KGT-0001-0001');
  assert.equal(registration.pendaftaran.sisa_kuota, 0);
  assert.equal(daftarPesertaKegiatan(event.kegiatan.id_kegiatan).length, 1);
  assert.equal(
    database.getDatabase().prepare('SELECT sisa_kuota FROM D1 WHERE id_kegiatan = ?')
      .get(event.kegiatan.id_kegiatan).sisa_kuota,
    0
  );

  const duplicate = daftarPeserta(event.kegiatan.id_kegiatan, peserta, now);
  assert.equal(duplicate.success, false);
  assert.equal(duplicate.statusCode, 400);
  const anotherParticipant = daftarPeserta(event.kegiatan.id_kegiatan, {
    username: '123456789013',
    nama_pengguna: 'Nama Peserta Dua',
    email: 'dua@example.test'
  }, now);
  assert.equal(anotherParticipant.success, false);
  assert.equal(anotherParticipant.message, 'Kuota kegiatan sudah habis.');

  assert.equal(tandaiKegiatanSelesai(new Date('2026-11-03T00:00:00.000Z')), 1);
  assert.equal(
    database.getDatabase().prepare('SELECT status_kegiatan FROM D1 WHERE id_kegiatan = ?')
      .get(event.kegiatan.id_kegiatan).status_kegiatan,
    'Selesai'
  );
});
