import { Hono } from 'hono';
import { NotificationDao } from './data.js';
import { requireAuth } from './middleware.js';
const app = new Hono();
// Notifikasi routes
// ============================================================
app.get('/api/notifikasi', async (c) => {
    const session = requireAuth(c);
    const dao = new NotificationDao(c.env.DB);
    const data = await dao.listForRole(session.peran, session.username);
    return c.json({ ok: true, data });
});
// ============================================================
export default app;
