/**
 * Broad DexScreener search queries — aggregated server-side in /api/tokens/bootstrap
 * to pull a much wider Solana memecoin surface than a handful of manual searches.
 */
export const FLUX_SEARCH_QUERIES: string[] = [
  'solana meme',
  'pump fun sol',
  'pumpswap sol',
  'pump sol',
  'raydium sol',
  'launchlab sol',
  'meteora sol',
  'orca sol',
  'jupiter sol',
  'moonshot sol',
  'bonk sol',
  'wif sol',
  'popcat sol',
  'bome sol',
  'doge sol',
  'pepe sol',
  'trump sol',
  'ai sol',
  'cat sol',
  'frog sol',
  'degen sol',
  'new pair sol',
  'trending sol',
  'sol shitcoin',
  'sol memecoin',
  'bags sol',
  'boop sol',
  'jup studio sol',
  'meteora dlmm sol',
  'raydium clmm sol',
  'solana pump',
  'sol animal',
  'sol community',
  'sol launch',
  'viral sol',
  '100x sol',
];

export type VenueId =
  | 'pump'
  | 'raydium'
  | 'meteora'
  | 'orca'
  | 'jupiter'
  | 'moonshot'
  | 'bonk'
  | 'other';

/** Multi-select venue filters — OR logic when multiple selected. */
export const VENUE_FILTERS: {
  id: VenueId;
  label: string;
  short: string;
  matches: (dexId: string) => boolean;
}[] = [
  { id: 'pump', label: 'Pump.fun / PumpSwap', short: 'Pump', matches: (d) => /pump/i.test(d) },
  { id: 'raydium', label: 'Raydium / LaunchLab', short: 'Raydium', matches: (d) => /raydium|launchlab/i.test(d) },
  { id: 'meteora', label: 'Meteora', short: 'Meteora', matches: (d) => /meteora/i.test(d) },
  { id: 'orca', label: 'Orca', short: 'Orca', matches: (d) => /orca/i.test(d) },
  { id: 'jupiter', label: 'Jupiter', short: 'Jupiter', matches: (d) => /jupiter/i.test(d) },
  { id: 'moonshot', label: 'Moonshot / Moonit', short: 'Moon', matches: (d) => /moonshot|moonit/i.test(d) },
  { id: 'bonk', label: 'Bonk / Boop / Bags', short: 'Bonk', matches: (d) => /bonkfun|bonk|boop|bags/i.test(d) },
  {
    id: 'other',
    label: 'Other venues',
    short: 'Other',
    matches: (d) =>
      !/pump|raydium|launchlab|meteora|orca|jupiter|moonshot|moonit|bonkfun|bonk|boop|bags/i.test(d),
  },
];

export const ALL_VENUE_IDS: VenueId[] = VENUE_FILTERS.map((v) => v.id);
