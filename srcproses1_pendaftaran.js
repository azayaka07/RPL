const { getDatabase, getNextId } = require('./srcdb');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Proses 1.0 helper: memvalidasi aliran tanggal pengajuan Panitia -> D1.
function tanggalValid(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Proses 1.0 helper: memvalidasi aliran waktu kegiatan Panitia -> D1.
function waktuValid(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
    return false;
  }
  if (!tanggalValid(value.slice(0, 10))) {
    return false;
  }
  const [jam, menit, detik = '00'] = value.slice(11).split(':').map(Number);
  return jam <= 23 && menit <= 59 && detik <= 59;
}

// Proses 1.0 helper: membentuk tanggal lokal untuk aliran pemeriksaan periode D1.
function tanggalLokal(date) {
  const tahun = date.getFullYear();
  const bulan = String(date.getMonth() + 1).padStart(2, '0');
  const hari = String(date.getDate()).padStart(2, '0');
  return `${tahun}-${bulan}-${hari}`;
}

// Proses 1.0 helper: memvalidasi aliran data pengajuan Panitia -> 1.0.
function validasiPengajuan(data) {
  const errors = [];
  const nama = typeof data.nama_kegiatan === 'string' ? data.nama_kegiatan.trim() : '';
  const lokasi = typeof data.lokasi === 'string' ? data.lokasi.trim() : '';
  const mulai = data.tanggal_mulai;
  const selesai = data.tanggal_selesai;
  const buka = data.tanggal_buka_daftar;
  const tutup = data.tanggal_tutup_daftar;
  const kuota = Number(data.kuota);

  if (nama.length < 5 || nama.length > 100) {
    errors.push('Nama kegiatan harus terdiri dari 5 sampai 100 karakter.');
  }
  if (!waktuValid(mulai) || !waktuValid(selesai)) {
    errors.push('Tanggal mulai dan selesai harus berupa waktu yang valid.');
  } else if (new Date(mulai).getTime() !== new Date(selesai).getTime()) {
    errors.push('Tanggal selesai harus sama dengan tanggal mulai.');
  }
  if (!tanggalValid(buka) || !tanggalValid(tutup)) {
    errors.push('Periode pendaftaran harus berisi tanggal yang valid.');
  } else if (tutup !== buka) {
    errors.push('Tanggal tutup pendaftaran harus sama dengan tanggal buka.');
  }
  if (lokasi.length < 3 || lokasi.length > 100) {
    errors.push('Lokasi harus terdiri dari 3 sampai 100 karakter.');
  }
  if (!Number.isInteger(kuota) || kuota < 1 || kuota > 1000) {
    errors.push('Kuota harus berupa bilangan bulat dari 1 sampai 1000.');
  }

  return { errors, nama, lokasi, mulai, selesai, buka, tutup, kuota };
}

// Proses 1.0: aliran Panitia -> 1.0 data pengajuan; 1.0 -> D1 kegiatan diajukan.
function ajukanKegiatan(data) {
  const input = validasiPengajuan(data || {});
  if (input.errors.length) {
    return { success: false, statusCode: 400, message: input.errors.join(' ') };
  }

  const db = getDatabase();
  const createActivity = db.transaction(() => {
    const idKegiatan = getNextId('D1', 'KGT-', 4);
    db.prepare(`
      INSERT INTO D1 (
        id_kegiatan, nama_kegiatan, tanggal_mulai, tanggal_selesai,
        tanggal_buka_daftar, tanggal_tutup_daftar, lokasi, kuota,
        sisa_kuota, status_kegiatan
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Diajukan')
    `).run(
      idKegiatan,
      input.nama,
      new Date(input.mulai).toISOString(),
      new Date(input.selesai).toISOString(),
      input.buka,
      input.tutup,
      input.lokasi,
      input.kuota,
      input.kuota
    );
    return db.prepare('SELECT * FROM D1 WHERE id_kegiatan = ?').get(idKegiatan);
  });
  const kegiatan = createActivity();

  return {
    success: true,
    kegiatan
  };
}

// Proses 1.0: aliran D1 -> Ketua daftar pengajuan; aliran keputusan Ketua -> D1.
function daftarPengajuanKetua() {
  return getDatabase().prepare(`
    SELECT * FROM D1
    WHERE status_kegiatan = 'Diajukan'
    ORDER BY tanggal_mulai, id_kegiatan
  `).all();
}

// Proses 1.0: aliran Ketua -> 1.0 keputusan; 1.0 -> D1 status kegiatan.
function putuskanKegiatan(idKegiatan, keputusan) {
  const status = keputusan === 'Setuju' ? 'Dibuka' : 'Ditolak';
  const result = getDatabase().prepare(`
    UPDATE D1
    SET status_kegiatan = ?
    WHERE id_kegiatan = ? AND status_kegiatan = 'Diajukan'
  `).run(status, idKegiatan);

  if (result.changes === 0) {
    return {
      success: false,
      statusCode: 404,
      message: 'Pengajuan tidak ditemukan atau sudah diputuskan.'
    };
  }

  return {
    success: true,
    kegiatan: getDatabase().prepare('SELECT * FROM D1 WHERE id_kegiatan = ?')
      .get(idKegiatan)
  };
}

