import type { TokenInfo } from '@/stores/tokens';

/** Minimum tape quality — keeps dust / dead pairs off the spotlight. */
const MIN_VOL_24H = 28_000;
const MIN_MCAP = 10_000;

/** Never promote obvious dumps as the face of Discover. */
const MAX_ACCEPTABLE_DROP_24H = -18;

function scoreMomentum(t: TokenInfo): number {
  const h1 = t.changeH1 ?? 0;
  const m5 = t.changeM5 ?? 0;
  const h24 = t.change24h;
  const vol = Math.max(0, t.volume24h);
  return h1 * 4 + m5 * 2 + h24 * 0.35 + Math.log10(vol + 20) * 1.8;
}

/** Enough to promote in SURGE — profile art, any https icon, or mint (resolved via `/api/token-logo`). */
function hasPromotableVisual(t: TokenInfo): boolean {
  if (t.hasDexProfileImage === true) return true;
  const u = (t.imageUrl || '').trim();
  if (/^https?:\/\//i.test(u)) return true;
  return (t.mint || '').trim().length >= 32;
}

/**
 * Picks the Discover spotlight token: must show real upward momentum, not just volume.
 * Returns null when nothing credible is surging (better than a -99% "king").
 */
export function pickSurgeLeader(tokens: TokenInfo[]): TokenInfo | null {
  if (tokens.length === 0) return null;

  const base = tokens.filter(
    (t) =>
      hasPromotableVisual(t) &&
      t.volume24h >= MIN_VOL_24H &&
      t.marketCap >= MIN_MCAP &&
      t.change24h > MAX_ACCEPTABLE_DROP_24H
  );

  if (base.length === 0) return null;

  const surging = base.filter((t) => {
    const h24 = t.change24h;
    const h1 = t.changeH1 ?? 0;
    const m5 = t.changeM5 ?? 0;
    if (h24 >= 6) return true;
    if (h24 >= 3 && h1 >= 1.5) return true;
    if (h24 >= 1 && h1 >= 3.5) return true;
    if (h1 >= 5 && h24 >= -5) return true;
    if (m5 >= 4 && h1 >= 2 && h24 >= -8) return true;
    return false;
  });

  const pool = surging.length > 0 ? surging : base.filter((t) => t.change24h > 0.5);

  if (pool.length === 0) return null;

  return [...pool].sort((a, b) => scoreMomentum(b) - scoreMomentum(a))[0] ?? null;
}
