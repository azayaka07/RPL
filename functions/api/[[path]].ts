import { Hono, type Context } from 'hono';
import { cookie } from 'hono/cookie';

type Env = {
  DB: D1Database;
  SESSION_SECRET: string;
  APP_URL: string;
};

// ============================================================
// Utilitas & password (PBKDF2 via Web Crypto)
// ============================================================

const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN = 64;

function randomHex(bytes: number): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
  );
  const derived = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'PBKDF2', length: PBKDF2_KEYLEN * 8 },
    false,
    ['deriveKey']
  );
  const raw = await crypto.subtle.exportKey('raw', derived);
  const hash = Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = parseInt(parts[1], 10);
  const salt = parts[2];
  const hash = parts[3];
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
  );
  const derived = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'PBKDF2', length: PBKDF2_KEYLEN * 8 },
    false,
    ['deriveKey']
  );
  const raw = await crypto.subtle.exportKey('raw', derived);
  const computed = Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
  return computed === hash;
}

function generateToken(): string {
  return randomHex(32);
}

function nowIso(): string {
  return new Date().toISOString();
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

// ============================================================
// Data access layer (D1, prepared statements)
// ============================================================

class UserDao {
  constructor(private db: D1Database) {}

  findByUsername(username: string) {
    return this.db.prepare(
      'SELECT id_pengguna, username, password_hash, peran, status_akun, gagal_login FROM pengguna WHERE username = ?'
    ).bind(username).first() as Promise<any>;
  }

  findById(id: string) {
    return this.db.prepare(
      'SELECT id_pengguna, username, peran, status_akun FROM pengguna WHERE id_pengguna = ?'
    ).bind(id).first() as Promise<any>;
  }

  create(id: string, username: string, hash: string, peran: string) {
    return this.db.prepare(
      'INSERT INTO pengguna (id_pengguna, username, password_hash, peran, status_akun, gagal_login) VALUES (?, ?, ?, ?, "Aktif", 0)'
    ).bind(id, username, hash, peran).run();
  }

  updateFailure(id: string, count: number, lock: boolean) {
    const status = lock ? 'Terkunci' : 'Aktif';
    return this.db.prepare(
      'UPDATE pengguna SET gagal_login = ?, status_akun = ? WHERE id_pengguna = ?'
    ).bind(count, status, id).run();
  }

  resetFailure(id: string) {
    return this.db.prepare(
      'UPDATE pengguna SET gagal_login = 0, status_akun = "Aktif" WHERE id_pengguna = ?'
    ).bind(id).run();
  }

  setRole(id: string, peran: string) {
    return this.db.prepare(
      'UPDATE pengguna SET peran = ? WHERE id_pengguna = ?'
    ).bind(peran, id).run();
  }

  setStatus(id: string, status: string) {
    return this.db.prepare(
      'UPDATE pengguna SET status_akun = ? WHERE id_pengguna = ?'
    ).bind(status, id).run();
  }

  listAll() {
    return this.db.prepare(
      'SELECT id_pengguna, username, peran, status_akun, gagal_login FROM pengguna ORDER BY peran, username'
    ).all() as Promise<any>;
  }
}

class ActivityDao {
  constructor(private db: D1Database) {}

  list(status?: string) {
    if (status) {
      return this.db.prepare(
        'SELECT * FROM kegiatan WHERE status_kegiatan = ? ORDER BY tanggal_mulai DESC'
      ).bind(status).all() as Promise<any>;
    }
    return this.db.prepare(
      'SELECT * FROM kegiatan ORDER BY tanggal_mulai DESC'
    ).all() as Promise<any>;
  }

  findById(id: string) {
    return this.db.prepare(
      'SELECT * FROM kegiatan WHERE id_kegiatan = ?'
    ).bind(id).first() as Promise<any>;
  }

  create(data: any) {
    return this.db.prepare(
      `INSERT INTO kegiatan (id_kegiatan, nama_kegiatan, tanggal_mulai, tanggal_selesai, lokasi, kuota, sisa_kuota, status_kegiatan, alasan_penolakan, tanggal_buka_daftar, tanggal_tutup_daftar)
       VALUES (?, ?, ?, ?, ?, ?, ?, "Diajukan", NULL, ?, ?)`
    ).bind(
      data.id_kegiatan, data.nama_kegiatan, data.tanggal_mulai, data.tanggal_selesai,
      data.lokasi, data.kuota, data.kuota, data.tanggal_buka_daftar, data.tanggal_tutup_daftar
    ).run();
  }

  updateStatus(id: string, status: string, alasan?: string | null) {
    return this.db.prepare(
      'UPDATE kegiatan SET status_kegiatan = ?, alasan_penolakan = ? WHERE id_kegiatan = ?'
    ).bind(status, alasan ?? null, id).run();
  }

  decrementKuota(id: string) {
    return this.db.prepare(
      'UPDATE kegiatan SET sisa_kuota = sisa_kuota - 1 WHERE id_kegiatan = ? AND sisa_kuota > 0'
    ).bind(id).run();
  }

  incrementKuota(id: string) {
    return this.db.prepare(
      'UPDATE kegiatan SET sisa_kuota = sisa_kuota + 1 WHERE id_kegiatan = ?'
    ).bind(id).run();
  }
}

class RegistrationDao {
  constructor(private db: D1Database) {}

  findByKode(kode: string) {
    return this.db.prepare(
      'SELECT * FROM pendaftaran WHERE kode_registrasi = ?'
    ).bind(kode).first() as Promise<any>;
  }

  findByActivityAndNim(idKegiatan: string, nim: string) {
    return this.db.prepare(
      'SELECT * FROM pendaftaran WHERE id_kegiatan = ? AND nim = ?'
    ).bind(idKegiatan, nim).first() as Promise<any>;
  }

  create(data: any) {
    return this.db.prepare(
      `INSERT INTO pendaftaran (kode_registrasi, id_kegiatan, nim, nama_peserta, email, status_pendaftaran)
       VALUES (?, ?, ?, ?, ?, "Aktif")`
    ).bind(
      data.kode_registrasi, data.id_kegiatan, data.nim, data.nama_peserta, data.email
    ).run();
  }

  setStatus(kode: string, status: string) {
    return this.db.prepare(
      'UPDATE pendaftaran SET status_pendaftaran = ? WHERE kode_registrasi = ?'
    ).bind(status, kode).run();
  }

  listByActivity(idKegiatan: string, status?: string) {
    if (status) {
      return this.db.prepare(
        'SELECT * FROM pendaftaran WHERE id_kegiatan = ? AND status_pendaftaran = ? ORDER BY tanggal_daftar'
      ).bind(idKegiatan, status).all() as Promise<any>;
    }
    return this.db.prepare(
      'SELECT * FROM pendaftaran WHERE id_kegiatan = ? ORDER BY tanggal_daftar'
    ).bind(idKegiatan).all() as Promise<any>;
  }

  countActive(idKegiatan: string) {
    return this.db.prepare(
      'SELECT COUNT(*) as cnt FROM pendaftaran WHERE id_kegiatan = ? AND status_pendaftaran = "Aktif"'
    ).bind(idKegiatan).first() as Promise<any>;
  }
}

class AttendanceDao {
  constructor(private db: D1Database) {}

  findByKodeAndActivity(kode: string, idKegiatan: string) {
    return this.db.prepare(
      'SELECT k.*, p.status_pendaftaran FROM kehadiran k JOIN pendaftaran p ON k.id_kegiatan = p.id_kegiatan AND k.nim = p.nim WHERE k.id_kegiatan = ? AND p.kode_registrasi = ?'
    ).bind(idKegiatan, kode).first() as Promise<any>;
  }

  findByActivity(idKegiatan: string) {
    return this.db.prepare(
      `SELECT k.id_kehadiran, k.id_kegiatan, k.nim, k.waktu_presensi, k.status_verifikasi,
              p.nama_peserta
       FROM kehadiran k
       JOIN pendaftaran p ON k.id_kegiatan = p.id_kegiatan AND k.nim = p.nim
       WHERE k.id_kegiatan = ?
       ORDER BY k.waktu_presensi`
    ).bind(idKegiatan).all() as Promise<any>;
  }

  create(data: any) {
    return this.db.prepare(
      `INSERT INTO kehadiran (id_kehadiran, id_kegiatan, nim, waktu_presensi, status_verifikasi)
       VALUES (?, ?, ?, ?, "Menunggu")`
    ).bind(data.id_kehadiran, data.id_kegiatan, data.nim, data.waktu_presensi).run();
  }

  verify(id: string, status: string) {
    return this.db.prepare(
      'UPDATE kehadiran SET status_verifikasi = ? WHERE id_kehadiran = ?'
    ).bind(status, id).run();
  }

  countVerified(idKegiatan: string) {
    return this.db.prepare(
      'SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND status_verifikasi = "Terverifikasi"'
    ).bind(idKegiatan).first() as Promise<any>;
  }
}

class CertificateDao {
  constructor(private db: D1Database) {}

  findByActivityAndNim(idKegiatan: string, nim: string) {
    return this.db.prepare(
      'SELECT * FROM sertifikat WHERE id_kegiatan = ? AND nim = ?'
    ).bind(idKegiatan, nim).first() as Promise<any>;
  }

  create(data: any) {
    return this.db.prepare(
      `INSERT INTO sertifikat (no_sertifikat, id_kegiatan, nim, status_pengesahan)
       VALUES (?, ?, ?, "Belum")`
    ).bind(data.no_sertifikat, data.id_kegiatan, data.nim).run();
  }

  setVerified(noSertifikat: string, sah: boolean) {
    return this.db.prepare(
      'UPDATE sertifikat SET status_pengesahan = ? WHERE no_sertifikat = ?'
    ).bind(sah ? 'Sah' : 'Belum', noSertifikat).run();
  }

  listByActivity(idKegiatan: string) {
    return this.db.prepare(
      `SELECT s.no_sertifikat, s.id_kegiatan, s.nim, s.status_pengesahan, s.created_at,
              k.nama_kegiatan, p.nama_peserta
       FROM sertifikat s
       JOIN kegiatan k ON s.id_kegiatan = k.id_kegiatan
       JOIN pendaftaran p ON s.id_kegiatan = p.id_kegiatan AND s.nim = p.nim
       WHERE s.id_kegiatan = ?`
    ).bind(idKegiatan).all() as Promise<any>;
  }
}

class SessionDao {
  constructor(private db: D1Database) {}

  findByToken(token: string) {
    return this.db.prepare(
      'SELECT s.*, p.username, p.peran, p.status_akun FROM sesi s JOIN pengguna p ON s.id_pengguna = p.id_pengguna WHERE s.token = ? AND s.expired_at > ?'
    ).bind(token, nowIso()).first() as Promise<any>;
  }

  create(id: string, idPengguna: string, token: string, expiredAt: string) {
    return this.db.prepare(
      'INSERT INTO sesi (id_sesi, id_pengguna, token, expired_at) VALUES (?, ?, ?, ?)'
    ).bind(id, idPengguna, token, expiredAt).run();
  }

  deleteByToken(token: string) {
    return this.db.prepare(
      'DELETE FROM sesi WHERE token = ?'
    ).bind(token).run();
  }

  cleanup() {
    return this.db.prepare(
      'DELETE FROM sesi WHERE expired_at <= ?'
    ).bind(nowIso()).run();
  }
}

class NotificationDao {
  constructor(private db: D1Database) {}

  create(judul: string, isi: string, targetType: string, targetValue?: string) {
    return this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, ?, ?)'
    ).bind(judul, isi, targetType, targetValue ?? null).run();
  }

  listForRole(peran: string, nim?: string) {
    return this.db.prepare(
      'SELECT * FROM notifikasi WHERE target_type = "semua" OR (target_type = "peran" AND target_value = ?) OR (target_type = "nim" AND target_value = ?) ORDER BY created_at DESC LIMIT 50'
    ).bind(peran, nim ?? '').all() as Promise<any>;
  }
}

