/**
 * Single-worker background cycle: refresh `follows` for each smart account when stale.
 * Run on a schedule (see index.ts) or: `npm run sync`
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPool } from '../db.js';
import {
  ONE_TIME_BACKFILL,
  randomDelayBetweenAccounts,
  SYNC_MIN_INTERVAL_HOURS,
  SYNC_MODE,
  sleep,
} from '../config.js';
import { fetchFollowingForSmartAccount } from './fetchFollowing.js';
import { upsertFollowingSnapshot } from './upsertFollowingSnapshot.js';

/** true only when `runCycle.ts` is the process entry (not when imported from `index.ts` cron). */
function isSyncSubcommandCli(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  } catch {
    return false;
  }
}

async function needsSync(pool: ReturnType<typeof getPool>, smartId: number): Promise<boolean> {
  if (ONE_TIME_BACKFILL && isSyncSubcommandCli()) return true;
  const r = await pool.query<{ last_sync_at: Date | null }>(
    `SELECT last_sync_at FROM smart_accounts WHERE id = $1`,
    [smartId]
  );
  const t = r.rows[0]?.last_sync_at;
  if (!t) return true;
  const ageH = (Date.now() - new Date(t).getTime()) / 3_600_000;
  return ageH >= SYNC_MIN_INTERVAL_HOURS;
}

let syncInFlight = false;

/** Prevents overlapping scheduled runs if a cycle is still slow. */
export async function runSyncCycleSafe(): Promise<void> {
  if (syncInFlight) {
    console.warn('[sync] skip: previous cycle still running');
    return;
  }
  syncInFlight = true;
  try {
    await runSyncCycle();
  } finally {
    syncInFlight = false;
  }
}

export async function runSyncCycle(): Promise<void> {
  if (SYNC_MODE === 'noop') {
    console.log('[sync] SYNC_MODE=noop — skipping cycle (no fetch, no DB writes)');
    return;
  }
  if (ONE_TIME_BACKFILL && isSyncSubcommandCli()) {
    console.log('[sync] ONE_TIME_BACKFILL=1 (CLI only) — re-fetching all smart accounts');
  }

  const pool = getPool();
  const smarts = await pool.query<{ id: number; username: string }>(
    `SELECT id, username FROM smart_accounts ORDER BY id ASC`
  );

  console.log(`[sync] ${smarts.rows.length} smart accounts (single worker)`);

  for (const row of smarts.rows) {
    if (!(await needsSync(pool, row.id))) {
      console.log(`[sync] skip fresh: ${row.username}`);
      continue;
    }
    try {
      const list = await fetchFollowingForSmartAccount(row.username);
      await upsertFollowingSnapshot(pool, row.id, row.username, list);
    } catch (e) {
      console.error(`[sync] failed ${row.username}:`, e);
    }
    await sleep(randomDelayBetweenAccounts());
  }
}

// CLI: npm run sync / sync:backfill
if (isSyncSubcommandCli()) {
  runSyncCycleSafe()
    .then(() => getPool().end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
