import type { SmartFollowerAccount } from './types';

const L1 = 'T1 · Founders & market movers';
const L2 = 'T2 · Builders & protocol leaders';
const L3 = 'T3 · Analysts & macro';
const L4 = 'T4 · CT KOLs & influencers';
const L5 = 'T5 · Solana & trenches';
const L6 = 'T6 · Active traders (KOL scan style)';
const L7 = 'T7 · AI & tech';
const L8 = 'T8 · Media & amplifiers';
const L9 = 'T9 · High-signal traders & CT';

/**
 * Lux smart-follower universe (X handles) — **70** curated accounts in T1–T9 (tiers in UI labels).
 * Intersection with your provider’s real follower data is the only way a row appears in UI.
 * `services/smart-followers` seeds `smart_accounts` from the same handle set; keep in sync.
 */
export const SMART_FOLLOWER_REGISTRY: SmartFollowerAccount[] = [
  // T1
  { handle: 'elonmusk', name: 'Elon Musk', label: L1, category: 'founder', tier: 1 },
  { handle: 'VitalikButerin', name: 'Vitalik Buterin', label: L1, category: 'founder', tier: 1 },
  { handle: 'aeyakovenko', name: 'Anatoly Yakovenko', label: L1, category: 'founder', tier: 1 },
  { handle: 'cz_binance', name: 'Changpeng Zhao', label: L1, category: 'founder', tier: 1 },
  { handle: 'brian_armstrong', name: 'Brian Armstrong', label: L1, category: 'founder', tier: 1 },
  { handle: 'balajis', name: 'Balaji Srinivasan', label: L1, category: 'founder', tier: 1 },
  { handle: 'saylor', name: 'Michael Saylor', label: L1, category: 'founder', tier: 1 },
  { handle: 'justinsuntron', name: 'Justin Sun', label: L1, category: 'founder', tier: 1 },
  { handle: 'cdixon', name: 'Chris Dixon', label: L1, category: 'founder', tier: 1 },
  { handle: 'DavidSacks', name: 'David Sacks', label: L1, category: 'founder', tier: 1 },
  { handle: 'sama', name: 'Sam Altman', label: L1, category: 'founder', tier: 1 },
  { handle: 'naval', name: 'Naval Ravikant', label: L1, category: 'founder', tier: 1 },
  // T2
  { handle: 'rajgokal', name: 'Raj Gokal', label: L2, category: 'builder', tier: 2 },
  { handle: 'StaniKulechov', name: 'Stani Kulechov', label: L2, category: 'builder', tier: 2 },
  { handle: 'RuneKek', name: 'Rune Christensen', label: L2, category: 'builder', tier: 2 },
  { handle: 'haydenzadams', name: 'Hayden Adams', label: L2, category: 'builder', tier: 2 },
  { handle: 'AndreCronjeTech', name: 'Andre Cronje', label: L2, category: 'builder', tier: 2 },
  { handle: 'sandeepnailwal', name: 'Sandeep Nailwal', label: L2, category: 'builder', tier: 2 },
  { handle: 'ilblackdragon', name: 'Illia Polosukhin', label: L2, category: 'builder', tier: 2 },
  { handle: 'el33th4xor', name: 'Emin Gün Sirer', label: L2, category: 'builder', tier: 2 },
  { handle: 'SergeyNazarov', name: 'Sergey Nazarov', label: L2, category: 'builder', tier: 2 },
  // T3
  { handle: 'APompliano', name: 'Anthony Pompliano', label: L3, category: 'analyst', tier: 3 },
  { handle: 'RaoulGMI', name: 'Raoul Pal', label: L3, category: 'analyst', tier: 3 },
  { handle: 'woonomic', name: 'Willy Woo', label: L3, category: 'analyst', tier: 3 },
  { handle: 'WClementeIII', name: 'Will Clemente', label: L3, category: 'analyst', tier: 3 },
  { handle: '100trillionUSD', name: 'PlanB', label: L3, category: 'analyst', tier: 3 },
  { handle: 'LynAldenContact', name: 'Lyn Alden', label: L3, category: 'analyst', tier: 3 },
  { handle: 'krugermacro', name: 'Alex Kruger', label: L3, category: 'analyst', tier: 3 },
  // T4
  { handle: 'Ansem', name: 'Ansem', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'Zeneca', name: 'Zeneca', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'BanditXBT', name: 'BanditXBT', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'WaleSwoosh', name: 'Wale Swoosh', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'threadguyyt', name: 'ThreadGuy', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'CryptoCobain', name: 'CryptoCobain', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'HsakaTrades', name: 'Hsaka', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'CryptoKaleo', name: 'Kaleo', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'Pentosh1', name: 'Pentoshi', label: L4, category: 'kol_trader', tier: 4 },
  { handle: 'ColdBloodShill', name: 'Cold Blooded Shiller', label: L4, category: 'kol_trader', tier: 4 },
  // T5
  { handle: '0xSisyphus', name: 'Sisyphus', label: L5, category: 'solana_ct', tier: 5 },
  { handle: 'RookieXBT', name: 'RookieXBT', label: L5, category: 'solana_ct', tier: 5 },
  { handle: 'DegenSpartan', name: 'Degen Spartan', label: L5, category: 'solana_ct', tier: 5 },
  { handle: 'GiganticRebirth', name: 'GCR', label: L5, category: 'solana_ct', tier: 5 },
  { handle: 'Tree_of_Alpha', name: 'Tree of Alpha', label: L5, category: 'solana_ct', tier: 5 },
  // T6
  { handle: 'Bluntz_Capital', name: 'Bluntz', label: L6, category: 'kol_trader', tier: 6 },
  { handle: 'CryptoCred', name: 'Cred', label: L6, category: 'kol_trader', tier: 6 },
  { handle: 'CryptoDonAlt', name: 'DonAlt', label: L6, category: 'kol_trader', tier: 6 },
  { handle: 'AltcoinSherpa', name: 'Altcoin Sherpa', label: L6, category: 'kol_trader', tier: 6 },
  { handle: 'IncomeSharks', name: 'IncomeSharks', label: L6, category: 'kol_trader', tier: 6 },
  { handle: 'rektcapital', name: 'Rekt Capital', label: L6, category: 'kol_trader', tier: 6 },
  // T7
  { handle: 'finkd', name: 'Mark Zuckerberg', label: L7, category: 'tech', tier: 7 },
  { handle: 'sundarpichai', name: 'Sundar Pichai', label: L7, category: 'tech', tier: 7 },
  { handle: 'JeffBezos', name: 'Jeff Bezos', label: L7, category: 'tech', tier: 7 },
  { handle: 'satyanadella', name: 'Satya Nadella', label: L7, category: 'tech', tier: 7 },
  { handle: 'karpathy', name: 'Andrej Karpathy', label: L7, category: 'tech', tier: 7 },
  // T8
  { handle: 'MarioNawfal', name: 'Mario Nawfal', label: L8, category: 'media', tier: 8 },
  { handle: 'itsnickshirley', name: 'Nick Shirley', label: L8, category: 'media', tier: 8 },
  { handle: 'cobie', name: 'Cobie', label: L8, category: 'media', tier: 8 },
  { handle: 'AutismCapital', name: 'Autism Capital', label: L8, category: 'media', tier: 8 },
  { handle: 'WatcherGuru', name: 'Watcher Guru', label: L8, category: 'media', tier: 8 },
  { handle: 'tier10k', name: 'db', label: L8, category: 'media', tier: 8 },
  // T9
  { handle: 'CryptoHayes', name: 'Arthur Hayes', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'milesdeutscher', name: 'Miles Deutscher', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'theflowhorse', name: 'The Flow Horse', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'NebraskanGooner', name: 'NebraskanGooner', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'KoroushAK', name: 'Koroush AK', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'TraderSZ', name: 'TraderSZ', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'SmartContracter', name: 'SmartContracter', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'MacnBTC', name: 'MacnBTC', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'CryptoTony__', name: 'Crypto Tony', label: L9, category: 'kol_trader', tier: 9 },
  { handle: 'BTC_Archive', name: 'Bitcoin Archive', label: L9, category: 'kol_trader', tier: 9 },
];
