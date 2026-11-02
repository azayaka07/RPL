require('dotenv').config();

const path = require('node:path');
const express = require('express');
const session = require('express-session');
const {
  initializeDatabase,
  seedDefaultUsers
} = require('./srcdb');
const { tandaiKegiatanSelesai } = require('./srcproses1_pendaftaran');
const createRouter = require('./srcroutes');

function createApp() {
  if (!process.env.SESSION_SECRET ||
      process.env.SESSION_SECRET.length < 32 ||
      process.env.SESSION_SECRET.includes('replace-this')) {
    throw new Error('SESSION_SECRET wajib diisi dengan minimal 32 karakter di file .env.');
  }

  initializeDatabase();
  seedDefaultUsers();
  tandaiKegiatanSelesai();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(session({
    name: 'spkom.sid',
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.SESSION_SECURE === 'true',
      maxAge: 8 * 60 * 60 * 1000
    }
  }));
  app.use((req, res, next) => {
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(req.path).toLowerCase();
    } catch {
      return res.status(400).json({ pesan: 'Alamat halaman tidak valid.' });
    }
    if (path.extname(decodedPath) === '.html' &&
        !['/login.html', '/buat-akun.html'].includes(decodedPath)) {
      return res.redirect('/login');
    }
    return next();
  });
  app.use(express.static(path.join(__dirname, 'public')));
  app.use(createRouter());
  app.use((error, req, res, next) => {
    console.error(`Permintaan gagal: ${error.message}`);
    if (res.headersSent) {
      return next(error);
    }
    return res.status(500).json({ pesan: 'Terjadi kesalahan pada server.' });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const completionTimer = setInterval(() => {
    try {
      tandaiKegiatanSelesai();
    } catch (error) {
      console.error(`Pembaruan status kegiatan gagal: ${error.message}`);
    }
  }, 60 * 1000);
  completionTimer.unref();
  app.listen(port, () => {
    console.log(`SPKOM berjalan di http://localhost:${port}`);
  });
}

module.exports = { createApp };
