import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { UserDao, SessionDao } from './data.js';
import { AuthService } from './services.js';
const app = new Hono();
// Auth routes
// ============================================================
app.post('/api/auth/register', async (c) => {
    const { username, password, peran, nama_pengguna, email } = await c.req.json();
    const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
    const result = await svc.register(username, password, peran, nama_pengguna, email);
    return c.json({ ok: true, data: result }, 201);
});
app.post('/api/auth/login', async (c) => {
    const { username, password } = await c.req.json();
    const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
    const result = await svc.login(username, password);
    c.header('Set-Cookie', `spkom_sesi=${result.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`, { append: true });
    return c.json({ ok: true, data: { id_pengguna: result.id_pengguna, username: result.username, peran: result.peran } });
});
app.post('/api/auth/logout', async (c) => {
    const token = getCookie(c, 'spkom_sesi');
    if (token) {
        new SessionDao(c.env.DB).deleteByToken(token);
    }
    c.header('Set-Cookie', 'spkom_sesi=; Path=/; HttpOnly; Max-Age=0', { append: true });
    return c.json({ ok: true });
});
app.get('/api/auth/me', async (c) => {
    const token = getCookie(c, 'spkom_sesi');
    if (!token)
        return c.json({ ok: false, error: 'Tidak terautentikasi' }, 401);
    const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
    const session = await svc.me(token);
    if (!session)
        return c.json({ ok: false, error: 'Sesi tidak valid' }, 401);
    return c.json({ ok: true, data: { id_pengguna: session.id_pengguna, username: session.username, nama_pengguna: session.nama_pengguna, email: session.email, peran: session.peran, status_akun: session.status_akun } });
});
// ============================================================
export default app;
