import { Hono } from 'hono';
import { ActivityDao, RegistrationDao } from './data.js';
import { RegistrationService } from './services.js';
import { requireAuth, requireRole } from './middleware.js';
const app = new Hono();
// Registration routes
// ============================================================
app.post('/api/pendaftaran', async (c) => {
    const session = requireRole('Peserta')(c);
    const { id_kegiatan, nama_peserta, email } = await c.req.json();
    const svc = new RegistrationService(new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    const result = await svc.register(id_kegiatan, session.username, nama_peserta, email, session.id_pengguna);
    return c.json({ ok: true, data: result }, 201);
});
app.post('/api/pendaftaran/:kode/batal', async (c) => {
    const session = requireRole('Peserta')(c);
    const svc = new RegistrationService(new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    const result = await svc.cancel(c.req.param('kode'), session.username);
    return c.json({ ok: true, data: result });
});
app.get('/api/pendaftaran', async (c) => {
    const session = requireAuth(c);
    const idKegiatan = c.req.query('id_kegiatan');
    const status = c.req.query('status');
    const svc = new RegistrationService(new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    if (!idKegiatan)
        return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
    const data = await svc.listByActivity(idKegiatan, status);
    return c.json({ ok: true, data });
});
// ============================================================
export default app;