// ============================================================
// Service layer (business logic)
// ============================================================

class AuthService {
  constructor(private userDao: UserDao, private sessionDao: SessionDao, private db: D1Database) {}

  async register(username: string, password: string, peran: string) {
    if (peran !== 'Peserta') throw new Error('Pendaftaran self hanya untuk peran Peserta');
    if (!/^\d{12}$/.test(username)) throw new Error('Username (NIM) harus 12 digit');
    if (password.length < 8) throw new Error('Kata sandi minimal 8 karakter');

    const existing = await this.userDao.findByUsername(username);
    if (existing) throw new Error('Username sudah digunakan');

    const id = 'PGN-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
    const hash = await hashPassword(password);
    await this.userDao.create(id, username, hash, peran);

    await this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "nim", ?)'
    ).bind('Akun dibuat', `Akun ${username} telah dibuat sebagai ${peran}.`, username).run();

    return { id_pengguna: id, username, peran };
  }

  async login(username: string, password: string) {
    const user = await this.userDao.findByUsername(username);
    if (!user) throw new Error('Username atau kata sandi salah');

    if (user.status_akun === 'Terkunci') {
      throw new Error('Akun terkunci. Hubungi Admin untuk membuka kunci.');
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      const next = (user.gagal_login || 0) + 1;
      const lock = next >= 5;
      await this.userDao.updateFailure(user.id_pengguna, next, lock);
      throw new Error(lock ? 'Akun terkunci setelah 5 kali gagal login.' : 'Username atau kata sandi salah.');
    }

    await this.userDao.resetFailure(user.id_pengguna);

    const token = generateToken();
    const expiredAt = addDays(new Date(), 7).toISOString();
    await this.sessionDao.create('SES-' + randomHex(8), user.id_pengguna, token, expiredAt);

    return {
      id_pengguna: user.id_pengguna,
      username: user.username,
      peran: user.peran,
      token,
      expiredAt
    };
  }

  logout(token: string) {
    return this.sessionDao.deleteByToken(token);
  }

  me(token: string) {
    return this.sessionDao.findByToken(token);
  }
}

