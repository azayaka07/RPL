const { getDatabase } = require('./srcdb');

// Proses 3.0 helper: memeriksa aliran tanggal kegiatan D3 -> laporan.
function waktuSudahLewat(waktu, now) {
  return new Date(waktu).getTime() < now.getTime();
}

// Proses 3.0: aliran D3 -> 3.0 laporan Pembina; D3 dibaca tanpa mengubahnya.
function susunLaporan(now = new Date()) {
  const rows = getDatabase().prepare(`
    SELECT id_kegiatan, nama_kegiatan, tanggal_mulai, nim,
           nama_peserta, waktu_presensi, status_verifikasi
    FROM D3
    ORDER BY tanggal_mulai, id_kegiatan, waktu_presensi, nim
  `).all();
  const reports = new Map();

  for (const row of rows) {
    if (!waktuSudahLewat(row.tanggal_mulai, now)) {
      continue;
    }

    if (!reports.has(row.id_kegiatan)) {
      reports.set(row.id_kegiatan, {
        id_kegiatan: row.id_kegiatan,
        nama_kegiatan: row.nama_kegiatan,
        tanggal: row.tanggal_mulai,
        jumlah_hadir: 0,
        daftar_hadir: []
      });
    }

    if (row.status_verifikasi === 'Terverifikasi') {
      const report = reports.get(row.id_kegiatan);
      report.jumlah_hadir += 1;
      report.daftar_hadir.push({
        nim: row.nim,
        nama_peserta: row.nama_peserta,
        waktu_presensi: row.waktu_presensi
      });
    }
  }

  const decisions = getDatabase().prepare(`
    SELECT id_kegiatan, status_pengesahan, tanggal_pengesahan
    FROM D5
  `).all();
  const decisionsByActivity = new Map(
    decisions.map((decision) => [decision.id_kegiatan, decision])
  );

  return Array.from(reports.values()).map((report) => ({
    ...report,
    pengesahan: decisionsByActivity.get(report.id_kegiatan) || null
  }));
}

// Proses 3.0: aliran Pembina -> 3.0 keputusan; 3.0 membaca D3 dan menyimpan
// keputusan terpisah di D5 agar D3 tetap hanya dibaca.
function putuskanLaporan(idKegiatan, keputusan, idPengesah, now = new Date()) {
  if (!['Sah', 'Ditolak'].includes(keputusan)) {
    return {
      success: false,
      statusCode: 400,
      message: 'Keputusan laporan harus Sah atau Ditolak.'
    };
  }
  if (typeof idPengesah !== 'string' || !idPengesah) {
    return { success: false, statusCode: 400, message: 'Identitas Pembina tidak valid.' };
  }

  const db = getDatabase();
  const saveDecision = db.transaction(() => {
    const report = db.prepare(`
      SELECT id_kegiatan, tanggal_mulai
      FROM D3
      WHERE id_kegiatan = ?
      LIMIT 1
    `).get(idKegiatan);
    if (!report || !waktuSudahLewat(report.tanggal_mulai, now)) {
      return {
        success: false,
        statusCode: 404,
        message: 'Laporan kegiatan yang telah selesai tidak ditemukan.'
      };
    }

    const timestamp = now.toISOString();
    db.prepare(`
      INSERT INTO D5 (id_kegiatan, status_pengesahan, tanggal_pengesahan, id_pengesah)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id_kegiatan) DO UPDATE SET
        status_pengesahan = excluded.status_pengesahan,
        tanggal_pengesahan = excluded.tanggal_pengesahan,
        id_pengesah = excluded.id_pengesah
    `).run(idKegiatan, keputusan, timestamp, idPengesah);

    return {
      success: true,
      pengesahan: {
        id_kegiatan: idKegiatan,
        status_pengesahan: keputusan,
        tanggal_pengesahan: timestamp
      }
    };
  });

  return saveDecision();
}

// Proses 3.0: aliran D3/D5 -> Peserta sertifikat milik sendiri.
function daftarSertifikatPeserta(nim) {
  if (typeof nim !== 'string' || !/^\d{12}$/.test(nim)) {
    return [];
  }

  const rows = getDatabase().prepare(`
    SELECT D3.id_kegiatan, D3.nama_kegiatan, D3.tanggal_mulai,
           D3.nim, D3.nama_peserta, D5.tanggal_pengesahan
    FROM D3
    JOIN D5 ON D5.id_kegiatan = D3.id_kegiatan
    WHERE D3.nim = ?
      AND D3.status_verifikasi = 'Terverifikasi'
      AND D5.status_pengesahan = 'Sah'
    ORDER BY D3.tanggal_mulai DESC, D3.id_kegiatan
  `).all(nim);

  return rows.map((row) => ({
    ...row,
    no_sertifikat: `SERT-${row.id_kegiatan}-${row.nim}`
  }));
}

module.exports = {
  daftarSertifikatPeserta,
  putuskanLaporan,
  susunLaporan
};
