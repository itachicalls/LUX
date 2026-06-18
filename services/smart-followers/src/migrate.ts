import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const sqlPath = path.join(__dirname, '..', 'migrations', '001_init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const pool = getPool();
  await pool.query(sql);
  console.log('Migration 001_init.sql applied.');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