class ActivityService {
  constructor(private activityDao: ActivityDao, private registrationDao: RegistrationDao, private db: D1Database) {}

  async create(data: any, panitiaId: string) {
    const id = 'KGT-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
    await this.activityDao.create({ ...data, id_kegiatan: id });
    await this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)'
    ).bind('Pengajuan kegiatan baru', `Kegiatan "${data.nama_kegiatan}" diajukan dan menunggu persetujuan Ketua.`, 'Ketua Organisasi').run();
    return { id_kegiatan: id, status_kegiatan: 'Diajukan' };
  }

  async decide(id: string, keputusan: string, alasan: string | null, ketuaId: string) {
    const activity = await this.activityDao.findById(id);
    if (!activity) throw new Error('Kegiatan tidak ditemukan');

    if (keputusan === 'Setuju') {
      await this.activityDao.updateStatus(id, 'Dibuka', null);
    } else {
      if (!alasan || alasan.trim() === '') throw new Error('Alasan penolakan wajib diisi saat menolak.');
      await this.activityDao.updateStatus(id, 'Ditolak', alasan.trim());
      await this.db.prepare(
        'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)'
      ).bind('Kegiatan ditolak', `Kegiatan "${activity.nama_kegiatan}" ditolak. Alasan: ${alasan.trim()}`, 'Panitia').run();
    }
    return { id_kegiatan: id, status_kegiatan: keputusan === 'Setuju' ? 'Dibuka' : 'Ditolak', alasan_penolakan: alasan };
  }

  async revise(id: string, data: any, panitiaId: string) {
    const activity = await this.activityDao.findById(id);
    if (!activity) throw new Error('Kegiatan tidak ditemukan');
    if (activity.status_kegiatan !== 'Ditolak') throw new Error('Hanya kegiatan yang ditolak yang dapat direvisi');

    await this.db.prepare(
      `UPDATE kegiatan SET nama_kegiatan = ?, tanggal_mulai = ?, tanggal_selesai = ?, lokasi = ?, kuota = ?, sisa_kuota = ?, status_kegiatan = "Diajukan", alasan_penolakan = NULL, tanggal_buka_daftar = ?, tanggal_tutup_daftar = ? WHERE id_kegiatan = ?`
    ).bind(
      data.nama_kegiatan, data.tanggal_mulai, data.tanggal_selesai, data.lokasi,
      data.kuota, data.kuota, data.tanggal_buka_daftar, data.tanggal_tutup_daftar, id
    ).run();

    await this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)'
    ).bind('Pengajuan ulang kegiatan', `Kegiatan "${data.nama_kegiatan}" telah diajukan ulang setelah revisi.`, 'Ketua Organisasi').run();

    return { id_kegiatan: id, status_kegiatan: 'Diajukan' };
  }

  async list(status?: string) {
    return this.activityDao.list(status);
  }

  async findById(id: string) {
    return this.activityDao.findById(id);
  }
}

