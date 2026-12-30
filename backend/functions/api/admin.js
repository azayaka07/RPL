import { Hono } from 'hono';
import { UserDao } from './data.js';
import { AdminService } from './services.js';
import { requireRole } from './middleware.js';
const app = new Hono();
// Admin routes
// ============================================================
app.post('/api/admin/pengguna', async (c) => {
    const session = requireRole('Admin')(c);
    const { username, password, peran, nama_pengguna = '', email = '' } = await c.req.json();
    const svc = new AdminService(new UserDao(c.env.DB), c.env.DB);
    const result = await svc.createStaff(username, password, peran, session.id_pengguna, nama_pengguna, email);
    return c.json({ ok: true, data: result }, 201);
});
app.post('/api/admin/pengguna/:id/nonaktifkan', async (c) => {
    const session = requireRole('Admin')(c);
    const svc = new AdminService(new UserDao(c.env.DB), c.env.DB);
    const result = await svc.deactivate(c.req.param('id'), session.id_pengguna);
    return c.json({ ok: true, data: result });
});
app.post('/api/admin/pengguna/:id/buka-kunci', async (c) => {
    const session = requireRole('Admin')(c);
    const svc = new AdminService(new UserDao(c.env.DB), c.env.DB);
    const result = await svc.unlock(c.req.param('id'), session.id_pengguna);
    return c.json({ ok: true, data: result });
});
app.get('/api/admin/pengguna', async (c) => {
    const session = requireRole('Admin')(c);
    const svc = new AdminService(new UserDao(c.env.DB), c.env.DB);
    const data = await svc.listAll();
    return c.json({ ok: true, data });
});
// ============================================================
export default app;
