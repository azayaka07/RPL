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
      return;
    }
    tampilkanPesan(result.pesan, true);
    window.location.assign(result.redirect);
  } catch {
    tampilkanPesan('Tidak dapat terhubung ke server. Coba lagi.', false);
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
  registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    kirimForm(registerForm, '/api/auth/register');
  });
}
