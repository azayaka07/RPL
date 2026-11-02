const dashboard = document.getElementById('dashboard');
const notice = document.getElementById('notice');

function showNotice(message, success = false) {
  notice.textContent = message || '';
  notice.classList.toggle('success', success);
}

async function api(url, method = 'GET', body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  if (response.redirected && new URL(response.url).pathname === '/login') {
    window.location.assign('/login');
    throw new Error('Silakan masuk kembali.');
  }

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.pesan || 'Permintaan tidak dapat diproses.');
  }
  return result;
}

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined && text !== null) {
    item.textContent = text;
  }
  if (className) {
    item.className = className;
  }
  return item;
}

function addField(form, labelText, name, type, attributes = {}) {
  const wrapper = element('div', undefined, 'field');
  const label = element('label', labelText);
  const input = document.createElement('input');
  input.name = name;
  input.type = type;
  input.required = true;
  Object.entries(attributes).forEach(([key, value]) => {
    input[key] = value;
  });
  label.htmlFor = `field-${name}`;
  input.id = `field-${name}`;
  wrapper.append(label, input);
  form.append(wrapper);
  return input;
}

function addButton(container, text, onClick, secondary = false) {
  const button = element('button', text, secondary ? 'button-secondary' : '');
  button.type = 'button';
  button.addEventListener('click', onClick);
  container.append(button);
  return button;
}

function addSection(title, description) {
  const section = element('section', undefined, 'panel');
  section.append(element('h2', title));
  if (description) {
    section.append(element('p', description, 'muted'));
  }
  dashboard.append(section);
  return section;
}

function addPageHeading(title, description) {
  const heading = element('header', undefined, 'page-heading');
  heading.append(
    element('h1', title),
    element('p', description)
  );
  dashboard.append(heading);
}

function localDateTimeValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function displayDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('id-ID');
}

async function renderPeserta(user) {
  dashboard.replaceChildren();
  addPageHeading('Beranda Peserta', 'Temukan kegiatan kampus dan catat kehadiranmu.');
  const identity = addSection('Data Peserta', 'Data ini diambil dari akun login dan tidak dapat diubah pada formulir kegiatan.');
  const accountForm = document.createElement('div');
  accountForm.className = 'form-grid';
  [
    ['NIM', 'nim', user.username],
    ['Nama', 'nama_peserta', user.nama_pengguna],
    ['Email', 'email', user.email]
  ].forEach(([label, name, value]) => {
    const input = addField(accountForm, label, name, 'text');
    input.value = value;
    input.readOnly = true;
  });
  identity.append(accountForm);

  const section = addSection('Kegiatan dibuka', 'Pilih kegiatan untuk melihat rincian dan mendaftar.');
  const list = element('div', undefined, 'card-list');
  section.append(list);

  const attendanceSection = addSection('Presensi', 'Masukkan kode registrasi yang tercantum pada bukti pendaftaran.');
  const attendanceForm = document.createElement('form');
  attendanceForm.className = 'form-grid';
  const activitySelect = document.createElement('select');
  activitySelect.name = 'id_kegiatan';
  activitySelect.required = true;
  const activityLabel = element('label', 'Kegiatan');
  activityLabel.htmlFor = 'attendance-activity';
  activitySelect.id = 'attendance-activity';
  const codeInput = addField(attendanceForm, 'Kode registrasi', 'kode_registrasi', 'text');
  const timeInput = addField(attendanceForm, 'Waktu presensi', 'waktu', 'datetime-local');
  timeInput.value = localDateTimeValue(new Date());
  const selectWrapper = element('div', undefined, 'field');
  selectWrapper.append(activityLabel, activitySelect);
  attendanceForm.prepend(selectWrapper);
  const submitAttendance = element('button', 'Catat presensi');
  submitAttendance.type = 'submit';
  attendanceForm.append(submitAttendance);
  attendanceSection.append(attendanceForm);

  const activities = await api('/api/kegiatan');
  if (activities.length === 0) {
    list.append(element('p', 'Belum ada kegiatan yang dibuka.'));
  }

  for (const activity of activities) {
    const card = element('article', undefined, 'item-card');
    card.append(
      element('h3', activity.nama_kegiatan),
      element('p', `${displayDate(activity.tanggal_mulai)} · ${activity.lokasi}`),
      element('p', `Sisa kuota: ${activity.sisa_kuota} dari ${activity.kuota}`)
    );
    const option = element('option', `${activity.nama_kegiatan} (${activity.id_kegiatan})`);
    option.value = activity.id_kegiatan;
    activitySelect.append(option);
    addButton(card, 'Daftar kegiatan', async () => {
      try {
        const result = await api(`/api/kegiatan/${encodeURIComponent(activity.id_kegiatan)}/pendaftaran`, 'POST', {});
        showNotice(`${result.pesan} Kode registrasi: ${result.pendaftaran.kode_registrasi}`, true);
        await renderPeserta(user);
      } catch (error) {
        showNotice(error.message);
      }
    });
    list.append(card);
  }

  attendanceForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const result = await api('/api/presensi', 'POST', Object.fromEntries(new FormData(attendanceForm)));
      showNotice(`${result.pesan} Status: ${result.kehadiran.status_verifikasi}.`, true);
      attendanceForm.reset();
      timeInput.value = localDateTimeValue(new Date());
    } catch (error) {
      showNotice(error.message);
    }
  });

  const certificates = addSection('Sertifikat', 'Sertifikat yang telah disahkan dapat dilihat dan dicetak.');
  const link = element('a', 'Buka sertifikat saya');
  link.href = '/sertifikat';
  certificates.append(link);
}

