import type { Pool } from 'pg';

export type UpsertMode = 'replace' | 'merge';

/**
 * @param mode replace — remove all existing follows for this smart; merge — add only (for split pastes)
 */
export async function upsertFollowingSnapshot(
  pool: Pool,
  smartId: number,
  smartUsername: string,
  followingHandles: string[],
  mode: UpsertMode = 'replace'
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (mode === 'replace') {
      await client.query(`DELETE FROM follows WHERE smart_account_id = $1`, [smartId]);
    }

    for (const h of followingHandles) {
      const username = h.trim().toLowerCase().replace(/^@/, '');
      if (!username) continue;
      await client.query(
        `INSERT INTO accounts (username) VALUES ($1) ON CONFLICT (username) DO NOTHING`,
        [username]
      );
      const acc = await client.query<{ id: number }>(`SELECT id FROM accounts WHERE username = $1`, [username]);
      const tid = acc.rows[0]?.id;
      if (tid == null) continue;
      await client.query(
        `INSERT INTO follows (smart_account_id, target_account_id) VALUES ($1, $2)
         ON CONFLICT (smart_account_id, target_account_id) DO NOTHING`,
        [smartId, tid]
      );
    }

    await client.query(`UPDATE smart_accounts SET last_sync_at = NOW() WHERE id = $1`, [smartId]);
    await client.query('COMMIT');
    const verb = mode === 'replace' ? 'stored' : 'merged';
    console.log(`[follows] ${verb} ${followingHandles.length} edges for ${smartUsername}`);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