class RegistrationService {
  constructor(private registrationDao: RegistrationDao, private activityDao: ActivityDao, private db: D1Database) {}

  async register(idKegiatan: string, nim: string, nama: string, email: string, pesertaId: string) {
    const activity = await this.activityDao.findById(idKegiatan);
    if (!activity) throw new Error('Kegiatan tidak ditemukan');
    if (activity.status_kegiatan !== 'Dibuka') throw new Error('Kegiatan tidak terbuka untuk pendaftaran');

    const now = new Date();
    const mulai = new Date(activity.tanggal_buka_daftar);
    const tutup = new Date(activity.tanggal_tutup_daftar);
    if (now < mulai || now > tutup) throw new Error('Di luar periode pendaftaran');

    const existing = await this.registrationDao.findByActivityAndNim(idKegiatan, nim);
    if (existing) throw new Error('Anda sudah terdaftar pada kegiatan ini');

    const active = await this.registrationDao.countActive(idKegiatan);
    if ((active.cnt || 0) >= activity.kuota) throw new Error('Kuota sudah penuh');

    const seq = Math.floor(1 + Math.random() * 9999);
    const kode = `REG-${idKegiatan}-${seq.toString().padStart(4, '0')}`;

    await this.db.batch([
      this.registrationDao.create({ kode_registrasi: kode, id_kegiatan: idKegiatan, nim, nama_peserta: nama, email }),
      this.activityDao.decrementKuota(idKegiatan)
    ]);

    await this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "nim", ?)'
    ).bind('Bukti pendaftaran', `Kode registrasi: ${kode} untuk kegiatan "${activity.nama_kegiatan}".`, nim).run();

    return { kode_registrasi: kode, id_kegiatan, status_pendaftaran: 'Aktif' };
  }

  async cancel(kode: string, nim: string) {
    const reg = await this.registrationDao.findByKode(kode);
    if (!reg) throw new Error('Pendaftaran tidak ditemukan');
    if (reg.nim !== nim) throw new Error('Pendaftaran tidak milik Anda');
    if (reg.status_pendaftaran === 'Dibatalkan') throw new Error('Pendaftaran sudah dibatalkan');

    const activity = await this.activityDao.findById(reg.id_kegiatan);
    if (!activity) throw new Error('Kegiatan tidak ditemukan');
    if (new Date() >= new Date(activity.tanggal_mulai)) throw new Error('Tidak dapat membatalkan setelah kegiatan dimulai');

    const hadir = await this.db.prepare(
      'SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND nim = ?'
    ).bind(reg.id_kegiatan, nim).first() as Promise<any>;
    if ((hadir.cnt || 0) > 0) throw new Error('Tidak dapat membatalkan setelah presensi');

    await this.db.batch([
      this.registrationDao.setStatus(kode, 'Dibatalkan'),
      this.activityDao.incrementKuota(reg.id_kegiatan)
    ]);

    return { kode_registrasi: kode, status_pendaftaran: 'Dibatalkan' };
  }

  async listByActivity(idKegiatan: string, status?: string) {
    return this.registrationDao.listByActivity(idKegiatan, status);
  }
}