async function renderPanitia() {
  dashboard.replaceChildren();
  addPageHeading('Ruang Panitia', 'Ajukan kegiatan, pantau peserta, dan verifikasi kehadiran.');
  const proposal = addSection('Ajukan kegiatan', 'Tanggal selesai harus sama dengan tanggal mulai sesuai ketentuan sistem.');
  const form = document.createElement('form');
  form.className = 'form-grid';
  const start = addField(form, 'Tanggal dan waktu kegiatan', 'tanggal_mulai', 'datetime-local');
  const finish = addField(form, 'Tanggal dan waktu selesai', 'tanggal_selesai', 'datetime-local');
  const registrationOpen = addField(form, 'Tanggal buka pendaftaran', 'tanggal_buka_daftar', 'date');
  const registrationClose = addField(form, 'Tanggal tutup pendaftaran', 'tanggal_tutup_daftar', 'date');
  start.addEventListener('change', () => { finish.value = start.value; });
  registrationOpen.addEventListener('change', () => { registrationClose.value = registrationOpen.value; });
  addField(form, 'Nama kegiatan (5–100 karakter)', 'nama_kegiatan', 'text', { minLength: 5, maxLength: 100 });
  addField(form, 'Lokasi (3–100 karakter)', 'lokasi', 'text', { minLength: 3, maxLength: 100 });
  addField(form, 'Kuota (1–1000 peserta)', 'kuota', 'number', { min: 1, max: 1000, step: 1 });
  const submit = element('button', 'Kirim pengajuan');
  submit.type = 'submit';
  form.append(submit);
  proposal.append(form);

  const activitiesSection = addSection('Kegiatan dan pengelolaan');
  const list = element('div', undefined, 'card-list');
  activitiesSection.append(list);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const result = await api('/api/kegiatan', 'POST', Object.fromEntries(new FormData(form)));
      showNotice(result.pesan, true);
      form.reset();
      await loadActivities();
    } catch (error) {
      showNotice(error.message);
    }
  });

  async function loadActivities() {
    list.replaceChildren();
    const activities = await api('/api/panitia/kegiatan');
    if (activities.length === 0) {
      list.append(element('p', 'Belum ada kegiatan.'));
    }
    for (const activity of activities) {
      const card = element('article', undefined, 'item-card');
      card.append(
        element('h3', activity.nama_kegiatan),
        element('p', `${activity.id_kegiatan} · ${activity.status_kegiatan}`),
        element('p', `${displayDate(activity.tanggal_mulai)} · ${activity.lokasi}`),
        element('p', `Pendaftar tersisa: ${activity.sisa_kuota} dari ${activity.kuota}`)
      );
      const details = element('div', undefined, 'detail-list');
      addButton(card, 'Daftar peserta', async () => {
        try {
          details.replaceChildren(element('h4', 'Daftar peserta'));
          const participants = await api(`/api/kegiatan/${encodeURIComponent(activity.id_kegiatan)}/peserta`);
          if (participants.length === 0) {
            details.append(element('p', 'Belum ada peserta terdaftar.'));
          }
          participants.forEach((participant) => {
            details.append(element('p', `${participant.nama_peserta} · ${participant.nim} · ${participant.email}`));
          });
        } catch (error) {
          showNotice(error.message);
        }
      }, true);
      addButton(card, 'Kehadiran dan rekap', async () => {
        try {
          details.replaceChildren(element('h4', 'Kehadiran'));
          const [attendance, recap] = await Promise.all([
            api(`/api/kegiatan/${encodeURIComponent(activity.id_kegiatan)}/kehadiran`),
            api(`/api/kegiatan/${encodeURIComponent(activity.id_kegiatan)}/rekap`)
          ]);
          details.append(element('p', `Hadir terverifikasi: ${recap.jumlah_hadir} dari ${recap.jumlah_terdaftar} (${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(recap.persentase_kehadiran)}%)`));
          if (attendance.length === 0) {
            details.append(element('p', 'Belum ada data kehadiran.'));
          }
          attendance.forEach((record) => {
            const row = element('div', undefined, 'attendance-row');
            row.append(element('span', `${record.nama_peserta} · ${record.nim} · ${record.status_verifikasi}`));
            if (record.status_verifikasi === 'Menunggu') {
              addButton(row, 'Valid', () => verify(record.id_kehadiran, 'Valid'), true);
              addButton(row, 'Tolak', () => verify(record.id_kehadiran, 'Tidak valid'), true);
            } else {
              addButton(row, 'Ubah: valid', () => verify(record.id_kehadiran, 'Valid'), true);
              addButton(row, 'Ubah: tolak', () => verify(record.id_kehadiran, 'Tidak valid'), true);
            }
            details.append(row);
          });
        } catch (error) {
          showNotice(error.message);
        }
      }, true);
      card.append(details);
      list.append(card);
    }
  }

  async function verify(idKehadiran, keputusan) {
    try {
      await api(`/api/kehadiran/${encodeURIComponent(idKehadiran)}/verifikasi`, 'PATCH', { keputusan });
      showNotice('Verifikasi kehadiran berhasil disimpan.', true);
      await loadActivities();
    } catch (error) {
      showNotice(error.message);
    }
  }

  await loadActivities();
}

