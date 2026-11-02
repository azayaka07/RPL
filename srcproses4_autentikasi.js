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

function ajukanAkunPeran(data) {
  const username = typeof data.username === 'string' ? data.username.trim() : '';
  const nama = typeof data.nama === 'string' ? data.nama.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const kataSandi = typeof data.kata_sandi === 'string' ? data.kata_sandi : '';
  const peran = typeof data.peran === 'string' ? data.peran : '';
  const errors = [];

  if (username.length < 3 || username.length > 30) {
    errors.push('Username harus terdiri dari 3 sampai 30 karakter.');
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
  if (!['Panitia', 'Ketua', 'Pembina'].includes(peran)) {
    errors.push('Peran yang dipilih tidak valid.');
  }
  if (errors.length) {
    return { success: false, errors };
  }

  const db = getDatabase();
  const existingAccount = db.prepare(
    'SELECT 1 FROM D4 WHERE username = ?'
  ).get(username);
  if (existingAccount) {
    return { success: false, errors: ['Username sudah terdaftar sebagai akun.'] };
  }

  try {
    db.prepare(`
      INSERT INTO D6 (
        username, nama_pengguna, email, password_hash, peran, tanggal_pengajuan
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      username,
      nama,
      email,
      bcrypt.hashSync(kataSandi, 10),
      peran,
      new Date().toISOString()
    );
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return { success: false, errors: ['Username sudah memiliki permohonan.'] };
    }
    throw error;
  }

  return { success: true };
}

function daftarPermohonanAkun() {
  return getDatabase().prepare(`
    SELECT id_permohonan, username, nama_pengguna, email, peran, tanggal_pengajuan
    FROM D6
    ORDER BY id_permohonan
  `).all();
}

function putuskanPermohonanAkun(idPermohonan, keputusan) {
  if (!['Setuju', 'Tolak'].includes(keputusan)) {
    return { success: false, statusCode: 400, message: 'Keputusan tidak valid.' };
  }

  const db = getDatabase();
  const decide = db.transaction(() => {
    const application = db.prepare(`
      SELECT id_permohonan, username, nama_pengguna, email, password_hash, peran
      FROM D6
      WHERE id_permohonan = ?
    `).get(idPermohonan);
    if (!application) {
      return {
        success: false,
        statusCode: 404,
        message: 'Permohonan akun tidak ditemukan.'
      };
    }

    if (keputusan === 'Setuju') {
      const existingAccount = db.prepare(
        'SELECT 1 FROM D4 WHERE username = ?'
      ).get(application.username);
      if (existingAccount) {
        return {
          success: false,
          statusCode: 409,
          message: 'Username sudah digunakan oleh akun lain.'
        };
      }

      db.prepare(`
        INSERT INTO D4 (
          id_pengguna, username, nama_pengguna, email, password_hash,
          peran, status_akun, gagal_login
        ) VALUES (?, ?, ?, ?, ?, ?, 'Aktif', 0)
      `).run(
        getNextId('D4', 'PGN-', 4),
        application.username,
        application.nama_pengguna,
        application.email,
        application.password_hash,
        application.peran
      );
    }

    db.prepare('DELETE FROM D6 WHERE id_permohonan = ?')
      .run(application.id_permohonan);
    return { success: true, peran: application.peran };
  });

  return decide();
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
  ajukanAkunPeran,
  buatAkunPeserta,
  cekPeran,
  daftarPermohonanAkun,
  loginPengguna,
  pathBeranda,
  putuskanPermohonanAkun,
  setSessionPengguna
};