class AttendanceService {
  constructor(private attendanceDao: AttendanceDao, private registrationDao: RegistrationDao, private activityDao: ActivityDao, private db: D1Database) {}

  async checkIn(kode: string, nim: string, waktu: string) {
    const reg = await this.registrationDao.findByKode(kode);
    if (!reg) throw new Error('Kode registrasi tidak valid');
    if (reg.nim !== nim) throw new Error('Kode registrasi tidak milik Anda');
    if (reg.status_pendaftaran === 'Dibatalkan') throw new Error('Pendaftaran sudah dibatalkan, tidak dapat presensi');

    const activity = await this.activityDao.findById(reg.id_kegiatan);
    if (!activity) throw new Error('Kegiatan tidak ditemukan');

    const now = new Date(waktu || nowIso());
    const mulai = new Date(activity.tanggal_mulai);
    const selesai = new Date(activity.tanggal_selesai);
    if (now < mulai || now > selesai) throw new Error('Presensi hanya dapat dilakukan dalam rentang waktu kegiatan');

    const existing = await this.attendanceDao.findByKodeAndActivity(kode, reg.id_kegiatan);
    if (existing) throw new Error('Anda sudah melakukan presensi pada kegiatan ini');

    const id = 'HDR-' + Math.floor(100000 + Math.random() * 900000).toString().padStart(6, '0');
    await this.attendanceDao.create({ id_kehadiran: id, id_kegiatan: reg.id_kegiatan, nim, waktu_presensi: now.toISOString() });

    return { id_kehadiran: id, status_verifikasi: 'Menunggu' };
  }

