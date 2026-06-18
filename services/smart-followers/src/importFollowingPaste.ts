/**
 * Import @handles from a plain-text paste (file) into `follows` for one smart account.
 *
 *   npx tsx src/importFollowingPaste.ts --smart=cz_binance --file=imports/cz_paste.txt
 *   npx tsx src/importFollowingPaste.ts --smart=cz_binance --file=paste.txt --merge
 *
 * --merge  = add to existing follows (use when you paste in chunks). Default replaces.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { getPool } from './db.js';
import { upsertFollowingSnapshot, type UpsertMode } from './sync/upsertFollowingSnapshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), override: true });

export function extractHandlesFromPaste(text: string): string[] {
  const re = /@([A-Za-z0-9_]{1,30})/g;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(re)) {
    const h = m[1].toLowerCase();
    if (h.length < 2) continue;
    if (!seen.has(h)) {
      seen.add(h);
      out.push(h);
    }
  }
  return out;
}

function parseArgs() {
  let smart = '';
  let file = '';
  let mode: UpsertMode = 'replace';
  for (const a of process.argv.slice(2)) {
    if (a.startsWith('--smart=')) smart = a.slice(8).trim();
    else if (a.startsWith('--file=')) file = a.slice(7).trim();
    else if (a === '--merge') mode = 'merge';
  }
  if (!smart || !file) {
    console.error('Usage: --smart=cz_binance --file=path/to/paste.txt [--merge]');
    process.exit(1);
  }
  return { smart: smart.toLowerCase().replace(/^@/, ''), file: path.resolve(process.cwd(), file), mode };
}

async function main() {
  const { smart, file, mode } = parseArgs();
  if (!fs.existsSync(file)) {
    console.error(`File not found: ${file}`);
    process.exit(1);
  }
  const text = fs.readFileSync(file, 'utf8');
  const handles = extractHandlesFromPaste(text);
  if (handles.length === 0) {
    console.error('No @handles found in file.');
    process.exit(1);
  }
  console.log(`Found ${handles.length} unique @handles. Mode: ${mode}.`);

  const pool = getPool();
  const sa = await pool.query<{ id: number }>(`SELECT id FROM smart_accounts WHERE lower(username) = lower($1)`, [smart]);
  const smartId = sa.rows[0]?.id;
  if (smartId == null) {
    console.error(`Unknown smart account: ${smart} (run npm run seed first).`);
    process.exit(1);
  }

  await upsertFollowingSnapshot(pool, smartId, smart, handles, mode);
  await pool.end();
  console.log('Done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
