import { TokenInfo, TokenSource } from '@/stores/tokens';
import { UNKNOWN_PAIR_CREATED_AT } from '@/lib/newDeploy';

export interface DexPair {
  chainId: string;
  dexId: string;
  url: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; name: string; symbol: string };
  priceNative?: string;
  priceUsd?: string;
  txns?: { h24?: { buys: number; sells: number }; h6?: { buys: number; sells: number } };
  volume?: { h24?: number; h6?: number; h1?: number; m5?: number };
  priceChange?: { m5?: number; h1?: number; h6?: number; h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: {
    imageUrl?: string;
    /** Some DexScreener payloads expose the logo here instead of `imageUrl`. */
    icon?: string;
    header?: string;
    websites?: { url: string; label?: string }[];
    socials?: { type?: string; url?: string; platform?: string; handle?: string }[];
  };
}

export function dexIdToSource(dexId: string): TokenSource {
  const id = (dexId || '').toLowerCase();
  if (id.includes('pump')) return 'pumpfun';
  if (id.includes('moonshot') || id.includes('moonit')) return 'moonshot';
  if (id.includes('jupiter')) return 'jupiter';
  if (id.includes('raydium') || id.includes('launchlab')) return 'raydium';
  if (id.includes('meteora')) return 'meteora';
  if (id.includes('orca')) return 'orca';
  return 'other';
}

/**
 * Pipeline buckets — match how launchpads use “graduating” (late pump curve ~$15k–$70k),
 * not “everything mid-cap on an unknown DEX”.
 *
 * - Bonding: early Pump.fun curve (or tiny / illiquid unknown pairs).
 * - Graduating: **Pump.fun only**, mcap in the usual pre-migration window (see thresholds).
 * - Graduated: PumpSwap, Raydium, Orca, Meteora, etc., or unknown with real AMM liquidity.
 */
export function inferStatus(pair: DexPair): 'bonding' | 'graduating' | 'graduated' {
  const dex = (pair.dexId || '').toLowerCase();
  const mcap = pair.marketCap || pair.fdv || 0;
  const liq = pair.liquidity?.usd ?? 0;

  const onGraduatedVenue =
    dex.includes('pumpswap') ||
    dex.includes('raydium') ||
    dex.includes('launchlab') ||
    dex.includes('orca') ||
    dex.includes('meteora') ||
    dex.includes('jupiter') ||
    dex.includes('moonshot') ||
    dex.includes('moonit') ||
    dex.includes('bonkfun') ||
    dex.includes('bags') ||
    dex.includes('boop');

  if (onGraduatedVenue) return 'graduated';

  const onPumpBonding =
    dex.includes('pumpfun') || (dex.includes('pump') && !dex.includes('pumpswap'));

  if (onPumpBonding) {
    if (mcap < 16_000) return 'bonding';
    if (mcap < 72_000) return 'graduating';
    return 'graduating';
  }

  // Unknown venue: do **not** treat mid-mcap alone as “graduating” (that tab is pump-curve semantics).
  if (liq >= 40_000) return 'graduated';
  if (mcap >= 150_000 && liq >= 15_000) return 'graduated';
  if (mcap < 22_000 && liq < 30_000) return 'bonding';
  return 'graduated';
}