  async verify(id: string, status: string, panitiaId: string) {
    if (status !== 'Terverifikasi' && status !== 'Ditolak') throw new Error('Status verifikasi tidak valid');
    await this.attendanceDao.verify(id, status);
    const record = await this.db.prepare(
      'SELECT nim, id_kegiatan FROM kehadiran WHERE id_kehadiran = ?'
    ).bind(id).first() as Promise<any>;
    return { id_kehadiran: id, status_verifikasi: status };
  }

  async rekap(idKegiatan: string) {
    const records = await this.attendanceDao.findByActivity(idKegiatan);
    const verified = await this.attendanceDao.countVerified(idKegiatan);
    const regs = await this.registrationDao.listByActivity(idKegiatan);
    const total = regs.length;
    const pct = total > 0 ? ((verified.cnt || 0) / total * 100).toFixed(1) : '0.0';
    return { total_terdaftar: total, terverifikasi: verified.cnt || 0, persentase: pct, records };
  }
}

class CertificateService {
  constructor(private certificateDao: CertificateDao, private attendanceDao: AttendanceDao, private registrationDao: RegistrationDao, private db: D1Database) {}

  async generateForActivity(idKegiatan: string, pembinaId: string) {
    const verified = await this.attendanceDao.countVerified(idKegiatan);
    const regs = await this.registrationDao.listByActivity(idKegiatan, 'Aktif');
    const activity = await this.db.prepare(
      'SELECT nama_kegiatan FROM kegiatan WHERE id_kegiatan = ?'
    ).bind(idKegiatan).first() as Promise<any>;

    const created = [];
    for (const reg of regs) {
      const hadir = await this.db.prepare(
        'SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND nim = ? AND status_verifikasi = "Terverifikasi"'
      ).bind(idKegiatan, reg.nim).first() as Promise<any>;
      if ((hadir.cnt || 0) === 0) continue;

      const no = `SERT/${idKegiatan}/${reg.nim}`;
      const existing = await this.certificateDao.findByActivityAndNim(idKegiatan, reg.nim);
      if (!existing) {
        await this.certificateDao.create({ no_sertifikat: no, id_kegiatan: idKegiatan, nim: reg.nim });
      }
      created.push({ no_sertifikat: no, nim: reg.nim, nama_peserta: reg.nama_peserta });
    }

    await this.db.prepare(
      'INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)'
    ).bind('Laporan dan sertifikat', `Sertifikat telah tersedia untuk kegiatan "${activity.nama_kegiatan}".`, 'Pembina').run();

    return { id_kegiatan, jumlah_sertifikat: created.length, sertifikat: created };
  }

