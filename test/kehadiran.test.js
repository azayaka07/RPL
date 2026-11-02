const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
const database = require('../srcdb');
const {
  ajukanKegiatan,
  daftarPeserta,
  putuskanKegiatan
} = require('../srcproses1_pendaftaran');
const {
  catatPresensi,
  daftarKehadiranKegiatan,
  rekapKehadiran,
  verifikasiKehadiran
} = require('../srcproses2_kehadiran');

test('Proses 2.0: presensi tervalidasi, verifikasi, dan rekap', (t) => {
  database.initializeDatabase();
  t.after(() => database.closeDatabase());

  const event = ajukanKegiatan({
    nama_kegiatan: 'Seminar RPL',
    tanggal_mulai: '2026-11-02T12:00:00',
    tanggal_selesai: '2026-11-02T12:00:00',
    tanggal_buka_daftar: '2026-11-02',
    tanggal_tutup_daftar: '2026-11-02',
    lokasi: 'Aula Kampus',
    kuota: 2
  }).kegiatan;
  putuskanKegiatan(event.id_kegiatan, 'Setuju');
  const peserta1 = {
    username: '123456789012',
    nama_pengguna: 'Nama Peserta',
    email: 'peserta@example.test'
  };
  const peserta2 = {
    username: '123456789013',
    nama_pengguna: 'Peserta Kedua',
    email: 'kedua@example.test'
  };
  const now = new Date(2026, 10, 2, 12, 0, 0);
  const first = daftarPeserta(event.id_kegiatan, peserta1, now);
  const second = daftarPeserta(event.id_kegiatan, peserta2, now);
  const timestamp = event.tanggal_mulai;

  assert.equal(catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: first.pendaftaran.kode_registrasi,
    waktu: timestamp
  }, peserta2).statusCode, 403);
  assert.equal(catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: first.pendaftaran.kode_registrasi,
    waktu: '2026-11-02T12:00:01.000Z'
  }, peserta1).statusCode, 400);
  assert.equal(catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: first.pendaftaran.kode_registrasi,
    waktu: '2026-02-31T12:00:00.000Z'
  }, peserta1).statusCode, 400);

  const attendance1 = catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: first.pendaftaran.kode_registrasi,
    waktu: timestamp
  }, peserta1);
  const attendance2 = catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: second.pendaftaran.kode_registrasi,
    waktu: timestamp
  }, peserta2);
  assert.equal(attendance1.kehadiran.status_verifikasi, 'Menunggu');
  assert.equal(attendance2.kehadiran.status_verifikasi, 'Menunggu');
  assert.equal(daftarKehadiranKegiatan(event.id_kegiatan).length, 2);
  assert.equal(catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: first.pendaftaran.kode_registrasi,
    waktu: timestamp
  }, peserta1).statusCode, 409);

  verifikasiKehadiran(attendance1.kehadiran.id_kehadiran, 'Valid');
  verifikasiKehadiran(attendance2.kehadiran.id_kehadiran, 'Tidak valid');
  assert.deepEqual(rekapKehadiran(event.id_kegiatan), {
    id_kegiatan: event.id_kegiatan,
    nama_kegiatan: 'Seminar RPL',
    jumlah_hadir: 1,
    jumlah_terdaftar: 2,
    persentase_kehadiran: 50
  });
  assert.equal(rekapKehadiran('KGT-9999'), null);
});
