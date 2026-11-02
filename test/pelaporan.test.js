const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
const database = require('../srcdb');
const {
  ajukanKegiatan,
  daftarPeserta,
  putuskanKegiatan
} = require('../srcproses1_pendaftaran');
const { catatPresensi, verifikasiKehadiran } = require('../srcproses2_kehadiran');
const {
  daftarSertifikatPeserta,
  putuskanLaporan,
  susunLaporan
} = require('../srcproses3_pelaporan');

test('Proses 3.0: laporan selesai, pengesahan D5, dan sertifikat milik peserta', (t) => {
  database.initializeDatabase();
  t.after(() => database.closeDatabase());

  const event = ajukanKegiatan({
    nama_kegiatan: 'Seminar RPL',
    tanggal_mulai: '2026-11-02T12:00:00',
    tanggal_selesai: '2026-11-02T12:00:00',
    tanggal_buka_daftar: '2026-11-02',
    tanggal_tutup_daftar: '2026-11-02',
    lokasi: 'Aula Kampus',
    kuota: 1
  }).kegiatan;
  putuskanKegiatan(event.id_kegiatan, 'Setuju');
  const participant = {
    username: '123456789012',
    nama_pengguna: 'Nama Peserta',
    email: 'peserta@example.test'
  };
  const eventTime = new Date(event.tanggal_mulai);
  const registration = daftarPeserta(event.id_kegiatan, participant, eventTime);
  const attendance = catatPresensi({
    id_kegiatan: event.id_kegiatan,
    kode_registrasi: registration.pendaftaran.kode_registrasi,
    waktu: event.tanggal_mulai
  }, participant);
  verifikasiKehadiran(attendance.kehadiran.id_kehadiran, 'Valid');

  const now = new Date(eventTime.getTime() + 1000);
  const originalAttendance = database.getDatabase()
    .prepare('SELECT * FROM D3').get();
  const reports = susunLaporan(now);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].jumlah_hadir, 1);
  assert.equal(reports[0].daftar_hadir[0].nim, participant.username);
  assert.equal(reports[0].pengesahan, null);
  assert.equal(daftarSertifikatPeserta(participant.username).length, 0);

  assert.equal(putuskanLaporan(event.id_kegiatan, 'Sah', 'PGN-0001', now).success, true);
  assert.equal(database.getDatabase().prepare('SELECT * FROM D3').get().status_verifikasi,
    originalAttendance.status_verifikasi);
  const certificates = daftarSertifikatPeserta(participant.username);
  assert.equal(certificates.length, 1);
  assert.equal(certificates[0].no_sertifikat, 'SERT-KGT-0001-123456789012');
  assert.equal(daftarSertifikatPeserta('123456789013').length, 0);

  assert.equal(putuskanLaporan(event.id_kegiatan, 'Ditolak', 'PGN-0001', now).success, true);
  assert.equal(daftarSertifikatPeserta(participant.username).length, 0);
  assert.equal(putuskanLaporan(event.id_kegiatan, 'lain', 'PGN-0001', now).success, false);
});