  async approve(noSertifikat: string, sah: boolean, pembinaId: string) {
    await this.certificateDao.setVerified(noSertifikat, sah, pembinaId);
    return { no_sertifikat: noSertifikat, status_pengesahan: sah ? 'Sah' : 'Belum' };
  }

  async listByActivity(idKegiatan: string) {
    return this.certificateDao.listByActivity(idKegiatan);
  }
}

class AdminService {
  constructor(private userDao: UserDao, private db: D1Database) {}

  async createStaff(username: string, password: string, peran: string, adminId: string) {
    if (!['Panitia', 'Ketua Organisasi', 'Pembina'].includes(peran)) {
      throw new Error('Peran staf tidak valid');
    }
    const existing = await this.userDao.findByUsername(username);
    if (existing) throw new Error('Username sudah digunakan');
    const id = 'PGN-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
    const hash = await hashPassword(password);
    await this.userDao.create(id, username, hash, peran);
    return { id_pengguna: id, username, peran, status_akun: 'Aktif' };
  }

  async deactivate(id: string, adminId: string) {
    const user = await this.userDao.findById(id);
    if (!user) throw new Error('Pengguna tidak ditemukan');
    if (user.peran === 'Admin') throw new Error('Tidak dapat menonaktifkan Admin');
    await this.userDao.setStatus(id, 'Terkunci');
    return { id_pengguna: id, status_akun: 'Terkunci' };
  }

  async unlock(id: string, adminId: string) {
    const user = await this.userDao.findById(id);
    if (!user) throw new Error('Pengguna tidak ditemukan');
    await this.userDao.resetFailure(id);
    return { id_pengguna: id, status_akun: 'Aktif', gagal_login: 0 };
  }

  async listAll() {
    return this.userDao.listAll();
  }
}

// ============================================================
// Middleware
// ============================================================

function requireAuth(c: Context) {
  const token = c.get('token');
  if (!token) throw new Error('Tidak terautentikasi');
  const session = c.get('session');
  if (!session) throw new Error('Sesi tidak valid atau kadaluarsa');
  return session;
}

function requireRole(...roles: string[]) {
  return (c: Context) => {
    const session = requireAuth(c);
    if (!roles.includes(session.peran)) {
      throw new Error('Akses ditolak untuk peran Anda');
    }
    return session;
  };
}

const app = new Hono<{ Bindings: Env }>();

app.use('*', cookie());

// Middleware: isi c.set('token') dan c.set('session') dari cookie spkom_sesi
app.use('*', async (c, next) => {
  const token = c.req.cookie('spkom_sesi');
  c.set('token', token ?? null);
  if (token) {
    const session = await new SessionDao(c.env.DB).findByToken(token);
    c.set('session', session ?? null);
  } else {
    c.set('session', null);
  }
  await next();
});

// ============================================================
// Auth routes
// ============================================================

app.post('/api/auth/register', async (c) => {
  const { username, password, peran } = await c.req.json();
  const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
  const result = await svc.register(username, password, peran);
  return c.json({ ok: true, data: result }, 201);
});

app.post('/api/auth/login', async (c) => {
  const { username, password } = await c.req.json();
  const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
  const result = await svc.login(username, password);
  c.header('Set-Cookie', `spkom_sesi=${result.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`, { append: true });
  return c.json({ ok: true, data: { id_pengguna: result.id_pengguna, username: result.username, peran: result.peran } });
});

