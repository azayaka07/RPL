const bcrypt = require('bcryptjs');
const { getDatabase, getNextId } = require('./srcdb');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_LOGIN_ERROR = 'Username atau kata sandi tidak valid.';

// Proses 4.0 helper: memvalidasi aliran data akun Peserta -> 4.0.
function validateParticipantAccount(data) {
  const errors = [];
  const nim = typeof data.nim === 'string' ? data.nim.trim() : '';
  const nama = typeof data.nama === 'string' ? data.nama.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const kataSandi = typeof data.kata_sandi === 'string' ? data.kata_sandi : '';

  if (!/^\d{12}$/.test(nim)) {
    errors.push('NIM harus terdiri dari 12 digit angka.');
  }
  if (nama.length < 3 || nama.length > 100) {
    errors.push('Nama harus terdiri dari 3 sampai 100 karakter.');
  }
  if (email.length > 100 || !EMAIL_PATTERN.test(email)) {
    errors.push('Format email tidak valid atau melebihi 100 karakter.');
  }
  if (kataSandi.length < 8) {
    errors.push('Kata sandi harus minimal 8 karakter.');
  }

  return { errors, nim, nama, email, kataSandi };
}

// Proses 4.0: aliran Peserta -> 4.0 data akun; 4.0 -> D4 data pengguna.
function buatAkunPeserta(data) {
  const input = validateParticipantAccount(data);
  if (input.errors.length) {
    return { success: false, errors: input.errors };
  }

  const db = getDatabase();
  const createAccount = db.transaction(() => {
    const existing = db.prepare(
      'SELECT 1 FROM D4 WHERE username = ?'
    ).get(input.nim);
    if (existing) {
      return { success: false, errors: ['NIM sudah terdaftar sebagai akun.'] };
    }

    db.prepare(`
      INSERT INTO D4 (
        id_pengguna, username, nama_pengguna, email, password_hash,
        peran, status_akun, gagal_login
      ) VALUES (?, ?, ?, ?, ?, 'Peserta', 'Aktif', 0)
    `).run(
      getNextId('D4', 'PGN-', 4),
      input.nim,
      input.nama,
      input.email,
      bcrypt.hashSync(input.kataSandi, 10)
    );

    return { success: true };
  });

  return createAccount();
}

// Proses 4.0: aliran semua entitas -> 4.0 kredensial; 4.0 -> D4 status login.
function loginPengguna(username, kataSandi) {
  const normalizedUsername = typeof username === 'string' ? username.trim() : '';
  const password = typeof kataSandi === 'string' ? kataSandi : '';
  const db = getDatabase();

  const authenticate = db.transaction(() => {
    const user = db.prepare(`
      SELECT id_pengguna, username, nama_pengguna, email, password_hash,
             peran, status_akun, gagal_login
      FROM D4
      WHERE username = ?
    `).get(normalizedUsername);

    if (!user || user.status_akun !== 'Aktif' || !bcrypt.compareSync(password, user.password_hash)) {
      if (user && user.status_akun === 'Aktif') {
        const failures = Math.min(user.gagal_login + 1, 5);
        db.prepare(`
          UPDATE D4
          SET gagal_login = ?, status_akun = ?
          WHERE id_pengguna = ?
        `).run(
          failures,
          failures === 5 ? 'Terkunci' : 'Aktif',
          user.id_pengguna
        );
      }

      return { success: false, message: GENERIC_LOGIN_ERROR };
    }

    db.prepare('UPDATE D4 SET gagal_login = 0 WHERE id_pengguna = ?')
      .run(user.id_pengguna);

    return {
      success: true,
      user: {
        id_pengguna: user.id_pengguna,
        username: user.username,
        nama_pengguna: user.nama_pengguna,
        email: user.email,
        peran: user.peran
      }
    };
  });

  return authenticate();
}

// Proses 4.0: aliran 4.0 -> semua entitas status login berhasil + peran.
function setSessionPengguna(session, user) {
  session.id_pengguna = user.id_pengguna;
  session.username = user.username;
  session.nama_pengguna = user.nama_pengguna;
  session.email = user.email;
  session.peran = user.peran;
}

// Proses 4.0: memeriksa peran hanya dari session, tanpa membaca D1-D4.
function cekPeran(peranDiizinkan) {
  const allowedRoles = Array.isArray(peranDiizinkan) ? peranDiizinkan : [peranDiizinkan];

  return function middlewarePeran(req, res, next) {
    if (!req.session || !req.session.id_pengguna) {
      return res.redirect('/login');
    }
    if (!allowedRoles.includes(req.session.peran)) {
      return res.status(403).json({ pesan: 'Anda tidak memiliki akses ke fitur ini.' });
    }
    return next();
  };
}

// Proses 4.0: aliran status login berhasil + peran -> halaman beranda.
function pathBeranda(peran) {
  const pathPeran = {
    Peserta: '/peserta',
    Panitia: '/panitia',
    Ketua: '/ketua',
    Pembina: '/pembina'
  };

  return pathPeran[peran] || '/login';
}

module.exports = {
  buatAkunPeserta,
  cekPeran,
  loginPengguna,
  pathBeranda,
  setSessionPengguna
};
