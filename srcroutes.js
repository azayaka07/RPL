const path = require('node:path');
const express = require('express');
const {
  ajukanAkunPeran,
  buatAkunPeserta,
  cekPeran,
  daftarPermohonanAkun,
  loginPengguna,
  pathBeranda,
  putuskanPermohonanAkun,
  setSessionPengguna
} = require('./srcproses4_autentikasi');
const {
  ajukanKegiatan,
  daftarKegiatanDibuka,
  daftarPengajuanKetua,
  daftarSemuaKegiatan,
  daftarPeserta,
  daftarPesertaKegiatan,
  putuskanKegiatan
} = require('./srcproses1_pendaftaran');
const {
  catatPresensi,
  daftarKehadiranKegiatan,
  rekapKehadiran,
  verifikasiKehadiran
} = require('./srcproses2_kehadiran');
const {
  daftarSertifikatPeserta,
  putuskanLaporan,
  susunLaporan
} = require('./srcproses3_pelaporan');
const { kirimBuktiPendaftaran, smtpTersedia } = require('./srcemail');

const ALL_ROLES = ['Peserta', 'Panitia', 'Ketua', 'Pembina'];

function kirimHasilGagal(res, result) {
  return res.status(result.statusCode).json({ pesan: result.message });
}

function kirimHalaman(res, file) {
  return res.sendFile(path.join(__dirname, 'public', file));
}