app.post('/api/auth/logout', async (c) => {
  const token = c.req.cookie('spkom_sesi');
  if (token) {
    new SessionDao(c.env.DB).deleteByToken(token);
  }
  c.header('Set-Cookie', 'spkom_sesi=; Path=/; HttpOnly; Max-Age=0', { append: true });
  return c.json({ ok: true });
});

app.get('/api/auth/me', async (c) => {
  const token = c.req.cookie('spkom_sesi');
  if (!token) return c.json({ ok: false, error: 'Tidak terautentikasi' }, 401);
  const svc = new AuthService(new UserDao(c.env.DB), new SessionDao(c.env.DB), c.env.DB);
  const session = await svc.me(token);
  if (!session) return c.json({ ok: false, error: 'Sesi tidak valid' }, 401);
  return c.json({ ok: true, data: { id_pengguna: session.id_pengguna, username: session.username, peran: session.peran, status_akun: session.status_akun } });
});

// ============================================================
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
  if (!data) return c.json({ ok: false, error: 'Kegiatan tidak ditemukan' }, 404);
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
  if (!idKegiatan) return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
  const data = await svc.listByActivity(idKegiatan, status);
  return c.json({ ok: true, data });
});

// ============================================================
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
  if (!idKegiatan) return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
  const svc = new AttendanceService(new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), new ActivityDao(c.env.DB), c.env.DB);
  const data = await svc.rekap(idKegiatan);
  return c.json({ ok: true, data });
});

// ============================================================
// Certificate / Laporan routes
// ============================================================

app.post('/api/laporan', async (c) => {
  const session = requireRole('Pembina')(c);
  const { id_kegiatan } = await c.req.json();
  const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
  const result = await svc.generateForActivity(id_kegiatan, session.id_pengguna);
  return c.json({ ok: true, data: result }, 201);
});

app.post('/api/laporan/:no_sertifikat/sahkan', async (c) => {
  const session = requireRole('Pembina')(c);
  const { sah } = await c.req.json();
  const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
  const result = await svc.approve(c.req.param('no_sertifikat'), sah === true, session.id_pengguna);
  return c.json({ ok: true, data: result });
});

app.get('/api/sertifikat', async (c) => {
  const session = requireRole('Peserta')(c);
  const idKegiatan = c.req.query('id_kegiatan');
  if (!idKegiatan) return c.json({ ok: false, error: 'id_kegiatan diperlukan' }, 400);
  const svc = new CertificateService(new CertificateDao(c.env.DB), new AttendanceDao(c.env.DB), new RegistrationDao(c.env.DB), c.env.DB);
  const data = await svc.listByActivity(idKegiatan);
  const milikSaya = data.filter((s: any) => s.nim === session.username);
  return c.json({ ok: true, data: milikSaya });
});

// ============================================================
// Admin routes
// ============================================================

app.post('/api/admin/pengguna', async (c) => {
  const session = requireRole('Admin')(c);
  const { username, password, peran } = await c.req.json();
  const svc = new AdminService(new UserDao(c.env.DB), c.env.DB);
  const result = await svc.createStaff(username, password, peran, session.id_pengguna);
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
// Notifikasi routes
// ============================================================

app.get('/api/notifikasi', async (c) => {
  const session = requireAuth(c);
  const dao = new NotificationDao(c.env.DB);
  const data = await dao.listForRole(session.peran, session.username);
  return c.json({ ok: true, data });
});

// ============================================================
// Error handling
// ============================================================

app.onError((err, c) => {
  console.error(err);
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan';
  return c.json({ ok: false, error: message }, 400);
});

// Pages Functions requires a named request handler. Hono serves the API
// through this catch-all route while Pages continues serving frontend assets.
export const onRequest: PagesFunction<Env> = ({ request, env }) =>
  app.fetch(request, env);
