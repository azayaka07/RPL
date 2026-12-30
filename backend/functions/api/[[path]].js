import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { SessionDao } from './data.js';
import authRoutes from './auth.js';
import activityRoutes from './activities.js';
import registrationRoutes from './registrations.js';
import attendanceRoutes from './attendance.js';
import certificateRoutes from './certificates.js';
import adminRoutes from './admin.js';
import notificationRoutes from './notifications.js';
const app = new Hono();
app.use('*', async (c, next) => {
    const token = getCookie(c, 'spkom_sesi');
    c.set('token', token ?? null);
    if (token) {
        const session = await new SessionDao(c.env.DB).findByToken(token);
        c.set('session', session ?? null);
    }
    else {
        c.set('session', null);
    }
    await next();
});
app.route('/', authRoutes);
app.route('/', activityRoutes);
app.route('/', registrationRoutes);
app.route('/', attendanceRoutes);
app.route('/', certificateRoutes);
app.route('/', adminRoutes);
app.route('/', notificationRoutes);
app.onError((err, c) => {
    console.error(err);
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan';
    return c.json({ ok: false, error: message }, 400);
});
export const onRequest = ({ request, env }) => app.fetch(request, env);
