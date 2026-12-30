import { nowIso, queryRows } from './security.js';
export class UserDao {
    db;
    constructor(db) {
        this.db = db;
    }
    findByUsername(username) {
        return this.db.prepare('SELECT id_pengguna, username, nama_pengguna, email, password_hash, peran, status_akun, gagal_login FROM pengguna WHERE username = ?').bind(username).first();
    }
    findById(id) {
        return this.db.prepare('SELECT id_pengguna, username, nama_pengguna, email, peran, status_akun FROM pengguna WHERE id_pengguna = ?').bind(id).first();
    }
    create(id, username, namaPengguna, email, hash, peran) {
        return this.db.prepare('INSERT INTO pengguna (id_pengguna, username, nama_pengguna, email, password_hash, peran, status_akun, gagal_login) VALUES (?, ?, ?, ?, ?, ?, "Aktif", 0)').bind(id, username, namaPengguna, email, hash, peran).run();
    }
    updateFailure(id, count, lock) {
        const status = lock ? 'Terkunci' : 'Aktif';
        return this.db.prepare('UPDATE pengguna SET gagal_login = ?, status_akun = ? WHERE id_pengguna = ?').bind(count, status, id).run();
    }
    resetFailure(id) {
        return this.db.prepare('UPDATE pengguna SET gagal_login = 0, status_akun = "Aktif" WHERE id_pengguna = ?').bind(id).run();
    }
    setRole(id, peran) {
        return this.db.prepare('UPDATE pengguna SET peran = ? WHERE id_pengguna = ?').bind(peran, id).run();
    }
    setStatus(id, status) {
        return this.db.prepare('UPDATE pengguna SET status_akun = ? WHERE id_pengguna = ?').bind(status, id).run();
    }
    listAll() {
        return queryRows(this.db.prepare('SELECT id_pengguna, username, nama_pengguna, email, peran, status_akun, gagal_login FROM pengguna ORDER BY peran, username'));
    }
}
export class ActivityDao {
    db;
    constructor(db) {
        this.db = db;
    }
    list(status) {
        if (status) {
            return queryRows(this.db.prepare('SELECT * FROM kegiatan WHERE status_kegiatan = ? ORDER BY tanggal_mulai DESC').bind(status));
        }
        return queryRows(this.db.prepare('SELECT * FROM kegiatan ORDER BY tanggal_mulai DESC'));
    }
    findById(id) {
        return this.db.prepare('SELECT * FROM kegiatan WHERE id_kegiatan = ?').bind(id).first();
    }
    create(data) {
        return this.db.prepare(`INSERT INTO kegiatan (id_kegiatan, nama_kegiatan, tanggal_mulai, tanggal_selesai, lokasi, kuota, sisa_kuota, status_kegiatan, alasan_penolakan, tanggal_buka_daftar, tanggal_tutup_daftar)
       VALUES (?, ?, ?, ?, ?, ?, ?, "Diajukan", NULL, ?, ?)`).bind(data.id_kegiatan, data.nama_kegiatan, data.tanggal_mulai, data.tanggal_selesai, data.lokasi, data.kuota, data.kuota, data.tanggal_buka_daftar, data.tanggal_tutup_daftar).run();
    }
    updateStatus(id, status, alasan) {
        return this.db.prepare('UPDATE kegiatan SET status_kegiatan = ?, alasan_penolakan = ? WHERE id_kegiatan = ?').bind(status, alasan ?? null, id).run();
    }
    decrementKuota(id) {
        return this.db.prepare('UPDATE kegiatan SET sisa_kuota = sisa_kuota - 1 WHERE id_kegiatan = ? AND sisa_kuota > 0').bind(id).run();
    }
    incrementKuota(id) {
        return this.db.prepare('UPDATE kegiatan SET sisa_kuota = sisa_kuota + 1 WHERE id_kegiatan = ?').bind(id).run();
    }
}
export class RegistrationDao {
    db;
    constructor(db) {
        this.db = db;
    }
    findByKode(kode) {
        return this.db.prepare('SELECT * FROM pendaftaran WHERE kode_registrasi = ?').bind(kode).first();
    }
    findByActivityAndNim(idKegiatan, nim) {
        return this.db.prepare('SELECT * FROM pendaftaran WHERE id_kegiatan = ? AND nim = ?').bind(idKegiatan, nim).first();
    }
    create(data) {
        return this.db.prepare(`INSERT INTO pendaftaran (kode_registrasi, id_kegiatan, nim, nama_peserta, email, status_pendaftaran)
       VALUES (?, ?, ?, ?, ?, "Aktif")`).bind(data.kode_registrasi, data.id_kegiatan, data.nim, data.nama_peserta, data.email).run();
    }
    setStatus(kode, status) {
        return this.db.prepare('UPDATE pendaftaran SET status_pendaftaran = ? WHERE kode_registrasi = ?').bind(status, kode).run();
    }
    listByActivity(idKegiatan, status) {
        if (status) {
            return queryRows(this.db.prepare('SELECT * FROM pendaftaran WHERE id_kegiatan = ? AND status_pendaftaran = ? ORDER BY tanggal_daftar').bind(idKegiatan, status));
        }
        return queryRows(this.db.prepare('SELECT * FROM pendaftaran WHERE id_kegiatan = ? ORDER BY tanggal_daftar').bind(idKegiatan));
    }
    countActive(idKegiatan) {
        return this.db.prepare('SELECT COUNT(*) as cnt FROM pendaftaran WHERE id_kegiatan = ? AND status_pendaftaran = "Aktif"').bind(idKegiatan).first();
    }
}
export class AttendanceDao {
    db;
    constructor(db) {
        this.db = db;
    }
    findByKodeAndActivity(kode, idKegiatan) {
        return this.db.prepare('SELECT k.*, p.status_pendaftaran FROM kehadiran k JOIN pendaftaran p ON k.id_kegiatan = p.id_kegiatan AND k.nim = p.nim WHERE k.id_kegiatan = ? AND p.kode_registrasi = ?').bind(idKegiatan, kode).first();
    }
    findByActivity(idKegiatan) {
        return queryRows(this.db.prepare(`SELECT k.id_kehadiran, k.id_kegiatan, k.nim, k.waktu_presensi, k.status_verifikasi,
              p.nama_peserta
       FROM kehadiran k
       JOIN pendaftaran p ON k.id_kegiatan = p.id_kegiatan AND k.nim = p.nim
       WHERE k.id_kegiatan = ?
       ORDER BY k.waktu_presensi`).bind(idKegiatan));
    }
    create(data) {
        return this.db.prepare(`INSERT INTO kehadiran (id_kehadiran, id_kegiatan, nim, waktu_presensi, status_verifikasi)
       VALUES (?, ?, ?, ?, "Menunggu")`).bind(data.id_kehadiran, data.id_kegiatan, data.nim, data.waktu_presensi).run();
    }
    verify(id, status) {
        return this.db.prepare('UPDATE kehadiran SET status_verifikasi = ? WHERE id_kehadiran = ?').bind(status, id).run();
    }
    countVerified(idKegiatan) {
        return this.db.prepare('SELECT COUNT(*) as cnt FROM kehadiran WHERE id_kegiatan = ? AND status_verifikasi = "Terverifikasi"').bind(idKegiatan).first();
    }
}
export class CertificateDao {
    db;
    constructor(db) {
        this.db = db;
    }
    findByActivityAndNim(idKegiatan, nim) {
        return this.db.prepare('SELECT * FROM sertifikat WHERE id_kegiatan = ? AND nim = ?').bind(idKegiatan, nim).first();
    }
    create(data) {
        return this.db.prepare(`INSERT INTO sertifikat (no_sertifikat, id_kegiatan, nim, status_pengesahan)
       VALUES (?, ?, ?, "Belum")`).bind(data.no_sertifikat, data.id_kegiatan, data.nim).run();
    }
    setVerified(noSertifikat, sah) {
        return this.db.prepare('UPDATE sertifikat SET status_pengesahan = ? WHERE no_sertifikat = ?').bind(sah ? 'Sah' : 'Belum', noSertifikat).run();
    }
    listByActivity(idKegiatan) {
    return queryRows(this.db.prepare(`SELECT s.no_sertifikat, s.id_kegiatan, s.nim, s.status_pengesahan, s.tanggal_terbit,
              k.nama_kegiatan, p.nama_peserta
       FROM sertifikat s
       JOIN kegiatan k ON s.id_kegiatan = k.id_kegiatan
       JOIN pendaftaran p ON s.id_kegiatan = p.id_kegiatan AND s.nim = p.nim
       WHERE s.id_kegiatan = ?`).bind(idKegiatan));
    }
}
export class LaporanDao {
    db;
    constructor(db) { this.db = db; }
    list() {
        return queryRows(this.db.prepare(`SELECT l.*, k.nama_kegiatan
          FROM laporan_kegiatan l JOIN kegiatan k ON k.id_kegiatan = l.id_kegiatan
          ORDER BY l.tanggal_disusun DESC`));
    }
    setStatus(idLaporan, status) {
        return this.db.prepare('UPDATE laporan_kegiatan SET status_pengesahan = ? WHERE id_laporan = ?').bind(status, idLaporan).run();
    }
}
export class SessionDao {
    db;
    constructor(db) {
        this.db = db;
    }
    findByToken(token) {
        return this.db.prepare('SELECT s.*, p.username, p.nama_pengguna, p.email, p.peran, p.status_akun FROM sesi s JOIN pengguna p ON s.id_pengguna = p.id_pengguna WHERE s.token = ? AND s.expired_at > ?').bind(token, nowIso()).first();
    }
    create(id, idPengguna, token, expiredAt) {
        return this.db.prepare('INSERT INTO sesi (id_sesi, id_pengguna, token, expired_at) VALUES (?, ?, ?, ?)').bind(id, idPengguna, token, expiredAt).run();
    }
    deleteByToken(token) {
        return this.db.prepare('DELETE FROM sesi WHERE token = ?').bind(token).run();
    }
    cleanup() {
        return this.db.prepare('DELETE FROM sesi WHERE expired_at <= ?').bind(nowIso()).run();
    }
}
export class NotificationDao {
    db;
    constructor(db) {
        this.db = db;
    }
    create(judul, isi, targetType, targetValue) {
        return this.db.prepare('INSERT INTO notifikasi (judul, isi, target_type, target_value) VALUES (?, ?, ?, ?)').bind(judul, isi, targetType, targetValue ?? null).run();
    }
    listForRole(peran, nim) {
        return queryRows(this.db.prepare('SELECT * FROM notifikasi WHERE target_type = "semua" OR (target_type = "peran" AND target_value = ?) OR (target_type = "nim" AND target_value = ?) ORDER BY created_at DESC LIMIT 50').bind(peran, nim ?? ''));
    }
}
// ============================================================
