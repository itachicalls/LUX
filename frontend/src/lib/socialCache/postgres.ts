import { Pool, type QueryResult } from 'pg';

let pool: Pool | null = null;

function getPool(): Pool | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      max: 8,
      idleTimeoutMillis: 10_000,
    });
  }
  return pool;
}

/**
 * Cached follower handles for a target X handle (lowercase, no @).
 * Returns `null` if DATABASE_URL is unset (caller should fall back to dev map).
 */
export async function fetchFollowerHandlesFromDb(targetHandleLower: string): Promise<string[] | null> {
  const p = getPool();
  if (!p) return null;
  let res: QueryResult<{ follower_handle: string }>;
  try {
    res = await p.query(
      `SELECT follower_handle FROM lux_social_follower_edges
       WHERE target_handle = $1
       ORDER BY follower_handle ASC`,
      [targetHandleLower]
    );
  } catch (e) {
    console.error('[social-cache] DB query failed:', e);
    throw e;
  }
  return res.rows.map((r) => r.follower_handle);
}
