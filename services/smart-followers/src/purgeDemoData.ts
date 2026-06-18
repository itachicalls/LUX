/**
 * Removes the old demo target `esotericpigeon` and its `follows` / `account_meta` rows.
 * Run: npx tsx src/purgeDemoData.ts
 */
import { getPool } from './db.js';

const DEMO_TARGET = 'esotericpigeon';

async function main() {
  const pool = getPool();
  const d1 = await pool.query(
    `DELETE FROM follows f
     USING accounts a
     WHERE f.target_account_id = a.id AND lower(a.username) = lower($1)`,
    [DEMO_TARGET]
  );
  const d2 = await pool.query(
    `DELETE FROM account_meta m
     USING accounts a
     WHERE m.account_id = a.id AND lower(a.username) = lower($1)`,
    [DEMO_TARGET]
  );
  const d3 = await pool.query(`DELETE FROM accounts WHERE lower(username) = lower($1) RETURNING id`, [DEMO_TARGET]);
  console.log(
    `Removed follows rows: ${d1.rowCount}, account_meta: ${d2.rowCount}, accounts: ${d3.rowCount} (demo target ${DEMO_TARGET})`
  );
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