function resolveTokenImage(pair: DexPair): { imageUrl: string; hasDexProfileImage: boolean } {
  const fromApi = [pair.info?.imageUrl, pair.info?.icon]
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .find((s) => /^https?:\/\//i.test(s));
  const mint = pair.baseToken?.address;
  if (fromApi) return { imageUrl: fromApi, hasDexProfileImage: true };
  if (mint) {
    return {
      imageUrl: `https://dd.dexscreener.com/ds-data/tokens/solana/${mint}.png`,
      hasDexProfileImage: false,
    };
  }
  return { imageUrl: '', hasDexProfileImage: false };
}

function normalizeSocials(
  socials?: { type?: string; url?: string; platform?: string; handle?: string }[]
): { type: string; url: string }[] {
  if (!socials?.length) return [];
  const out: { type: string; url: string }[] = [];
  for (const s of socials) {
    if (s.url) {
      out.push({ type: s.type || 'web', url: s.url });
      continue;
    }
    const plat = (s.platform || '').toLowerCase();
    const h = s.handle || '';
    if (plat === 'twitter' && h) out.push({ type: 'twitter', url: `https://twitter.com/${h.replace('@', '')}` });
    else if (plat === 'telegram' && h) out.push({ type: 'telegram', url: `https://t.me/${h.replace('@', '')}` });
  }
  return out;
}

export function mapPairToToken(pair: DexPair): TokenInfo {
  const price = parseFloat(pair.priceUsd || '0');
  const txns24 = pair.txns?.h24;
  const txCount = txns24 ? txns24.buys + txns24.sells : 0;
  const priceNative = parseFloat(pair.priceNative || '0');
  const dexId = pair.dexId || 'unknown';
  const { imageUrl, hasDexProfileImage } = resolveTokenImage(pair);

  return {
    mint: pair.baseToken.address,
    name: pair.baseToken.name,
    symbol: pair.baseToken.symbol,
    imageUrl,
    hasDexProfileImage,
    description: '',
    creator: '',
    marketCap: pair.marketCap || pair.fdv || 0,
    price,
    change24h: pair.priceChange?.h24 ?? 0,
    volume24h: pair.volume?.h24 ?? 0,
    high24h: price * 1.05,
    low24h: price * 0.95,
    holders: 0,
    supply: 1_000_000_000,
    status: inferStatus(pair),
    createdAt:
      typeof pair.pairCreatedAt === 'number' && Number.isFinite(pair.pairCreatedAt) && pair.pairCreatedAt > 0
        ? new Date(pair.pairCreatedAt).toISOString()
        : UNKNOWN_PAIR_CREATED_AT,
    source: dexIdToSource(dexId),
    dexId,
    txCount,
    pairAddress: pair.pairAddress,
    dexUrl: pair.url,
    websites: pair.info?.websites?.map((w) => w.url) || [],
    socials: normalizeSocials(pair.info?.socials),
    quoteSymbol: pair.quoteToken.symbol,
    priceNative: Number.isFinite(priceNative) ? priceNative : undefined,
    liquidityUsd: pair.liquidity?.usd,
    buys24h: txns24?.buys,
    sells24h: txns24?.sells,
    changeM5: pair.priceChange?.m5,
    changeH1: pair.priceChange?.h1,
    changeH6: pair.priceChange?.h6,
  };
}

function pickEarlierKnownCreatedAt(a: TokenInfo, b: TokenInfo): string {
  const ta = new Date(a.createdAt).getTime();
  const tb = new Date(b.createdAt).getTime();
  const ak = Number.isFinite(ta) && a.createdAt !== UNKNOWN_PAIR_CREATED_AT;
  const bk = Number.isFinite(tb) && b.createdAt !== UNKNOWN_PAIR_CREATED_AT;
  if (ak && bk) return ta <= tb ? a.createdAt : b.createdAt;
  if (ak) return a.createdAt;
  if (bk) return b.createdAt;
  return UNKNOWN_PAIR_CREATED_AT;
}

export function dedupeByMint(tokens: TokenInfo[]): TokenInfo[] {
  const seen = new Map<string, TokenInfo>();
  for (const t of tokens) {
    const existing = seen.get(t.mint);
    if (!existing) {
      seen.set(t.mint, t);
      continue;
    }
    const winner = t.volume24h > existing.volume24h ? t : existing;
    const loser = winner === t ? existing : t;
    seen.set(t.mint, {
      ...winner,
      createdAt: pickEarlierKnownCreatedAt(winner, loser),
      hasDexProfileImage: !!(winner.hasDexProfileImage || loser.hasDexProfileImage),
      imageUrl:
        winner.hasDexProfileImage && winner.imageUrl
          ? winner.imageUrl
          : loser.hasDexProfileImage && loser.imageUrl
            ? loser.imageUrl
            : winner.imageUrl || loser.imageUrl,
    });
  }
  return Array.from(seen.values());
}

export async function fetchTokenBootstrap(): Promise<TokenInfo[]> {
  try {
    const res = await fetch('/api/tokens/bootstrap', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) return [];
    return Array.isArray(data.tokens) ? data.tokens : [];
  } catch {
    return [];
  }
}

/** @deprecated Prefer fetchTokenBootstrap — kept for narrow searches */
export async function fetchSolanaTokens(queries: string[] = []): Promise<TokenInfo[]> {
  if (queries.length === 0) return fetchTokenBootstrap();

  const allTokens: TokenInfo[] = [];
  const results = await Promise.allSettled(
    queries.map((q) =>
      fetch(`/api/tokens?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((data) => (data.pairs || []) as DexPair[])
    )
  );

  for (const result of results) {
    if (result.status === 'fulfilled') {
      const solanaPairs = result.value
        .filter((p: DexPair) => p.chainId === 'solana')
        .filter((p: DexPair) => {
          const q = p.quoteToken?.symbol?.toUpperCase();
          return q === 'SOL' || q === 'USDC' || q === 'WSOL';
        })
        .filter((p: DexPair) => {
          const v24 = p.volume?.h24 ?? 0;
          const v1 = p.volume?.h1 ?? 0;
          const liq = p.liquidity?.usd ?? 0;
          return v24 > 0 || v1 > 10 || liq > 200;
        });

      allTokens.push(...solanaPairs.map(mapPairToToken));
    }
  }

  return dedupeByMint(allTokens).sort((a, b) => b.volume24h - a.volume24h);
}

export async function searchTokens(query: string): Promise<TokenInfo[]> {
  try {
    const res = await fetch(`/api/tokens?q=${encodeURIComponent(query)}`);
    const data = await res.json();
    const pairs = (data.pairs || []) as DexPair[];
    const solanaPairs = pairs
      .filter((p) => p.chainId === 'solana')
      .filter((p) => {
        const q = p.quoteToken?.symbol?.toUpperCase();
        return q === 'SOL' || q === 'USDC' || q === 'WSOL';
      });
    return dedupeByMint(solanaPairs.map(mapPairToToken));
  } catch {
    return [];
  }
}
