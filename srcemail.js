const nodemailer = require('nodemailer');

function smtpTersedia() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

async function kirimBuktiPendaftaran(pendaftaran) {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER && process.env.SMTP_PASSWORD
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD
        }
      : undefined
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: pendaftaran.email,
    subject: `Bukti pendaftaran ${pendaftaran.nama_kegiatan}`,
    text: [
      `Halo ${pendaftaran.nama_peserta},`,
      '',
      `Pendaftaran kegiatan ${pendaftaran.nama_kegiatan} berhasil.`,
      `Kode registrasi: ${pendaftaran.kode_registrasi}`,
      `Tanggal kegiatan: ${pendaftaran.tanggal_mulai}`,
      `Lokasi: ${pendaftaran.lokasi}`
    ].join('\n')
  });
}

module.exports = { kirimBuktiPendaftaran, smtpTersedia };
