import { Hono } from 'hono';
import { AttendanceDao, CertificateDao, RegistrationDao } from './data.js';
import { CertificateService } from './services.js';
import { requireRole } from './middleware.js';
const app = new Hono();
// Certificate / Laporan routes
// ============================================================
app.post('/api/laporan', async (c) => {
    const session = requireRole('Panitia')(c);
    const { id_kegiatan } = await c.req.json();
    const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.susun(id_kegiatan, session.id_pengguna);
    return c.json({ ok: true, data: result }, 201);
});
app.get('/api/laporan', async (c) => {
    requireRole('Pembina')(c);
    const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    return c.json({ ok: true, data: await svc.listLaporan() });
});
app.post('/api/laporan/:id_laporan/sahkan', async (c) => {
    const session = requireRole('Pembina')(c);
    const { keputusan } = await c.req.json();
    const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.sahkanLaporan(c.req.param('id_laporan'), keputusan);
    return c.json({ ok: true, data: result });
});
app.post('/api/sertifikat/:no_sertifikat/sahkan', async (c) => {
    const session = requireRole('Pembina')(c);
    const { sah } = await c.req.json();
    const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const result = await svc.approve(c.req.param('no_sertifikat'), sah === true, session.id_pengguna);
    return c.json({ ok: true, data: result });
});
app.get('/api/sertifikat', async (c) => {
    const session = requireRole('Peserta')(c);
    const idKegiatan = c.req.query('id_kegiatan');
    if (!idKegiatan)
        return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
    const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
    const data = await svc.listByActivity(idKegiatan);
    const milikSaya = data.filter((s) => s.nim === session.username);
    return c.json({ ok: true, data: milikSaya });
});
// ============================================================
export default app;
