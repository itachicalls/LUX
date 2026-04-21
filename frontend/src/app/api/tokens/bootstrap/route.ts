import { NextResponse } from 'next/server';
import { mapPairToToken, dedupeByMint, type DexPair } from '@/lib/dexscreener';
import { FLUX_SEARCH_QUERIES } from '@/lib/tokenDiscovery';
import { runFluxProviders } from '@/lib/fluxProviders';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEX_BASE = 'https://api.dexscreener.com';

function isSolanaQuotePair(p: DexPair): boolean {
  if (p.chainId !== 'solana') return false;
  const q = p.quoteToken?.symbol?.toUpperCase();
  return q === 'SOL' || q === 'USDC' || q === 'WSOL';
}

/** Keep thin / illiquid noise down but include much more than the old h24 > 100 gate. */
function pairHasMinimalSignal(p: DexPair): boolean {
  const v24 = p.volume?.h24 ?? 0;
  const v1 = p.volume?.h1 ?? 0;
  const liq = p.liquidity?.usd ?? 0;
  const mcap = p.marketCap ?? p.fdv ?? 0;
  const tx = (p.txns?.h24?.buys ?? 0) + (p.txns?.h24?.sells ?? 0);
  return v24 > 0 || v1 > 15 || liq > 250 || mcap > 5_000 || tx > 3;
}

async function fetchJson(path: string): Promise<any> {
  const res = await fetch(`${DEX_BASE}${path}`, {
    headers: { Accept: 'application/json' },
    next: { revalidate: 0 },
  });
  if (!res.ok) return null;
  return res.json();
}

async function searchPairs(q: string): Promise<DexPair[]> {
  const data = await fetchJson(`/latest/dex/search?q=${encodeURIComponent(q)}`);
  if (!data) return [];
  return (data.pairs || []) as DexPair[];
}

async function tokensByAddresses(mints: string[]): Promise<DexPair[]> {
  const clean = Array.from(new Set(mints.filter(Boolean)));
  const out: DexPair[] = [];
  const chunkSize = 28;
  for (let i = 0; i < clean.length; i += chunkSize) {
    const chunk = clean.slice(i, i + chunkSize).join(',');
    const data = await fetchJson(`/tokens/v1/solana/${chunk}`);
    if (data?.pairs?.length) out.push(...(data.pairs as DexPair[]));
  }
  return out;
}

function extractAddressesFromList(list: any[], keys: string[]): string[] {
  const out: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    for (const k of keys) {
      const v = item[k];
      if (typeof v === 'string' && v.length >= 32 && v.length <= 48) {
        out.push(v);
        break;
      }
    }
  }
  return out;
}

export async function GET() {
  try {
    const pairBuckets: DexPair[][] = [];

    const searchResults = await Promise.all(
      FLUX_SEARCH_QUERIES.map((q) => searchPairs(q).catch(() => [] as DexPair[]))
    );
    pairBuckets.push(searchResults.flat());

    const profilesRaw = await fetchJson('/token-profiles/latest/v1');
    const profiles = Array.isArray(profilesRaw) ? profilesRaw : [];
    const profileMints = profiles
      .filter((p: any) => p?.chainId === 'solana' && typeof p?.tokenAddress === 'string')
      .map((p: any) => p.tokenAddress as string);

    const boostsRaw = await fetchJson('/token-boosts/top/v1');
    const boostsList = Array.isArray(boostsRaw) ? boostsRaw : boostsRaw?.tokens || boostsRaw?.pairs || [];
    const boostMints = extractAddressesFromList(boostsList, ['tokenAddress', 'address', 'mint']);

    const profilePairs = await tokensByAddresses(profileMints).catch(() => []);
    const boostPairs = await tokensByAddresses(boostMints).catch(() => []);
    pairBuckets.push(profilePairs, boostPairs);

    const merged = pairBuckets.flat();
    const filtered = merged.filter((p) => isSolanaQuotePair(p) && pairHasMinimalSignal(p));
    let tokens = dedupeByMint(filtered.map(mapPairToToken)).sort(
      (a, b) => b.volume24h - a.volume24h
    );

    tokens = await runFluxProviders(tokens, {
      heliusApiKey: process.env.HELIUS_API_KEY,
      mobulaApiKey: process.env.MOBULA_API_KEY,
      customFeedUrl: process.env.FLUX_CUSTOM_FEED_URL,
    });

    return NextResponse.json({
      tokens,
      count: tokens.length,
      queries: FLUX_SEARCH_QUERIES.length,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'bootstrap failed', tokens: [] }, { status: 500 });
  }
}
