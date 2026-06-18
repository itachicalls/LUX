import express from 'express';
import cron from 'node-cron';
import { API_PORT, PROVIDER_AUTH_BEARER, SYNC_CRON, SYNC_MODE } from './config.js';
import { getPool } from './db.js';
import { querySmartFollowersForTarget } from './query.js';
import { runSyncCycleSafe } from './sync/runCycle.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'smart-followers' });
});

/** Product read API: precomputed smart accounts that follow this target. */
app.get('/smart-followers', async (req, res) => {
  const raw = (req.query.username as string | undefined) || '';
  const username = raw.trim().toLowerCase().replace(/^@/, '');
  if (!username) {
    res.status(400).json({ error: 'Missing username query param' });
    return;
  }
  try {
    const pool = getPool();
    const body = await querySmartFollowersForTarget(pool, username);
    res.json(body);
  } catch (e) {
    console.error('[api] GET /smart-followers', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * Lux-compatible POST provider: returns `smartHandles` (curated accounts that follow `handle`).
 * Same auth contract as `LUX_SMART_FOLLOWER_PROVIDER_KEY` when set.
 */
app.post('/lux-smart-follower-provider', async (req, res) => {
  if (PROVIDER_AUTH_BEARER) {
    const h = req.headers.authorization;
    if (h !== `Bearer ${PROVIDER_AUTH_BEARER}`) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  }

  const handle = (req.body?.handle as string | undefined)?.trim().toLowerCase().replace(/^@/, '') || '';
  if (!handle) {
    res.status(400).json({ error: 'Missing handle' });
    return;
  }

  try {
    const pool = getPool();
    const { smart_followers, smart_score, username } = await querySmartFollowersForTarget(pool, handle);
    res.json({
      smartHandles: smart_followers.map((r) => r.username),
      targetDisplayName: username,
      smart_score,
    });
  } catch (e) {
    console.error('[api] POST /lux-smart-follower-provider', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

app.listen(API_PORT, () => {
  console.log(`[smart-followers] listening on :${API_PORT}`);
  console.log(`[smart-followers] GET /smart-followers?username=…`);
  console.log(`[smart-followers] POST /lux-smart-follower-provider`);
});

if (SYNC_MODE === 'noop') {
  console.log(`[sync] SYNC_MODE=noop — no background Playwright job (use import:paste or set SYNC_MODE=sync)`);
} else if (!cron.validate(SYNC_CRON)) {
  console.warn(`[sync] invalid SYNC_CRON="${SYNC_CRON}", cron disabled`);
} else {
  cron.schedule(SYNC_CRON, () => {
    runSyncCycleSafe().catch((e) => console.error('[sync] cron', e));
  });
  console.log(`[sync] cron scheduled: ${SYNC_CRON} (SYNC_MODE=${SYNC_MODE})`);
}
