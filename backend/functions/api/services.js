import { addDays, generateToken, hashPassword, nowIso, randomHex, verifyPassword } from './security.js';
export class AuthService {
    userDao;
    sessionDao;
    db;
    constructor(userDao, sessionDao, db) {
        this.userDao = userDao;
        this.sessionDao = sessionDao;
        this.db = db;
    }
    async register(username, password, peran, namaPengguna = '', email = '') {
        if (peran !== 'Peserta')
            throw new Error('Pendaftaran self hanya untuk peran Peserta');
        if (!/^\d{12}$/.test(username))
            throw new Error('Username (NIM) harus 12 digit');
        if (password.length < 8)
            throw new Error('Kata sandi minimal 8 karakter');
        const existing = await this.userDao.findByUsername(username);
        if (existing)
            throw new Error('Username sudah digunakan');
        const id = 'PGN-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
        const hash = await hashPassword(password);
        await this.userDao.create(id, username, namaPengguna, email, hash, peran);
        await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "nim", ?)').bind('Akun dibuat', `Akun ${username} telah dibuat sebagai ${peran}.`, username).run();
        return { id_pengguna: id, username, nama_pengguna: namaPengguna, email, peran };
    }
    async login(username, password) {
        const user = await this.userDao.findByUsername(username);
        if (!user)
            throw new Error('Username atau kata sandi salah');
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
    logout(token) {
        return this.sessionDao.deleteByToken(token);
    }
    me(token) {
        return this.sessionDao.findByToken(token);
    }
}
export class ActivityService {
    activityDao;
    registrationDao;
    db;
    constructor(activityDao, registrationDao, db) {
        this.activityDao = activityDao;
        this.registrationDao = registrationDao;
        this.db = db;
    }
    async create(data, panitiaId) {
        const id = 'KGT-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
        await this.activityDao.create({ ...data, id_kegiatan: id });
        await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)').bind('Pengajuan kegiatan baru', `Kegiatan "${data.nama_kegiatan}" diajukan dan menunggu persetujuan Ketua.`, 'Ketua Organisasi').run();
        return { id_kegiatan: id, status_kegiatan: 'Diajukan' };
    }
    async decide(id, keputusan, alasan, ketuaId) {
        const activity = await this.activityDao.findById(id);
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        if (keputusan === 'Setuju') {
            await this.activityDao.updateStatus(id, 'Dibuka', null);
        }
        else {
            if (!alasan || alasan.trim() === '')
                throw new Error('Alasan penolakan wajib diisi saat menolak.');
            await this.activityDao.updateStatus(id, 'Ditolak', alasan.trim());
            await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)').bind('Kegiatan ditolak', `Kegiatan "${activity.nama_kegiatan}" ditolak. Alasan: ${alasan.trim()}`, 'Panitia').run();
        }
        return { id_kegiatan: id, status_kegiatan: keputusan === 'Setuju' ? 'Dibuka' : 'Ditolak', alasan_penolakan: alasan };
    }
    async revise(id, data, panitiaId) {
        const activity = await this.activityDao.findById(id);
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        if (activity.status_kegiatan !== 'Ditolak')
            throw new Error('Hanya kegiatan yang ditolak yang dapat direvisi');
        await this.db.prepare(`UPDATE kegiatan SET nama_kegiatan = ?, tanggal_mulai = ?, tanggal_selesai = ?, lokasi = ?, kuota = ?, sisa_kuota = ?, status_kegiatan = "Diajukan", alasan_penolakan = NULL, tanggal_buka_daftar = ?, tanggal_tutup_daftar = ? WHERE id_kegiatan = ?`).bind(data.nama_kegiatan, data.tanggal_mulai, data.tanggal_selesai, data.lokasi, data.kuota, data.kuota, data.tanggal_buka_daftar, data.tanggal_tutup_daftar, id).run();
        await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)').bind('Pengajuan ulang kegiatan', `Kegiatan "${data.nama_kegiatan}" telah diajukan ulang setelah revisi.`, 'Ketua Organisasi').run();
        return { id_kegiatan: id, status_kegiatan: 'Diajukan' };
    }
    async list(status) {
        return this.activityDao.list(status);
    }
    async findById(id) {
        return this.activityDao.findById(id);
    }
}
export class RegistrationService {
    registrationDao;
    activityDao;
    db;
    constructor(registrationDao, activityDao, db) {
        this.registrationDao = registrationDao;
        this.activityDao = activityDao;
        this.db = db;
    }
    async register(idKegiatan, nim, nama, email, pesertaId) {
        const activity = await this.activityDao.findById(idKegiatan);
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        if (activity.status_kegiatan !== 'Dibuka')
            throw new Error('Kegiatan tidak terbuka untuk pendaftaran');
        const now = new Date();
        const mulai = new Date(activity.tanggal_buka_daftar);
        const tutup = new Date(activity.tanggal_tutup_daftar);
        if (now < mulai || now > tutup)
            throw new Error('Di luar periode pendaftaran');
        const existing = await this.registrationDao.findByActivityAndNim(idKegiatan, nim);
        if (existing)
            throw new Error('Anda sudah terdaftar pada kegiatan ini');
        const active = await this.registrationDao.countActive(idKegiatan);
        if ((active.cnt || 0) >= activity.kuota)
            throw new Error('Kuota sudah penuh');
        const seq = Math.floor(1 + Math.random() * 9999);
        const kode = `REG-${idKegiatan}-${seq.toString().padStart(4, '0')}`;
        await this.db.batch([
            this.registrationDao.create({ kode_registrasi: kode, id_kegiatan: idKegiatan, nim, nama_peserta: nama, email }),
            this.activityDao.decrementKuota(idKegiatan)
        ]);
        await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "nim", ?)').bind('Bukti pendaftaran', `Kode registrasi: ${kode} untuk kegiatan "${activity.nama_kegiatan}".`, nim).run();
        return { kode_registrasi: kode, id_kegiatan, status_pendaftaran: 'Aktif' };
    }
    async cancel(kode, nim) {
        const reg = await this.registrationDao.findByKode(kode);
        if (!reg)
            throw new Error('Pendaftaran tidak ditemukan');
        if (reg.nim !== nim)
            throw new Error('Pendaftaran tidak milik Anda');
        if (reg.status_pendaftaran === 'Dibatalkan')
            throw new Error('Pendaftaran sudah dibatalkan');
        const activity = await this.activityDao.findById(reg.id_kegiatan);
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        if (new Date() >= new Date(activity.tanggal_mulai))
            throw new Error('Tidak dapat membatalkan setelah kegiatan dimulai');
        const hadir = await this.db.prepare('SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND nim = ?').bind(reg.id_kegiatan, nim).first();
        if ((hadir.cnt || 0) > 0)
            throw new Error('Tidak dapat membatalkan setelah presensi');
        await this.db.batch([
            this.registrationDao.setStatus(kode, 'Dibatalkan'),
            this.activityDao.incrementKuota(reg.id_kegiatan)
        ]);
        return { kode_registrasi: kode, status_pendaftaran: 'Dibatalkan' };
    }
    async listByActivity(idKegiatan, status) {
        return this.registrationDao.listByActivity(idKegiatan, status);
    }
}
export class AttendanceService {
    attendanceDao;
    registrationDao;
    activityDao;
    db;
    constructor(attendanceDao, registrationDao, activityDao, db) {
        this.attendanceDao = attendanceDao;
        this.registrationDao = registrationDao;
        this.activityDao = activityDao;
        this.db = db;
    }
    async checkIn(kode, nim, waktu) {
        const reg = await this.registrationDao.findByKode(kode);
        if (!reg)
            throw new Error('Kode registrasi tidak valid');
        if (reg.nim !== nim)
            throw new Error('Kode registrasi tidak milik Anda');
        if (reg.status_pendaftaran === 'Dibatalkan')
            throw new Error('Pendaftaran sudah dibatalkan, tidak dapat presensi');
        const activity = await this.activityDao.findById(reg.id_kegiatan);
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        const now = new Date(waktu || nowIso());
        const mulai = new Date(activity.tanggal_mulai);
        const selesai = new Date(activity.tanggal_selesai);
        if (now < mulai || now > selesai)
            throw new Error('Presensi hanya dapat dilakukan dalam rentang waktu kegiatan');
        const existing = await this.attendanceDao.findByKodeAndActivity(kode, reg.id_kegiatan);
        if (existing)
            throw new Error('Anda sudah melakukan presensi pada kegiatan ini');
        const id = 'HDR-' + Math.floor(100000 + Math.random() * 900000).toString().padStart(6, '0');
        await this.attendanceDao.create({ id_kehadiran: id, id_kegiatan: reg.id_kegiatan, nim, waktu_presensi: now.toISOString() });
        return { id_kehadiran: id, status_verifikasi: 'Menunggu' };
    }
    async verify(id, status, panitiaId) {
        if (status !== 'Terverifikasi' && status !== 'Ditolak')
            throw new Error('Status verifikasi tidak valid');
        await this.attendanceDao.verify(id, status);
        const record = await this.db.prepare('SELECT nim, id_kegiatan FROM kehadiran WHERE id_kehadiran = ?').bind(id).first();
        return { id_kehadiran: id, status_verifikasi: status };
    }
    async rekap(idKegiatan) {
        const records = await this.attendanceDao.findByActivity(idKegiatan);
        const verified = await this.attendanceDao.countVerified(idKegiatan);
        const regs = await this.registrationDao.listByActivity(idKegiatan);
        const total = regs.length;
        const pct = total > 0 ? ((verified.cnt || 0) / total * 100).toFixed(1) : '0.0';
        return { total_terdaftar: total, terverifikasi: verified.cnt || 0, persentase: pct, records };
    }
}
export class CertificateService {
    certificateDao;
    attendanceDao;
    registrationDao;
    db;
    constructor(certificateDao, attendanceDao, registrationDao, db) {
        this.certificateDao = certificateDao;
        this.attendanceDao = attendanceDao;
        this.registrationDao = registrationDao;
        this.db = db;
    }
    async susun(idKegiatan, panitiaId) {
        const verified = await this.attendanceDao.countVerified(idKegiatan);
        const regs = await this.registrationDao.listByActivity(idKegiatan, 'Aktif');
        const activity = await this.db.prepare('SELECT nama_kegiatan FROM kegiatan WHERE id_kegiatan = ?').bind(idKegiatan).first();
        if (!activity)
            throw new Error('Kegiatan tidak ditemukan');
        const created = [];
        for (const reg of regs) {
            const hadir = await this.db.prepare('SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND nim = ? AND status_verifikasi = "Terverifikasi"').bind(idKegiatan, reg.nim).first();
            if ((hadir.cnt || 0) === 0)
                continue;
            created.push(await this.terbitkan(idKegiatan, reg));
        }
        const jumlahHadir = Number(verified?.cnt || 0);
        const persentase = regs.length > 0 ? Number((jumlahHadir / regs.length * 100).toFixed(1)) : 0;
        const idLaporan = `LAP-${idKegiatan}`;
        await this.db.prepare(`INSERT INTO laporan_kegiatan
          (id_laporan, id_kegiatan, jumlah_hadir, persentase_kehadiran, status_pengesahan)
          VALUES (?, ?, ?, ?, 'Belum')
          ON CONFLICT(id_kegiatan) DO UPDATE SET
            jumlah_hadir = excluded.jumlah_hadir,
            persentase_kehadiran = excluded.persentase_kehadiran,
            tanggal_disusun = datetime('now'),
            status_pengesahan = 'Belum'`).bind(idLaporan, idKegiatan, jumlahHadir, persentase).run();
        await this.kirimKePembina(idLaporan, activity.nama_kegiatan);
        return { id_laporan: idLaporan, id_kegiatan: idKegiatan, jumlah_hadir: jumlahHadir, persentase_kehadiran: persentase, status_pengesahan: 'Belum', jumlah_sertifikat: created.length, sertifikat: created };
    }
    async terbitkan(idKegiatan, peserta) {
        const noSertifikat = `SERT/${idKegiatan}/${peserta.nim}`;
        const existing = await this.certificateDao.findByActivityAndNim(idKegiatan, peserta.nim);
        if (!existing) {
            await this.certificateDao.create({ no_sertifikat: noSertifikat, id_kegiatan: idKegiatan, nim: peserta.nim });
        }
        return { no_sertifikat: noSertifikat, nim: peserta.nim, nama_peserta: peserta.nama_peserta };
    }
    async kirimKePembina(idLaporan, namaKegiatan) {
        await this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, "peran", ?)').bind('Laporan kegiatan', `Laporan ${idLaporan} untuk kegiatan "${namaKegiatan}" siap diperiksa.`, 'Pembina').run();
    }
    async listLaporan() {
        return this.db.prepare(`SELECT l.*, k.nama_kegiatan FROM laporan_kegiatan l
          JOIN kegiatan k ON k.id_kegiatan = l.id_kegiatan ORDER BY l.tanggal_disusun DESC`).all().then(result => result.results ?? []);
    }
    async sahkanLaporan(idLaporan, keputusan) {
        if (!['Sah', 'Ditolak'].includes(keputusan)) throw new Error('Keputusan pengesahan tidak valid');
        const result = await this.db.prepare('UPDATE laporan_kegiatan SET status_pengesahan = ? WHERE id_laporan = ?').bind(keputusan, idLaporan).run();
        if (!result.meta.changes) throw new Error('Laporan tidak ditemukan');
        return { id_laporan: idLaporan, status_pengesahan: keputusan };
    }
    async approve(noSertifikat, sah, pembinaId) {
        await this.certificateDao.setVerified(noSertifikat, sah, pembinaId);
        return { no_sertifikat: noSertifikat, status_pengesahan: sah ? 'Sah' : 'Belum' };
    }
    async listByActivity(idKegiatan) {
        return this.certificateDao.listByActivity(idKegiatan);
    }
}
export class AdminService {
    userDao;
    db;
    constructor(userDao, db) {
        this.userDao = userDao;
        this.db = db;
    }
    async createStaff(username, password, peran, adminId, namaPengguna = '', email = '') {
        if (!['Panitia', 'Ketua Organisasi', 'Pembina'].includes(peran)) {
            throw new Error('Peran staf tidak valid');
        }
        const existing = await this.userDao.findByUsername(username);
        if (existing)
            throw new Error('Username sudah digunakan');
        const id = 'PGN-' + Math.floor(1000 + Math.random() * 9000).toString().padStart(4, '0');
        const hash = await hashPassword(password);
        await this.userDao.create(id, username, namaPengguna, email, hash, peran);
        return { id_pengguna: id, username, nama_pengguna: namaPengguna, email, peran, status_akun: 'Aktif' };
    }
    async deactivate(id, adminId) {
        const user = await this.userDao.findById(id);
        if (!user)
            throw new Error('Pengguna tidak ditemukan');
        if (user.peran === 'Admin')
            throw new Error('Tidak dapat menonaktifkan Admin');
        await this.userDao.setStatus(id, 'Terkunci');
        return { id_pengguna: id, status_akun: 'Terkunci' };
    }
    async unlock(id, adminId) {
        const user = await this.userDao.findById(id);
        if (!user)
            throw new Error('Pengguna tidak ditemukan');
        await this.userDao.resetFailure(id);
        return { id_pengguna: id, status_akun: 'Aktif', gagal_login: 0 };
    }
    async listAll() {
        return this.userDao.listAll();
    }
}
// ============================================================