// Proses 1.0: aliran D1 -> Peserta daftar kegiatan yang dibuka.
function daftarKegiatanDibuka() {
  return getDatabase().prepare(`
    SELECT id_kegiatan, nama_kegiatan, tanggal_mulai, tanggal_selesai,
           tanggal_buka_daftar, tanggal_tutup_daftar, lokasi, kuota, sisa_kuota
    FROM D1
    WHERE status_kegiatan = 'Dibuka'
    ORDER BY tanggal_mulai, nama_kegiatan
  `).all();
}

// Proses 1.0: aliran D1 -> Panitia daftar seluruh kegiatan untuk pengelolaan.
function daftarSemuaKegiatan() {
  return getDatabase().prepare(`
    SELECT * FROM D1
    ORDER BY tanggal_mulai DESC, id_kegiatan
  `).all();
}

// Proses 1.0: aliran Peserta -> 1.0 data pendaftaran; 1.0 membaca D1/D2,
// menulis D2 dan memperbarui D1 dalam satu transaksi.
function daftarPeserta(idKegiatan, peserta, now = new Date()) {
  const nim = peserta && typeof peserta.username === 'string' ? peserta.username : '';
  const namaPeserta = peserta && typeof peserta.nama_pengguna === 'string'
    ? peserta.nama_pengguna.trim()
    : '';
  const email = peserta && typeof peserta.email === 'string' ? peserta.email.trim() : '';

  if (!/^\d{12}$/.test(nim) || namaPeserta.length < 3 || namaPeserta.length > 100 ||
      email.length > 100 || !EMAIL_PATTERN.test(email)) {
    return {
      success: false,
      statusCode: 400,
      message: 'Data akun Peserta tidak memenuhi ketentuan pendaftaran.'
    };
  }

  const db = getDatabase();
  const register = db.transaction(() => {
    const activity = db.prepare('SELECT * FROM D1 WHERE id_kegiatan = ?').get(idKegiatan);
    if (!activity) {
      return { success: false, statusCode: 404, message: 'Kegiatan tidak ditemukan.' };
    }
    if (activity.status_kegiatan !== 'Dibuka') {
      return { success: false, statusCode: 400, message: 'Kegiatan belum dibuka untuk pendaftaran.' };
    }

    const today = tanggalLokal(now);
    if (today < activity.tanggal_buka_daftar || today > activity.tanggal_tutup_daftar) {
      return { success: false, statusCode: 400, message: 'Pendaftaran berada di luar periode.' };
    }
    if (activity.sisa_kuota === 0) {
      return { success: false, statusCode: 400, message: 'Kuota kegiatan sudah habis.' };
    }

    const duplicate = db.prepare(`
      SELECT 1 FROM D2 WHERE id_kegiatan = ? AND nim = ?
    `).get(idKegiatan, nim);
    if (duplicate) {
      return { success: false, statusCode: 409, message: 'Anda sudah terdaftar pada kegiatan ini.' };
    }

    const registeredCount = db.prepare(
      'SELECT COUNT(*) AS jumlah FROM D2 WHERE id_kegiatan = ?'
    ).get(idKegiatan).jumlah;
    if (registeredCount >= activity.kuota) {
      return { success: false, statusCode: 400, message: 'Kuota kegiatan sudah habis.' };
    }

    const nextSequence = registeredCount + 1;
    const kodeRegistrasi = `REG-${idKegiatan}-${String(nextSequence).padStart(4, '0')}`;
    const sisaKuota = activity.kuota - nextSequence;

    db.prepare(`
      INSERT INTO D2 (
        kode_registrasi, id_kegiatan, nim, nama_peserta, email, tanggal_daftar
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      kodeRegistrasi,
      idKegiatan,
      nim,
      namaPeserta,
      email,
      now.toISOString()
    );
    db.prepare('UPDATE D1 SET sisa_kuota = ? WHERE id_kegiatan = ?')
      .run(sisaKuota, idKegiatan);

    return {
      success: true,
      pendaftaran: {
        kode_registrasi: kodeRegistrasi,
        id_kegiatan: idKegiatan,
        nama_kegiatan: activity.nama_kegiatan,
        tanggal_mulai: activity.tanggal_mulai,
        lokasi: activity.lokasi,
        nama_peserta: namaPeserta,
        nim,
        email,
        sisa_kuota: sisaKuota
      }
    };
  });

  return register();
}

// Proses 1.0: aliran D2 -> Panitia daftar peserta kegiatan.
function daftarPesertaKegiatan(idKegiatan) {
  const activity = getDatabase().prepare(
    'SELECT 1 FROM D1 WHERE id_kegiatan = ?'
  ).get(idKegiatan);
  if (!activity) {
    return null;
  }

  return getDatabase().prepare(`
    SELECT kode_registrasi, id_kegiatan, nim, nama_peserta, email, tanggal_daftar
    FROM D2
    WHERE id_kegiatan = ?
    ORDER BY tanggal_daftar, kode_registrasi
  `).all(idKegiatan);
}

// Proses 1.0: aliran waktu kegiatan -> D1 status Selesai setelah waktu berakhir.
function tandaiKegiatanSelesai(now = new Date()) {
  return getDatabase().prepare(`
    UPDATE D1
    SET status_kegiatan = 'Selesai'
    WHERE status_kegiatan = 'Dibuka' AND tanggal_selesai < ?
  `).run(now.toISOString()).changes;
}

module.exports = {
  ajukanKegiatan,
  daftarKegiatanDibuka,
  daftarPengajuanKetua,
  daftarSemuaKegiatan,
  daftarPeserta,
  daftarPesertaKegiatan,
  putuskanKegiatan,
  tandaiKegiatanSelesai
};
