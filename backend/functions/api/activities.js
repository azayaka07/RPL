import { Hono } from 'hono';
import { ActivityDao, RegistrationDao } from './data.js';
import { ActivityService } from './services.js';
import { requireRole } from './middleware.js';
const app = new Hono();
// Activity routes
// ============================================================
app.get('/api/kegiatan', async (c) => {
    const status = c.req.query('status');
    const svc = new ActivityService(new ActivityDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const data = await svc.list(status);
    return c.json({ ok: true, data });
});
app.post('/api/kegiatan', async (c) => {
    const session = requireRole('Panitia')(c);
    const body = await c.req.json();
    const svc = new ActivityService(new ActivityDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.create(body, session.id_pengguna);
    return c.json({ ok: true, data: result }, 201);
});
app.get('/api/kegiatan/:id', async (c) => {
    const svc = new ActivityService(new ActivityDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const data = await svc.findById(c.req.param('id'));
    if (!data)
        return c.json({ ok: false, error: 'Kegiatan tidak ditemukan' }, 404);
    return c.json({ ok: true, data });
});
app.post('/api/kegiatan/:id/putuskan', async (c) => {
    const session = requireRole('Ketua Organisasi')(c);
    const { keputusan, alasan_penolakan } = await c.req.json();
    const svc = new ActivityService(new ActivityDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.decide(c.req.param('id'), keputusan, alasan_penolakan, session.id_pengguna);
    return c.json({ ok: true, data: result });
});
app.post('/api/kegiatan/:id/revisi', async (c) => {
    const session = requireRole('Panitia')(c);
    const body = await c.req.json();
    const svc = new ActivityService(new ActivityDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.revise(c.req.param('id'), body, session.id_pengguna);
    return c.json({ ok: true, data: result });
});
// ============================================================
export default app;
