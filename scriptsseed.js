require('dotenv').config();

const {
  closeDatabase,
  initializeDatabase,
  seedDefaultUsers
} = require('./srcdb');

try {
  initializeDatabase();
  seedDefaultUsers();
  console.log('Database SPKOM siap dan akun seed tersedia.');
} catch (error) {
  console.error(`Seed database gagal: ${error.message}`);
  process.exitCode = 1;
} finally {
  closeDatabase();
}
