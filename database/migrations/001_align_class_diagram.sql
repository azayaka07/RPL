-- SPKOM v1.1: align persisted attributes with the class diagram.
-- Run once on an existing D1 database. New databases should run schema.sql.
PRAGMA foreign_keys = ON;

ALTER TABLE pengguna ADD COLUMN nama_pengguna TEXT NOT NULL DEFAULT '';
ALTER TABLE pengguna ADD COLUMN email TEXT NOT NULL DEFAULT '';

ALTER TABLE sertifikat ADD COLUMN tanggal_terbit TEXT NOT NULL DEFAULT '';
UPDATE sertifikat
SET tanggal_terbit = created_at
WHERE tanggal_terbit = '';

CREATE TABLE IF NOT EXISTS laporan_kegiatan (
  id_laporan           TEXT PRIMARY KEY,
  id_kegiatan          TEXT NOT NULL UNIQUE REFERENCES kegiatan(id_kegiatan),
  tanggal_disusun      TEXT NOT NULL DEFAULT (datetime('now')),
  jumlah_hadir         INTEGER NOT NULL DEFAULT 0,
  persentase_kehadiran REAL NOT NULL DEFAULT 0,
  status_pengesahan    TEXT NOT NULL DEFAULT 'Belum'
                       CHECK (status_pengesahan IN ('Belum','Sah','Ditolak'))
);
