const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
process.env.SESSION_SECRET = 'workflow-test-secret-with-more-than-thirty-two-characters';
process.env.SESSION_SECURE = 'false';
process.env.SEED_KETUA_USERNAME = 'ketua';
process.env.SEED_KETUA_NAME = 'Ketua Demo';
process.env.SEED_KETUA_EMAIL = 'ketua@example.test';
process.env.SEED_KETUA_PASSWORD = 'KetuaDemo2026!';

const { closeDatabase } = require('../srcdb');
const { createApp } = require('../server');

function localDateTime(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localDate(date) {
  return localDateTime(date).slice(0, 10);
}

async function postJson(url, body, cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) {
    headers.Cookie = cookie;
  }
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}

async function patchJson(url, body, cookie) {
  return fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookie
    },
    body: JSON.stringify(body)
  });
}

async function login(baseUrl, username, kataSandi) {
  const response = await postJson(`${baseUrl}/api/auth/login`, {
    username,
    kata_sandi: kataSandi
  });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

async function requestRoleAccount(baseUrl, ketuaCookie, username, role) {
  const request = await postJson(`${baseUrl}/api/auth/request-role`, {
    username,
    nama: `${role} Uji`,
    email: `${username}@example.test`,
    kata_sandi: 'KataSandi123',
    peran: role
  });
  assert.equal(request.status, 202);

  const applications = await fetch(`${baseUrl}/api/akun/permohonan`, {
    headers: { Cookie: ketuaCookie }
  });
  const pending = await applications.json();
  const application = pending.find((item) => item.username === username);
  assert.ok(application);

  const approval = await patchJson(
    `${baseUrl}/api/akun/permohonan/${application.id_permohonan}/keputusan`,
    { keputusan: 'Setuju' },
    ketuaCookie
  );
  assert.equal(approval.status, 200);
}

test('Alur HTTP kegiatan sampai sertifikat dengan pembatasan pemilik', async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    closeDatabase();
  });

  const ketuaCookie = await login(baseUrl, 'ketua', 'KetuaDemo2026!');
  await requestRoleAccount(baseUrl, ketuaCookie, 'panitia-uji', 'Panitia');
  const panitiaCookie = await login(baseUrl, 'panitia-uji', 'KataSandi123');
  const now = new Date(Date.now() - 2 * 60 * 1000);
  const eventTime = localDateTime(now);
  const proposalResponse = await postJson(`${baseUrl}/api/kegiatan`, {
    nama_kegiatan: 'Pengujian Alur SPKOM',
    tanggal_mulai: eventTime,
    tanggal_selesai: eventTime,
    tanggal_buka_daftar: localDate(now),
    tanggal_tutup_daftar: localDate(now),
    lokasi: 'Aula Kampus',
    kuota: 1
  }, panitiaCookie);
  assert.equal(proposalResponse.status, 201);
  const proposal = await proposalResponse.json();
  const eventId = proposal.kegiatan.id_kegiatan;

  const proposals = await fetch(`${baseUrl}/api/pengajuan`, {
    headers: { Cookie: ketuaCookie }
  });
  assert.equal((await proposals.json()).length, 1);
  assert.equal((await patchJson(
    `${baseUrl}/api/pengajuan/${eventId}/keputusan`,
    { keputusan: 'Setuju' },
    ketuaCookie
  )).status, 200);

  const createParticipant = await postJson(`${baseUrl}/api/auth/register`, {
    nim: '123456789012',
    nama: 'Peserta Uji',
    email: 'uji@example.test',
    kata_sandi: 'KataSandi123'
  });
  assert.equal(createParticipant.status, 201);
  const participantCookie = await login(baseUrl, '123456789012', 'KataSandi123');
  const registrationResponse = await postJson(
    `${baseUrl}/api/kegiatan/${eventId}/pendaftaran`,
    {},
    participantCookie
  );
  assert.equal(registrationResponse.status, 201);
  const registration = (await registrationResponse.json()).pendaftaran;

  const attendanceResponse = await postJson(`${baseUrl}/api/presensi`, {
    id_kegiatan: eventId,
    kode_registrasi: registration.kode_registrasi,
    waktu: new Date(eventTime).toISOString()
  }, participantCookie);
  assert.equal(attendanceResponse.status, 201);
  const attendance = (await attendanceResponse.json()).kehadiran;
  assert.equal(attendance.status_verifikasi, 'Menunggu');

  const attendanceListResponse = await fetch(`${baseUrl}/api/kegiatan/${eventId}/kehadiran`, {
    headers: { Cookie: panitiaCookie }
  });
  const attendanceList = await attendanceListResponse.json();
  assert.equal(attendanceList.length, 1);
  assert.equal((await patchJson(
    `${baseUrl}/api/kehadiran/${attendance.id_kehadiran}/verifikasi`,
    { keputusan: 'Valid' },
    panitiaCookie
  )).status, 200);
  const recapResponse = await fetch(`${baseUrl}/api/kegiatan/${eventId}/rekap`, {
    headers: { Cookie: panitiaCookie }
  });
  assert.equal((await recapResponse.json()).persentase_kehadiran, 100);

  await requestRoleAccount(baseUrl, ketuaCookie, 'pembina-uji', 'Pembina');
  const pembinaCookie = await login(baseUrl, 'pembina-uji', 'KataSandi123');
  const reportsResponse = await fetch(`${baseUrl}/api/laporan`, {
    headers: { Cookie: pembinaCookie }
  });
  assert.equal((await reportsResponse.json()).length, 1);
  assert.equal((await patchJson(
    `${baseUrl}/api/laporan/${eventId}/keputusan`,
    { keputusan: 'Sah' },
    pembinaCookie
  )).status, 200);

  const certificatesResponse = await fetch(`${baseUrl}/api/sertifikat`, {
    headers: { Cookie: participantCookie }
  });
  const certificates = await certificatesResponse.json();
  assert.equal(certificates.length, 1);
  assert.equal(certificates[0].no_sertifikat, `SERT-${eventId}-123456789012`);

  await postJson(`${baseUrl}/api/auth/register`, {
    nim: '123456789013',
    nama: 'Peserta Lain',
    email: 'lain@example.test',
    kata_sandi: 'KataSandi123'
  });
  const otherParticipantCookie = await login(baseUrl, '123456789013', 'KataSandi123');
  const otherCertificates = await fetch(`${baseUrl}/api/sertifikat`, {
    headers: { Cookie: otherParticipantCookie }
  });
  assert.deepEqual(await otherCertificates.json(), []);
});
