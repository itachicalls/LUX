import type { Pool } from 'pg';

export type SmartFollowerRow = { username: string; weight: number; category: string };

export async function ensureTargetAccount(pool: Pool, usernameRaw: string): Promise<number> {
  const username = usernameRaw.trim().toLowerCase().replace(/^@/, '');
  const ins = await pool.query<{ id: number }>(
    `INSERT INTO accounts (username) VALUES ($1) ON CONFLICT (username) DO NOTHING RETURNING id`,
    [username]
  );
  let id = ins.rows[0]?.id;
  if (id == null) {
    const sel = await pool.query<{ id: number }>(`SELECT id FROM accounts WHERE username = $1`, [username]);
    id = sel.rows[0]?.id;
  }
  if (id == null) throw new Error('ensureTargetAccount failed');
  await pool.query(
    `INSERT INTO account_meta (account_id, last_updated_at) VALUES ($1, NOW())
     ON CONFLICT (account_id) DO UPDATE SET last_updated_at = NOW()`,
    [id]
  );
  return id;
}

export async function querySmartFollowersForTarget(
  pool: Pool,
  usernameRaw: string
): Promise<{ username: string; smart_score: number; smart_followers: SmartFollowerRow[] }> {
  const username = usernameRaw.trim().toLowerCase().replace(/^@/, '');
  await ensureTargetAccount(pool, username);

  const res = await pool.query<SmartFollowerRow>(
    `SELECT s.username, s.weight, s.category
     FROM follows f
     JOIN smart_accounts s ON s.id = f.smart_account_id
     JOIN accounts a ON a.id = f.target_account_id
     WHERE lower(a.username) = lower($1)
     ORDER BY s.weight DESC, s.username ASC`,
    [username]
  );

  const rows: SmartFollowerRow[] = res.rows.map((r) => ({
    username: r.username,
    weight: Number(r.weight),
    category: r.category,
  }));
  const smart_score = rows.reduce((s, r) => s + r.weight, 0);

  return { username, smart_score, smart_followers: rows };
}
