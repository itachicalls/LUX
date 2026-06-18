/**
 * Data paths:
 * - **Manual (recommended for X):** you copy who each smart account follows, then
 *   `npm run import:paste` — no browser automation. Big lists are often partial in the X UI.
 * - **Optional Playwright sync:** set `SYNC_MODE=sync` + `PLAYWRIGHT_STORAGE_STATE` and use
 *   `npm run sync` / `sync:backfill` (rate-limited; X may block automation).
 * - **Default `SYNC_MODE=noop`:** no scheduled browser runs; only the read API + paste imports.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Local `services/smart-followers/.env` should win over a global `DATABASE_URL` in the shell.
dotenv.config({ path: path.join(__dirname, '..', '.env'), override: true });

/** Same Postgres as docker-compose `postgres` by default */
export const DATABASE_URL =
  process.env.DATABASE_URL?.trim() || 'postgresql://lux:luxpass@localhost:5432/lux_engine';

export const API_PORT = Number(process.env.PORT || process.env.SMART_INTEL_PORT || '3020');

/** If set, POST `/lux-smart-follower-provider` requires `Authorization: Bearer <token>` (same as Lux `LUX_SMART_FOLLOWER_PROVIDER_KEY`). */
export const PROVIDER_AUTH_BEARER =
  process.env.LUX_SMART_FOLLOWER_PROVIDER_KEY?.trim() || process.env.SMART_FOLLOWER_PROVIDER_KEY?.trim() || '';

/** node-cron expression for background following refresh (single worker; skips fresh rows). */
export const SYNC_CRON = process.env.SYNC_CRON?.trim() || '0 7 * * *';

/** Minimum hours between re-syncing one smart account’s following list */
export const SYNC_MIN_INTERVAL_HOURS = Number(process.env.SYNC_MIN_INTERVAL_HOURS || '48');

/**
 * Set to `1` for a **one-time** full refresh: ignore `last_sync_at` and re-fetch every smart account.
 * Use with `SYNC_MODE=sync` and a valid `PLAYWRIGHT_STORAGE_STATE` to backfill real `follows` only.
 */
export const ONE_TIME_BACKFILL =
  process.env.ONE_TIME_BACKFILL === '1' || process.env.SYNC_FORCE_EVERYONE === '1';

/** Max following rows to store per smart account (MVP cap) */
export const FOLLOWING_CAP = Math.min(2000, Math.max(100, Number(process.env.FOLLOWING_CAP || '800')));

/** Playwright auth file from `npx playwright codegen https://x.com --save-storage=auth.json` */
const _pws = process.env.PLAYWRIGHT_STORAGE_STATE?.trim() || '';
export const PLAYWRIGHT_STORAGE_STATE = _pws.replace(/^["']|["']$/g, '');

/** sync | fixture | noop — noop on Vercel (no Playwright). Default noop locally too. */
export const SYNC_MODE = (
  process.env.VERCEL ? 'noop' : process.env.SYNC_MODE || 'noop'
).toLowerCase() as 'sync' | 'fixture' | 'noop';

/** Milliseconds between smart accounts in sync job */
export const SYNC_DELAY_MS_MIN = Number(process.env.SYNC_DELAY_MS_MIN || '45000');
export const SYNC_DELAY_MS_MAX = Number(process.env.SYNC_DELAY_MS_MAX || '120000');

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function randomDelayBetweenAccounts() {
  const a = SYNC_DELAY_MS_MIN;
  const b = SYNC_DELAY_MS_MAX;
  return a + Math.floor(Math.random() * (b - a + 1));
}
