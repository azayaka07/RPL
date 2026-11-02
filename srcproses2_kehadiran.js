const { getDatabase } = require('./srcdb');

// Proses 2.0 helper: memvalidasi aliran waktu presensi Peserta -> 2.0.
function waktuPresensiValid(waktu) {
  if (typeof waktu !== 'string') {
    return false;
  }

  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/
    .exec(waktu);
  if (!match) {
    return false;
  }
  const calendarDate = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== match[1]) {
    return false;
  }

  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = Number(match[4] || 0);
  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  if (match[5] && match[5] !== 'Z') {
    const [offsetHour, offsetMinute] = match[5].slice(1).split(':').map(Number);
    if (offsetHour > 23 || offsetMinute > 59) {
      return false;
    }
  }
  return !Number.isNaN(new Date(waktu).getTime());
}

// Proses 2.0: aliran Peserta -> 2.0 data presensi; 2.0 membaca D1/D2,
// memvalidasi waktu/registrasi, lalu menulis catatan ke D3.
function catatPresensi(data, peserta) {
  const idKegiatan = data && data.id_kegiatan;
  const kodeRegistrasi = data && data.kode_registrasi;
  const waktu = data && data.waktu;

  if (typeof idKegiatan !== 'string' || typeof kodeRegistrasi !== 'string' ||
      !waktuPresensiValid(waktu)) {
    return {
      success: false,
      statusCode: 400,
      message: 'ID kegiatan, kode registrasi, dan waktu presensi harus valid.'
    };
  }
  if (!peserta || typeof peserta.username !== 'string' || !/^\d{12}$/.test(peserta.username)) {
    return {
      success: false,
      statusCode: 401,
      message: 'Akun Peserta tidak valid untuk melakukan presensi.'
    };
  }

  const db = getDatabase();
  const recordAttendance = db.transaction(() => {
    const activity = db.prepare(`
      SELECT id_kegiatan, nama_kegiatan, tanggal_mulai, tanggal_selesai
      FROM D1 WHERE id_kegiatan = ?
    `).get(idKegiatan);
    if (!activity) {
      return { success: false, statusCode: 404, message: 'Kegiatan tidak ditemukan.' };
    }

    const registration = db.prepare(`
      SELECT nim, nama_peserta
      FROM D2
      WHERE kode_registrasi = ? AND id_kegiatan = ?
    `).get(kodeRegistrasi, idKegiatan);
    if (!registration) {
      return {
        success: false,
        statusCode: 400,
        message: 'Kode registrasi tidak terdaftar pada kegiatan tersebut.'
      };
    }
    if (registration.nim !== peserta.username) {
      return {
        success: false,
        statusCode: 403,
        message: 'Kode registrasi hanya dapat digunakan oleh Peserta pemiliknya.'
      };
    }

    const attendanceTime = new Date(waktu);
    const startTime = new Date(activity.tanggal_mulai);
    const endTime = new Date(activity.tanggal_selesai);
    if (attendanceTime < startTime || attendanceTime > endTime) {
      return {
        success: false,
        statusCode: 400,
        message: 'Waktu presensi berada di luar waktu kegiatan.'
      };
    }

    const existing = db.prepare(`
      SELECT 1 FROM D3 WHERE id_kegiatan = ? AND nim = ?
    `).get(idKegiatan, registration.nim);
    if (existing) {
      return {
        success: false,
        statusCode: 409,
        message: 'Presensi untuk kegiatan ini sudah tercatat.'
      };
    }

    const count = db.prepare(
      'SELECT COUNT(*) AS jumlah FROM D3'
    ).get().jumlah;
    if (count >= 999999) {
      return { success: false, statusCode: 409, message: 'Batas ID kehadiran telah tercapai.' };
    }
    const idKehadiran = `HDR-${String(count + 1).padStart(6, '0')}`;

    db.prepare(`
      INSERT INTO D3 (
        id_kehadiran, id_kegiatan, nama_kegiatan, tanggal_mulai,
        nim, nama_peserta, waktu_presensi, status_verifikasi
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Menunggu')
    `).run(
      idKehadiran,
      idKegiatan,
      activity.nama_kegiatan,
      activity.tanggal_mulai,
      registration.nim,
      registration.nama_peserta,
      attendanceTime.toISOString()
    );

    return {
      success: true,
      kehadiran: {
        id_kehadiran: idKehadiran,
        id_kegiatan: idKegiatan,
        nama_kegiatan: activity.nama_kegiatan,
        tanggal_mulai: activity.tanggal_mulai,
        nim: registration.nim,
        nama_peserta: registration.nama_peserta,
        waktu_presensi: attendanceTime.toISOString(),
        status_verifikasi: 'Menunggu'
      }
    };
  });

  return recordAttendance();
}

// Proses 2.0: aliran D3 -> Panitia daftar kehadiran untuk diverifikasi.
function daftarKehadiranKegiatan(idKegiatan) {
  const activity = getDatabase().prepare(
    'SELECT 1 FROM D1 WHERE id_kegiatan = ?'
  ).get(idKegiatan);
  if (!activity) {
    return null;
  }

  return getDatabase().prepare(`
    SELECT id_kehadiran, id_kegiatan, nama_kegiatan, tanggal_mulai,
           nim, nama_peserta, waktu_presensi, status_verifikasi
    FROM D3
    WHERE id_kegiatan = ?
    ORDER BY waktu_presensi, id_kehadiran
  `).all(idKegiatan);
}

// Proses 2.0: aliran Panitia -> 2.0 keputusan verifikasi; 2.0 -> D3.
function verifikasiKehadiran(idKehadiran, keputusan) {
  const status = keputusan === 'Valid' ? 'Terverifikasi' : 'Ditolak';
  const result = getDatabase().prepare(`
    UPDATE D3
    SET status_verifikasi = ?
    WHERE id_kehadiran = ?
  `).run(status, idKehadiran);

  if (result.changes === 0) {
    return { success: false, statusCode: 404, message: 'Data kehadiran tidak ditemukan.' };
  }

  return {
    success: true,
    kehadiran: getDatabase().prepare('SELECT * FROM D3 WHERE id_kehadiran = ?')
      .get(idKehadiran)
  };
}

// Proses 2.0: aliran D1/D2/D3 -> Panitia rekap jumlah hadir dan persentase.
function rekapKehadiran(idKegiatan) {
  const db = getDatabase();
  const activity = db.prepare(`
    SELECT id_kegiatan, nama_kegiatan
    FROM D1 WHERE id_kegiatan = ?
  `).get(idKegiatan);
  if (!activity) {
    return null;
  }

  const registered = db.prepare(
    'SELECT COUNT(*) AS jumlah FROM D2 WHERE id_kegiatan = ?'
  ).get(idKegiatan).jumlah;
  const present = db.prepare(`
    SELECT COUNT(*) AS jumlah
    FROM D3
    WHERE id_kegiatan = ? AND status_verifikasi = 'Terverifikasi'
  `).get(idKegiatan).jumlah;
  const percentage = registered === 0 ? 0 : (present / registered) * 100;

  return {
    id_kegiatan: activity.id_kegiatan,
    nama_kegiatan: activity.nama_kegiatan,
    jumlah_hadir: present,
    jumlah_terdaftar: registered,
    persentase_kehadiran: Number(percentage.toFixed(1))
  };
}

module.exports = {
  catatPresensi,
  daftarKehadiranKegiatan,
  rekapKehadiran,
  verifikasiKehadiran
};
