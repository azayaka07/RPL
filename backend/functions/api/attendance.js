import { Hono } from 'hono';
import { ActivityDao, AttendanceDao, RegistrationDao } from './data.js';
import { AttendanceService } from './services.js';
import { requireRole } from './middleware.js';
const app = new Hono();
// Attendance routes
// ============================================================
app.post('/api/presensi', async (c) => {
    const session = requireRole('Peserta')(c);
    const { kode_registrasi, waktu } = await c.req.json();
    const svc = new AttendanceService(new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    const result = await svc.checkIn(kode_registrasi, session.username, waktu);
    return c.json({ ok: true, data: result }, 201);
});
app.post('/api/presensi/:id/verifikasi', async (c) => {
    const session = requireRole('Panitia')(c);
    const { status_verifikasi } = await c.req.json();
    const svc = new AttendanceService(new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    const result = await svc.verify(c.req.param('id'), status_verifikasi, session.id_pengguna);
    return c.json({ ok: true, data: result });
});
app.get('/api/presensi/rekap', async (c) => {
    const session = requireRole('Panitia')(c);
    const idKegiatan = c.req.query('id_kegiatan');
    if (!idKegiatan)
        return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
    const svc = new AttendanceService(new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
    const data = await svc.rekap(idKegiatan);
    return c.json({ ok: true, data });
});
// ============================================================
export default app;
