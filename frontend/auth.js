function tampilkanPesan(teks, berhasil) {
  const pesan = document.getElementById('pesan');
  pesan.textContent = teks;
  pesan.classList.toggle('success', berhasil);
}

async function kirimForm(form, endpoint) {
  const data = Object.fromEntries(new FormData(form).entries());

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await response.json();

    if (!response.ok) {
      tampilkanPesan(result.pesan || 'Permintaan tidak dapat diproses.', false);
      if (typeof showToast === 'function') showToast(result.pesan || 'Permintaan tidak dapat diproses.', 'error');
      return;
    }
    tampilkanPesan(result.pesan, true);
    if (typeof showToast === 'function') showToast(result.pesan || 'Berhasil.');
    if (result.redirect) {
      window.location.assign(result.redirect);
    }
  } catch {
    tampilkanPesan('Tidak dapat terhubung ke server. Coba lagi.', false);
    if (typeof showToast === 'function') showToast('Tidak dapat terhubung ke server. Coba lagi.', 'error');
  }
}

const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    kirimForm(loginForm, '/api/auth/login');
  });
}

const registerForm = document.getElementById('register-form');
if (registerForm) {
  const roleSelect = document.getElementById('peran');
  const identifier = document.getElementById('identifier');
  const identifierLabel = document.getElementById('identifier-label');
  const submitButton = document.getElementById('register-submit');

  function updateRegistrationFields() {
    const isParticipant = roleSelect.value === 'Peserta';
    identifier.name = isParticipant ? 'nim' : 'username';
    identifierLabel.textContent = isParticipant ? 'NIM (12 digit)' : 'Username';
    identifier.placeholder = isParticipant ? 'Contoh: 123456789012' : 'Buat username untuk login';
    identifier.inputMode = isParticipant ? 'numeric' : 'text';
    if (isParticipant) {
      identifier.pattern = '[0-9]{12}';
    } else {
      identifier.removeAttribute('pattern');
    }
    identifier.minLength = isParticipant ? 12 : 3;
    identifier.maxLength = isParticipant ? 12 : 30;
    submitButton.firstChild.textContent = isParticipant
      ? 'Buat akun '
      : 'Ajukan akun ';
  }

  roleSelect.addEventListener('change', updateRegistrationFields);
  updateRegistrationFields();

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const isParticipant = roleSelect.value === 'Peserta';
    kirimForm(
      registerForm,
      isParticipant ? '/api/auth/register' : '/api/auth/request-role'
    );
  });
}