function createRouter() {
  const router = express.Router();

  router.get('/', (req, res) => {
    if (!req.session || !req.session.id_pengguna) {
      return res.redirect('/login');
    }
    return res.redirect(pathBeranda(req.session.peran));
  });

  router.get('/login', (req, res) => {
    if (req.session && req.session.id_pengguna) {
      return res.redirect(pathBeranda(req.session.peran));
    }
    return kirimHalaman(res, 'login.html');
  });

  router.get('/buat-akun', (req, res) => {
    if (req.session && req.session.id_pengguna) {
      return res.redirect(pathBeranda(req.session.peran));
    }
    return kirimHalaman(res, 'buat-akun.html');
  });

  router.post('/api/auth/register', (req, res) => {
    const result = buatAkunPeserta(req.body || {});
    if (!result.success) {
      return res.status(400).json({ pesan: result.errors.join(' ') });
    }
    return res.status(201).json({
      pesan: 'Akun Peserta berhasil dibuat. Silakan masuk.',
      redirect: '/login'
    });
  });

  router.post('/api/auth/request-role', (req, res) => {
    const result = ajukanAkunPeran(req.body || {});
    if (!result.success) {
      return res.status(400).json({ pesan: result.errors.join(' ') });
    }
    return res.status(202).json({
      pesan: 'Permohonan akun berhasil dikirim dan menunggu persetujuan Ketua.'
    });
  });

  router.post('/api/auth/login', (req, res, next) => {
    const result = loginPengguna(req.body && req.body.username, req.body && req.body.kata_sandi);
    if (!result.success) {
      return res.status(401).json({ pesan: result.message });
    }

    req.session.regenerate((error) => {
      if (error) {
        return next(error);
      }
      setSessionPengguna(req.session, result.user);
      return req.session.save((saveError) => {
        if (saveError) {
          return next(saveError);
        }
        return res.json({
          pesan: 'Login berhasil.',
          peran: result.user.peran,
          redirect: pathBeranda(result.user.peran)
        });
      });
    });
  });

  router.post('/api/auth/logout', (req, res, next) => {
    if (!req.session) {
      return res.json({ pesan: 'Anda telah keluar.', redirect: '/login' });
    }

    req.session.destroy((error) => {
      if (error) {
        return next(error);
      }
      res.clearCookie('spkom.sid');
      return res.json({ pesan: 'Anda telah keluar.', redirect: '/login' });
    });
  });

  router.get('/api/auth/session', cekPeran(ALL_ROLES), (req, res) => {
    res.json({
      id_pengguna: req.session.id_pengguna,
      username: req.session.username,
      nama_pengguna: req.session.nama_pengguna,
      email: req.session.email,
      peran: req.session.peran
    });
  });

  router.get('/peserta', cekPeran(['Peserta']), (req, res) => kirimHalaman(res, 'dashboard.html'));
  router.get('/panitia', cekPeran(['Panitia']), (req, res) => kirimHalaman(res, 'dashboard.html'));
  router.get('/ketua', cekPeran(['Ketua']), (req, res) => kirimHalaman(res, 'dashboard.html'));
  router.get('/pembina', cekPeran(['Pembina']), (req, res) => kirimHalaman(res, 'dashboard.html'));
  router.get('/sertifikat', cekPeran(['Peserta']), (req, res) => kirimHalaman(res, 'sertifikat.html'));

  router.get('/api/kegiatan', cekPeran(['Peserta']), (req, res) => {
    res.json(daftarKegiatanDibuka());
  });

  router.get('/api/panitia/kegiatan', cekPeran(['Panitia']), (req, res) => {
    res.json(daftarSemuaKegiatan());
  });

  router.post('/api/kegiatan', cekPeran(['Panitia']), (req, res) => {
    const result = ajukanKegiatan(req.body || {});
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.status(201).json({
      pesan: 'Pengajuan kegiatan berhasil dikirim kepada Ketua.',
      kegiatan: result.kegiatan
    });
  });

  router.get('/api/pengajuan', cekPeran(['Ketua']), (req, res) => {
    res.json(daftarPengajuanKetua());
  });

  router.get('/api/akun/permohonan', cekPeran(['Ketua']), (req, res) => {
    res.json(daftarPermohonanAkun());
  });

  router.patch('/api/akun/permohonan/:id/keputusan', cekPeran(['Ketua']), (req, res) => {
    const result = putuskanPermohonanAkun(
      req.params.id,
      req.body && req.body.keputusan
    );
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.json({
      pesan: req.body.keputusan === 'Setuju'
        ? `Akun ${result.peran} berhasil disetujui.`
        : 'Permohonan akun berhasil ditolak.',
      peran: result.peran
    });
  });

  router.patch('/api/pengajuan/:id/keputusan', cekPeran(['Ketua']), (req, res) => {
    const result = putuskanKegiatan(req.params.id, req.body && req.body.keputusan);
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.json({ pesan: 'Keputusan kegiatan berhasil disimpan.', kegiatan: result.kegiatan });
  });

  router.post('/api/kegiatan/:id/pendaftaran', cekPeran(['Peserta']), async (req, res) => {
    const result = daftarPeserta(req.params.id, req.session);
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }

    let pesanEmail = 'Bukti pendaftaran tersedia di halaman ini.';
    if (smtpTersedia()) {
      try {
        await kirimBuktiPendaftaran(result.pendaftaran);
        pesanEmail = 'Bukti pendaftaran juga dikirim ke email akun Anda.';
      } catch {
        console.error('Pengiriman email bukti pendaftaran gagal.');
        pesanEmail = 'Pendaftaran berhasil, tetapi email bukti gagal dikirim. Simpan kode registrasi Anda.';
      }
    } else {
      console.info('Bukti pendaftaran email tidak dikirim karena SMTP tidak dikonfigurasi.');
    }

    return res.status(201).json({
      pesan: 'Pendaftaran kegiatan berhasil. ' + pesanEmail,
      pendaftaran: result.pendaftaran
    });
  });

  router.get('/api/kegiatan/:id/peserta', cekPeran(['Panitia']), (req, res) => {
    const participants = daftarPesertaKegiatan(req.params.id);
    if (!participants) {
      return res.status(404).json({ pesan: 'Kegiatan tidak ditemukan.' });
    }
    return res.json(participants);
  });

  router.post('/api/presensi', cekPeran(['Peserta']), (req, res) => {
    const result = catatPresensi(req.body || {}, req.session);
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.status(201).json({ pesan: 'Presensi berhasil dicatat.', kehadiran: result.kehadiran });
  });

  router.get('/api/kegiatan/:id/kehadiran', cekPeran(['Panitia']), (req, res) => {
    const attendance = daftarKehadiranKegiatan(req.params.id);
    if (!attendance) {
      return res.status(404).json({ pesan: 'Kegiatan tidak ditemukan.' });
    }
    return res.json(attendance);
  });

  router.patch('/api/kehadiran/:id/verifikasi', cekPeran(['Panitia']), (req, res) => {
    const result = verifikasiKehadiran(req.params.id, req.body && req.body.keputusan);
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.json({ pesan: 'Verifikasi kehadiran berhasil disimpan.', kehadiran: result.kehadiran });
  });

  router.get('/api/kegiatan/:id/rekap', cekPeran(['Panitia']), (req, res) => {
    const result = rekapKehadiran(req.params.id);
    if (!result) {
      return res.status(404).json({ pesan: 'Kegiatan tidak ditemukan.' });
    }
    return res.json(result);
  });

  router.get('/api/laporan', cekPeran(['Pembina']), (req, res) => {
    res.json(susunLaporan());
  });

  router.patch('/api/laporan/:id/keputusan', cekPeran(['Pembina']), (req, res) => {
    const result = putuskanLaporan(
      req.params.id,
      req.body && req.body.keputusan,
      req.session.id_pengguna
    );
    if (!result.success) {
      return kirimHasilGagal(res, result);
    }
    return res.json({ pesan: 'Keputusan laporan berhasil disimpan.', pengesahan: result.pengesahan });
  });

  router.get('/api/sertifikat', cekPeran(['Peserta']), (req, res) => {
    res.json(daftarSertifikatPeserta(req.session.username));
  });

  return router;
}

module.exports = createRouter;