async function renderKetua() {
  dashboard.replaceChildren();
  addPageHeading('Ruang Ketua', 'Tinjau permohonan akun dan pengajuan kegiatan.');
  const accountSection = addSection(
    'Permohonan akun',
    'Setujui akun Panitia, Ketua, atau Pembina hanya jika identitas pemohon sudah dipastikan.'
  );
  const accountList = element('div', undefined, 'card-list');
  accountSection.append(accountList);
  const applications = await api('/api/akun/permohonan');

  if (applications.length === 0) {
    accountList.append(element('p', 'Tidak ada permohonan akun yang menunggu keputusan.'));
  }
  for (const application of applications) {
    const card = element('article', undefined, 'item-card');
    card.append(
      element('h3', `${application.nama_pengguna} · ${application.peran}`),
      element('p', `Username: ${application.username}`),
      element('p', application.email),
      element('p', `Diajukan ${displayDate(application.tanggal_pengajuan)}`)
    );
    addButton(card, 'Setujui akun', () => decideAccount(application.id_permohonan, 'Setuju'));
    addButton(card, 'Tolak', () => decideAccount(application.id_permohonan, 'Tolak'), true);
    accountList.append(card);
  }

  const section = addSection('Pengajuan kegiatan', 'Setujui kegiatan untuk membuka pendaftaran atau tolak pengajuan.');
  const list = element('div', undefined, 'card-list');
  section.append(list);
  const proposals = await api('/api/pengajuan');

  if (proposals.length === 0) {
    list.append(element('p', 'Tidak ada pengajuan yang menunggu keputusan.'));
  }
  for (const proposal of proposals) {
    const card = element('article', undefined, 'item-card');
    card.append(
      element('h3', proposal.nama_kegiatan),
      element('p', `${proposal.id_kegiatan} · ${displayDate(proposal.tanggal_mulai)}`),
      element('p', `${proposal.lokasi} · Kuota ${proposal.kuota}`)
    );
    addButton(card, 'Setujui', () => decide(proposal.id_kegiatan, 'Setuju'));
    addButton(card, 'Tolak', () => decide(proposal.id_kegiatan, 'Ditolak'), true);
    list.append(card);
  }

  async function decide(id, keputusan) {
    try {
      const result = await api(`/api/pengajuan/${encodeURIComponent(id)}/keputusan`, 'PATCH', { keputusan });
      showNotice(result.pesan, true);
      await renderKetua();
    } catch (error) {
      showNotice(error.message);
    }
  }

  async function decideAccount(id, keputusan) {
    try {
      const result = await api(
        `/api/akun/permohonan/${encodeURIComponent(id)}/keputusan`,
        'PATCH',
        { keputusan }
      );
      showNotice(result.pesan, true);
      await renderKetua();
    } catch (error) {
      showNotice(error.message);
    }
  }
}

