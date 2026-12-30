async function loadCertificates() {
  const root = document.getElementById('certificates');
  const notice = document.getElementById('notice');

  try {
    const response = await fetch('/api/sertifikat');
    if (response.redirected && new URL(response.url).pathname === '/login') {
      window.location.assign('/login');
      return;
    }
    const certificates = await response.json();
    if (!response.ok) {
      throw new Error(certificates.pesan || 'Sertifikat tidak dapat dimuat.');
    }

    if (certificates.length === 0) {
      notice.textContent = 'Belum ada sertifikat yang dapat diunduh.';
      return;
    }

    certificates.forEach((sertifikat) => {
      const sheet = document.createElement('article');
      sheet.className = 'certificate';
      const title = document.createElement('h1');
      title.textContent = 'SERTIFIKAT';
      const caption = document.createElement('p');
      caption.textContent = 'Diberikan kepada';
      const name = document.createElement('h2');
      name.textContent = sertifikat.nama_peserta;
      const description = document.createElement('p');
      description.textContent = `Atas partisipasi dalam kegiatan ${sertifikat.nama_kegiatan}.`;
      const certificateNumber = document.createElement('p');
      certificateNumber.textContent = `Nomor sertifikat: ${String(sertifikat.no_sertifikat)}`;
      const date = document.createElement('p');
      date.textContent = `Tanggal terbit: ${new Date(sertifikat.tanggal_terbit).toLocaleDateString('id-ID')}`;
      const print = document.createElement('button');
      print.className = 'no-print';
      print.textContent = 'Cetak / Simpan sebagai PDF';
      print.addEventListener('click', () => window.print());
      sheet.append(title, caption, name, description, certificateNumber, date, print);
      root.append(sheet);
    });
  } catch (error) {
    notice.textContent = error.message;
  }
}

document.getElementById('logout').addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } finally {
    window.location.assign('/login');
  }
});

loadCertificates();
