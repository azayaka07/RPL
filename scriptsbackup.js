require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const {
  closeDatabase,
  getDatabase,
  initializeDatabase
} = require('./srcdb');

async function createBackup() {
  const configuredPath = process.env.DB_PATH || './data/spkom.sqlite';
  if (configuredPath === ':memory:') {
    throw new Error('Database :memory: tidak dapat dicadangkan.');
  }

  const sourcePath = path.resolve(process.cwd(), configuredPath);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`File database tidak ditemukan: ${sourcePath}`);
  }

  const backupDirectory = path.resolve(process.cwd(), process.env.BACKUP_DIR || './backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDirectory, `spkom-${timestamp}.sqlite`);

  initializeDatabase();
  await getDatabase().backup(backupPath);
  return backupPath;
}

createBackup()
  .then((backupPath) => {
    console.log(`Cadangan database dibuat: ${backupPath}`);
  })
  .catch((error) => {
    console.error(`Pencadangan database gagal: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    closeDatabase();
  });