async function renderPembina() {
  dashboard.replaceChildren();
  addPageHeading('Ruang Pembina', 'Periksa laporan kegiatan dan keputusan pengesahannya.');
  const section = addSection('Laporan kegiatan selesai', 'Laporan hanya menampilkan data kehadiran terverifikasi.');
  const list = element('div', undefined, 'card-list');
  section.append(list);
  const reports = await api('/api/laporan');

  if (reports.length === 0) {
    list.append(element('p', 'Belum ada laporan kegiatan yang selesai.'));
  }
  for (const report of reports) {
    const card = element('article', undefined, 'item-card');
    card.append(
      element('h3', report.nama_kegiatan),
      element('p', `${report.id_kegiatan} · ${displayDate(report.tanggal)}`),
      element('p', `Jumlah hadir: ${report.jumlah_hadir}`),
      element('h4', 'Daftar hadir')
    );
    if (report.daftar_hadir.length === 0) {
      card.append(element('p', 'Belum ada kehadiran yang terverifikasi.'));
    }
    report.daftar_hadir.forEach((attendee) => {
      card.append(element('p', `${attendee.nama_peserta} · ${attendee.nim}`));
    });
    if (report.pengesahan) {
      card.append(element(
        'p',
        `Status pengesahan: ${report.pengesahan.status_pengesahan} (${displayDate(report.pengesahan.tanggal_pengesahan)})`
      ));
      if (report.pengesahan.status_pengesahan === 'Ditolak') {
        card.append(element('p', 'Minta Panitia memperbaiki data kehadiran, lalu periksa kembali laporan.'));
      }
    }
    addButton(card, 'Sahkan laporan', () => decide(report.id_kegiatan, 'Sah'));
    addButton(card, 'Tolak laporan', () => decide(report.id_kegiatan, 'Ditolak'), true);
    list.append(card);
  }

  async function decide(id, keputusan) {
    try {
      const result = await api(`/api/laporan/${encodeURIComponent(id)}/keputusan`, 'PATCH', { keputusan });
      showNotice(result.pesan, true);
      await renderPembina();
    } catch (error) {
      showNotice(error.message);
    }
  }
}

async function start() {
  try {
    const user = await api('/api/auth/session');
    document.getElementById('identity').textContent = `${user.nama_pengguna} · ${user.peran}`;
    document.getElementById('logout').addEventListener('click', async () => {
      try {
        await api('/api/auth/logout', 'POST');
      } finally {
        window.location.assign('/login');
      }
    });

    const renderByRole = {
      Peserta: renderPeserta,
      Panitia: renderPanitia,
      Ketua: renderKetua,
      Pembina: renderPembina
    };
    await renderByRole[user.peran](user);
  } catch (error) {
    showNotice(error.message);
  }
}

start();
