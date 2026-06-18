/**
 * Seeds `smart_accounts` from the same **70** curated handles as
 * `frontend/src/lib/smartFollowers/registry.ts` (T1–T9; weight = 11 − tier).
 * Run after migrate: `npm run seed`
 */
import { getPool } from './db.js';

type Row = { username: string; weight: number; category: string };

/** Must match `SMART_FOLLOWER_REGISTRY` — 70 usernames, not a separate list. */
const SMART: Row[] = [
  { username: 'elonmusk', weight: 10, category: 'founder' },
  { username: 'VitalikButerin', weight: 10, category: 'founder' },
  { username: 'aeyakovenko', weight: 10, category: 'founder' },
  { username: 'cz_binance', weight: 10, category: 'founder' },
  { username: 'brian_armstrong', weight: 10, category: 'founder' },
  { username: 'balajis', weight: 10, category: 'founder' },
  { username: 'saylor', weight: 10, category: 'founder' },
  { username: 'justinsuntron', weight: 10, category: 'founder' },
  { username: 'cdixon', weight: 10, category: 'founder' },
  { username: 'DavidSacks', weight: 10, category: 'founder' },
  { username: 'sama', weight: 10, category: 'founder' },
  { username: 'naval', weight: 10, category: 'founder' },
  { username: 'rajgokal', weight: 9, category: 'builder' },
  { username: 'StaniKulechov', weight: 9, category: 'builder' },
  { username: 'RuneKek', weight: 9, category: 'builder' },
  { username: 'haydenzadams', weight: 9, category: 'builder' },
  { username: 'AndreCronjeTech', weight: 9, category: 'builder' },
  { username: 'sandeepnailwal', weight: 9, category: 'builder' },
  { username: 'ilblackdragon', weight: 9, category: 'builder' },
  { username: 'el33th4xor', weight: 9, category: 'builder' },
  { username: 'SergeyNazarov', weight: 9, category: 'builder' },
  { username: 'APompliano', weight: 8, category: 'analyst' },
  { username: 'RaoulGMI', weight: 8, category: 'analyst' },
  { username: 'woonomic', weight: 8, category: 'analyst' },
  { username: 'WClementeIII', weight: 8, category: 'analyst' },
  { username: '100trillionUSD', weight: 8, category: 'analyst' },
  { username: 'LynAldenContact', weight: 8, category: 'analyst' },
  { username: 'krugermacro', weight: 8, category: 'analyst' },
  { username: 'Ansem', weight: 7, category: 'kol_trader' },
  { username: 'Zeneca', weight: 7, category: 'kol_trader' },
  { username: 'BanditXBT', weight: 7, category: 'kol_trader' },
  { username: 'WaleSwoosh', weight: 7, category: 'kol_trader' },
  { username: 'threadguyyt', weight: 7, category: 'kol_trader' },
  { username: 'CryptoCobain', weight: 7, category: 'kol_trader' },
  { username: 'HsakaTrades', weight: 7, category: 'kol_trader' },
  { username: 'CryptoKaleo', weight: 7, category: 'kol_trader' },
  { username: 'Pentosh1', weight: 7, category: 'kol_trader' },
  { username: 'ColdBloodShill', weight: 7, category: 'kol_trader' },
  { username: '0xSisyphus', weight: 6, category: 'solana_ct' },
  { username: 'RookieXBT', weight: 6, category: 'solana_ct' },
  { username: 'DegenSpartan', weight: 6, category: 'solana_ct' },
  { username: 'GiganticRebirth', weight: 6, category: 'solana_ct' },
  { username: 'Tree_of_Alpha', weight: 6, category: 'solana_ct' },
  { username: 'Bluntz_Capital', weight: 5, category: 'kol_trader' },
  { username: 'CryptoCred', weight: 5, category: 'kol_trader' },
  { username: 'CryptoDonAlt', weight: 5, category: 'kol_trader' },
  { username: 'AltcoinSherpa', weight: 5, category: 'kol_trader' },
  { username: 'IncomeSharks', weight: 5, category: 'kol_trader' },
  { username: 'rektcapital', weight: 5, category: 'kol_trader' },
  { username: 'finkd', weight: 4, category: 'tech' },
  { username: 'sundarpichai', weight: 4, category: 'tech' },
  { username: 'JeffBezos', weight: 4, category: 'tech' },
  { username: 'satyanadella', weight: 4, category: 'tech' },
  { username: 'karpathy', weight: 4, category: 'tech' },
  { username: 'MarioNawfal', weight: 3, category: 'media' },
  { username: 'itsnickshirley', weight: 3, category: 'media' },
  { username: 'cobie', weight: 3, category: 'media' },
  { username: 'AutismCapital', weight: 3, category: 'media' },
  { username: 'WatcherGuru', weight: 3, category: 'media' },
  { username: 'tier10k', weight: 3, category: 'media' },
  { username: 'CryptoHayes', weight: 2, category: 'kol_trader' },
  { username: 'milesdeutscher', weight: 2, category: 'kol_trader' },
  { username: 'theflowhorse', weight: 2, category: 'kol_trader' },
  { username: 'NebraskanGooner', weight: 2, category: 'kol_trader' },
  { username: 'KoroushAK', weight: 2, category: 'kol_trader' },
  { username: 'TraderSZ', weight: 2, category: 'kol_trader' },
  { username: 'SmartContracter', weight: 2, category: 'kol_trader' },
  { username: 'MacnBTC', weight: 2, category: 'kol_trader' },
  { username: 'CryptoTony__', weight: 2, category: 'kol_trader' },
  { username: 'BTC_Archive', weight: 2, category: 'kol_trader' },
];

async function main() {
  const pool = getPool();
  const client = await pool.connect();
  try {
    for (const r of SMART) {
      const u = r.username.toLowerCase();
      await client.query(
        `INSERT INTO smart_accounts (username, weight, category)
         VALUES ($1, $2, $3)
         ON CONFLICT (username) DO UPDATE SET weight = EXCLUDED.weight, category = EXCLUDED.category`,
        [u, r.weight, r.category]
      );
    }
    console.log(`Seeded ${SMART.length} smart_accounts.`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
