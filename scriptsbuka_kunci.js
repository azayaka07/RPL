require('dotenv').config();

const { closeDatabase, initializeDatabase, getDatabase } = require('./srcdb');

const username = process.argv[2];

if (!username) {
  console.error('Gunakan: node scriptsbuka_kunci.js <username>');
  process.exitCode = 1;
} else {
  try {
    initializeDatabase();
    const result = getDatabase().prepare(`
      UPDATE D4
      SET status_akun = 'Aktif', gagal_login = 0
      WHERE username = ? AND status_akun = 'Terkunci'
    `).run(username);

    if (result.changes === 0) {
      console.error('Akun tidak ditemukan atau tidak dalam keadaan terkunci.');
      process.exitCode = 1;
    } else {
      console.log(`Akun ${username} berhasil dibuka.`);
    }
  } catch (error) {
    console.error(`Pembukaan akun gagal: ${error.message}`);
    process.exitCode = 1;
  } finally {
    closeDatabase();
  }
}
