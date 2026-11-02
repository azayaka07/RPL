const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DB_PATH = ':memory:';
process.env.SESSION_SECRET = 'test-session-secret-with-more-than-thirty-two-characters';
process.env.SESSION_SECURE = 'false';
process.env.SEED_PANITIA_USERNAME = 'panitia';
process.env.SEED_PANITIA_NAME = 'Panitia Demo';
process.env.SEED_PANITIA_EMAIL = 'panitia@example.test';
process.env.SEED_PANITIA_PASSWORD = 'PanitiaDemo2026!';
process.env.SEED_KETUA_USERNAME = 'ketua';
process.env.SEED_KETUA_NAME = 'Ketua Demo';
process.env.SEED_KETUA_EMAIL = 'ketua@example.test';
process.env.SEED_KETUA_PASSWORD = 'KetuaDemo2026!';
process.env.SEED_PEMBINA_USERNAME = 'pembina';
process.env.SEED_PEMBINA_NAME = 'Pembina Demo';
process.env.SEED_PEMBINA_EMAIL = 'pembina@example.test';
process.env.SEED_PEMBINA_PASSWORD = 'PembinaDemo2026!';

const { closeDatabase } = require('../srcdb');
const { createApp } = require('../server');

async function postJson(url, body, cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) {
    headers.Cookie = cookie;
  }
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'manual'
  });
}

test('Route auth, cookie session, proteksi halaman dan role', async (t) => {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    closeDatabase();
  });

  const root = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  assert.equal(root.status, 302);
  assert.equal(root.headers.get('location'), '/login');
  const directHtml = await fetch(`${baseUrl}/dashboard.html`, { redirect: 'manual' });
  assert.equal(directHtml.status, 302);
  assert.equal(directHtml.headers.get('location'), '/login');
  const caseVariantHtml = await fetch(`${baseUrl}/DASHBOARD.HTML`, { redirect: 'manual' });
  assert.equal(caseVariantHtml.status, 302);
  const encodedHtml = await fetch(`${baseUrl}/%64ashboard.html`, { redirect: 'manual' });
  assert.equal(encodedHtml.status, 302);
  assert.equal((await fetch(`${baseUrl}/login`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/style.css`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/auth.js`)).status, 200);

  const account = await postJson(`${baseUrl}/api/auth/register`, {
    nim: '123456789012',
    nama: 'Nama Peserta',
    email: 'peserta@example.test',
    kata_sandi: 'KataSandi123'
  });
  assert.equal(account.status, 201);

  const badLogin = await postJson(`${baseUrl}/api/auth/login`, {
    username: '123456789012',
    kata_sandi: 'SandiSalah'
  });
  const badLoginBody = await badLogin.json();
  assert.equal(badLogin.status, 401);
  assert.equal(badLoginBody.pesan, 'Username atau kata sandi tidak valid.');

  const login = await postJson(`${baseUrl}/api/auth/login`, {
    username: '123456789012',
    kata_sandi: 'KataSandi123'
  });
  const loginBody = await login.json();
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal(login.status, 200);
  assert.equal(loginBody.peran, 'Peserta');
  assert.match(login.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(login.headers.get('set-cookie'), /SameSite=Lax/i);
  assert.equal((await fetch(`${baseUrl}/peserta`, { headers: { Cookie: cookie } })).status, 200);
  const forbidden = await fetch(`${baseUrl}/panitia`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(forbidden.status, 403);
  assert.equal((await fetch(`${baseUrl}/api/kegiatan`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  })).status, 200);

  const logout = await postJson(`${baseUrl}/api/auth/logout`, {}, cookie);
  assert.equal(logout.status, 200);
  const afterLogout = await fetch(`${baseUrl}/peserta`, {
    headers: { Cookie: cookie },
    redirect: 'manual'
  });
  assert.equal(afterLogout.status, 302);
  assert.equal(afterLogout.headers.get('location'), '/login');
});
