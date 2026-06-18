import type { TokenInfo, TokenSource } from '@/stores/tokens';
import { dedupeByMint } from '@/lib/dexscreener';
import { UNKNOWN_PAIR_CREATED_AT } from '@/lib/newDeploy';

const MOBULA_BASE = 'https://api.mobula.io/api/1';
const HELIUS_CHUNK = 1000;
/** Keep Mobula GET URLs reasonable; run chunks in parallel batches. */
const MOBULA_ADDR_CHUNK = 12;
const MOBULA_PARALLEL = 4;

function heliusRpcUrl(apiKey: string) {
  return `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`;
}

type HeliusPatch = { imageUrl?: string; name?: string; symbol?: string };

function patchFromHeliusAsset(asset: unknown): HeliusPatch | null {
  if (!asset || typeof asset !== 'object') return null;
  const a = asset as Record<string, unknown>;
  const id = a.id;
  if (typeof id !== 'string' || id.length < 32) return null;
  const content = (a.content as Record<string, unknown>) || {};
  const links = (content.links as Record<string, unknown>) || {};
  const metadata = (content.metadata as Record<string, unknown>) || {};
  const img =
    (typeof links.image === 'string' && links.image) ||
    (typeof links.image_url === 'string' && links.image_url) ||
    undefined;
  const name = typeof metadata.name === 'string' ? metadata.name : undefined;
  const symbol = typeof metadata.symbol === 'string' ? metadata.symbol : undefined;
  if (!img && !name && !symbol) return null;
  return { imageUrl: img, name, symbol };
}

/**
 * Fills missing names / symbols / logos from Helius DAS `getAssetBatch` (up to 1000 ids per call).
 * Set `HELIUS_API_KEY` in env (server-side only).
 */
export async function enrichTokensWithHelius(
  tokens: TokenInfo[],
  apiKey: string
): Promise<TokenInfo[]> {
  if (!tokens.length) return tokens;
  const mints = Array.from(new Set(tokens.map((t) => t.mint)));
  const byMint = new Map<string, HeliusPatch>();

  for (let i = 0; i < mints.length; i += HELIUS_CHUNK) {
    const ids = mints.slice(i, i + HELIUS_CHUNK);
    const res = await fetch(heliusRpcUrl(apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `flux-helius-${i}`,
        method: 'getAssetBatch',
        params: { ids },
      }),
    });
    if (!res.ok) continue;
    const json = (await res.json()) as { result?: unknown[]; error?: unknown };
    if (json?.error) continue;
    const batch = Array.isArray(json?.result) ? json.result : [];
    for (let j = 0; j < ids.length; j++) {
      const patch = patchFromHeliusAsset(batch[j]);
      if (patch) byMint.set(ids[j], patch);
    }
  }

  return tokens.map((t) => {
    const p = byMint.get(t.mint);
    if (!p) return t;
    const imageUrl = (t.imageUrl && t.imageUrl.trim()) || p.imageUrl || '';
    const httpsLogo = !!(p.imageUrl && /^https?:\/\//i.test(p.imageUrl));
    return {
      ...t,
      name: p.name && p.name.trim() && p.name !== 'Unknown' ? p.name : t.name,
      symbol: p.symbol && p.symbol.trim() ? p.symbol.slice(0, 16) : t.symbol,
      imageUrl,
      hasDexProfileImage: t.hasDexProfileImage === true || httpsLogo,
    };
  });
}

function mobulaHeaders(apiKey: string): HeadersInit {
  return {
    Accept: 'application/json',
    Authorization: apiKey,
  };
}

async function fetchMobulaChunk(
  mints: string[],
  apiKey: string
): Promise<Map<string, { logo?: string; name?: string; symbol?: string; twitter?: string; website?: string; telegram?: string }>> {
  const out = new Map<
    string,
    { logo?: string; name?: string; symbol?: string; twitter?: string; website?: string; telegram?: string }
  >();
  if (!mints.length) return out;
  const assets = mints.join(',');
  const blockchains = mints.map(() => 'solana').join(',');
  const url = `${MOBULA_BASE}/multi-metadata?assets=${encodeURIComponent(assets)}&blockchains=${encodeURIComponent(blockchains)}`;
  const res = await fetch(url, { headers: mobulaHeaders(apiKey), next: { revalidate: 0 } });
  if (!res.ok) return out;
  const json = (await res.json()) as {
    data?: { data?: { logo?: string; name?: string; symbol?: string; twitter?: string; website?: string; telegram?: string; contracts?: string[] } }[];
  };
  const rows = Array.isArray(json?.data) ? json.data : [];
  for (const row of rows) {
    const d = row?.data;
    if (!d || !Array.isArray(d.contracts) || !d.contracts[0]) continue;
    const mint = d.contracts[0];
    out.set(mint, {
      logo: typeof d.logo === 'string' && d.logo.trim() && /^https?:\/\//i.test(d.logo.trim()) ? d.logo.trim() : undefined,
      name: typeof d.name === 'string' ? d.name : undefined,
      symbol: typeof d.symbol === 'string' ? d.symbol : undefined,
      twitter: typeof d.twitter === 'string' ? d.twitter : undefined,
      website: typeof d.website === 'string' ? d.website : undefined,
      telegram: typeof d.telegram === 'string' ? d.telegram : undefined,
    });
  }
  return out;
}

/** Single-mint https logo URL from Mobula (for server-side logo proxy). */
export async function getMobulaLogoForMint(mint: string, apiKey: string): Promise<string | null> {
  const m = (mint || '').trim();
  const k = (apiKey || '').trim();
  if (!m || !k) return null;
  const map = await fetchMobulaChunk([m], k);
  return map.get(m)?.logo ?? null;
}

/**
 * Batch metadata from Mobula (`/api/1/multi-metadata`) — logos + socials when DexScreener is thin.
 * Set `MOBULA_API_KEY` (Authorization header value from admin.mobula.io).
 */
export async function enrichTokensWithMobula(
  tokens: TokenInfo[],
  apiKey: string
): Promise<TokenInfo[]> {
  if (!tokens.length) return tokens;
  const mints = Array.from(new Set(tokens.map((t) => t.mint)));
  const chunks: string[][] = [];
  for (let i = 0; i < mints.length; i += MOBULA_ADDR_CHUNK) {
    chunks.push(mints.slice(i, i + MOBULA_ADDR_CHUNK));
  }

  const merged = new Map<
    string,
    { logo?: string; name?: string; symbol?: string; twitter?: string; website?: string; telegram?: string }
  >();

  for (let i = 0; i < chunks.length; i += MOBULA_PARALLEL) {
    const batch = chunks.slice(i, i + MOBULA_PARALLEL);
    const maps = await Promise.all(batch.map((c) => fetchMobulaChunk(c, apiKey)));
    for (const m of maps) {
      m.forEach((v, k) => merged.set(k, v));
    }
  }

  return tokens.map((t) => {
    const m = merged.get(t.mint);
    if (!m) return t;
    const imageUrl = (t.imageUrl && t.imageUrl.trim()) || m.logo || '';
    const httpsLogo = !!(m.logo && /^https?:\/\//i.test(m.logo));
    const socials = [...(t.socials || [])];
    const push = (type: string, url: string) => {
      if (!url || socials.some((s) => s.type === type)) return;
      socials.push({ type, url });
    };
    if (m.twitter) push('twitter', m.twitter.startsWith('http') ? m.twitter : `https://twitter.com/${m.twitter.replace('@', '')}`);
    if (m.telegram) push('telegram', m.telegram.startsWith('http') ? m.telegram : `https://t.me/${m.telegram.replace('@', '')}`);
    const websites = [...(t.websites || [])];
    if (m.website && /^https?:\/\//i.test(m.website) && !websites.includes(m.website)) {
      websites.push(m.website);
    }
    return {
      ...t,
      name: m.name && m.name.trim() && m.name !== 'Unknown' ? m.name : t.name,
      symbol: m.symbol && m.symbol.trim() ? m.symbol.slice(0, 16) : t.symbol,
      imageUrl,
      hasDexProfileImage: t.hasDexProfileImage === true || httpsLogo,
      socials,
      websites,
    };
  });
}

const SOURCES: TokenSource[] = [
  'lux',
  'pumpfun',
  'moonshot',
  'raydium',
  'jupiter',
  'meteora',
  'orca',
  'other',
];

function coerceSource(v: unknown): TokenSource {
  return typeof v === 'string' && SOURCES.includes(v as TokenSource) ? (v as TokenSource) : 'other';
}

function coerceStatus(v: unknown): TokenInfo['status'] {
  return v === 'bonding' || v === 'graduating' || v === 'graduated' ? v : 'graduated';
}

/** Accept partial rows from an external indexer / relay. */
function coerceFeedEntry(raw: unknown): TokenInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const mint = r.mint;
  if (typeof mint !== 'string' || mint.length < 32) return null;
  let createdAt = UNKNOWN_PAIR_CREATED_AT;
  if (typeof r.createdAt === 'number' && r.createdAt > 0) {
    createdAt = new Date(r.createdAt).toISOString();
  } else if (typeof r.createdAt === 'string' && r.createdAt) {
    const ts = new Date(r.createdAt).getTime();
    if (Number.isFinite(ts) && ts > 946684800000) createdAt = r.createdAt;
  }
  return {
    mint,
    name: typeof r.name === 'string' ? r.name : 'Unknown',
    symbol: typeof r.symbol === 'string' ? String(r.symbol).slice(0, 32) : '???',
    imageUrl: typeof r.imageUrl === 'string' ? r.imageUrl : '',
    hasDexProfileImage:
      r.hasDexProfileImage === true ||
      (typeof r.imageUrl === 'string' && /^https?:\/\//i.test(r.imageUrl)),
    description: typeof r.description === 'string' ? r.description : '',
    creator: typeof r.creator === 'string' ? r.creator : '',
    marketCap: typeof r.marketCap === 'number' && Number.isFinite(r.marketCap) ? r.marketCap : 0,
    price: typeof r.price === 'number' && Number.isFinite(r.price) ? r.price : 0,
    change24h: typeof r.change24h === 'number' && Number.isFinite(r.change24h) ? r.change24h : 0,
    volume24h: typeof r.volume24h === 'number' && Number.isFinite(r.volume24h) ? r.volume24h : 0,
    high24h: typeof r.high24h === 'number' && Number.isFinite(r.high24h) ? r.high24h : 0,
    low24h: typeof r.low24h === 'number' && Number.isFinite(r.low24h) ? r.low24h : 0,
    holders: typeof r.holders === 'number' && Number.isFinite(r.holders) ? r.holders : 0,
    supply: typeof r.supply === 'number' && Number.isFinite(r.supply) ? r.supply : 1_000_000_000,
    status: coerceStatus(r.status),
    createdAt,
    source: coerceSource(r.source),
    dexId: typeof r.dexId === 'string' ? r.dexId : 'unknown',
    txCount: typeof r.txCount === 'number' ? r.txCount : undefined,
    pairAddress: typeof r.pairAddress === 'string' ? r.pairAddress : undefined,
    dexUrl: typeof r.dexUrl === 'string' ? r.dexUrl : undefined,
    websites: Array.isArray(r.websites) ? (r.websites as string[]) : undefined,
    socials: Array.isArray(r.socials) ? (r.socials as { type: string; url: string }[]) : undefined,
    quoteSymbol: typeof r.quoteSymbol === 'string' ? r.quoteSymbol : undefined,
    changeM5: typeof r.changeM5 === 'number' ? r.changeM5 : undefined,
    changeH1: typeof r.changeH1 === 'number' ? r.changeH1 : undefined,
    changeH6: typeof r.changeH6 === 'number' ? r.changeH6 : undefined,
  };
}

/**
 * Optional JSON feed (your indexer, Axiom relay, etc.): GET URL must return
 * `{ "tokens": [ ...partial rows ] }` or a bare array. Merged with DexScreener rows by mint.
 */
export async function mergeFluxCustomFeed(tokens: TokenInfo[], feedUrl: string): Promise<TokenInfo[]> {
  const trimmed = feedUrl.trim();
  if (!trimmed.startsWith('http')) return tokens;
  const res = await fetch(trimmed, {
    headers: { Accept: 'application/json' },
    next: { revalidate: 0 },
  });
  if (!res.ok) return tokens;
  const json = (await res.json()) as { tokens?: unknown[] } | unknown[];
  const extra = Array.isArray(json) ? json : json?.tokens;
  if (!Array.isArray(extra) || !extra.length) return tokens;
  const normalized = extra.map(coerceFeedEntry).filter(Boolean) as TokenInfo[];
  return dedupeByMint([...tokens, ...normalized]);
}

export type FluxProviderEnv = {
  heliusApiKey?: string;
  mobulaApiKey?: string;
  customFeedUrl?: string;
};

/** Run all configured providers (fail-soft per provider). */
export async function runFluxProviders(
  tokens: TokenInfo[],
  env: FluxProviderEnv
): Promise<TokenInfo[]> {
  let out = tokens;
  try {
    if (env.heliusApiKey) out = await enrichTokensWithHelius(out, env.heliusApiKey);
  } catch {
    /* ignore */
  }
  try {
    if (env.mobulaApiKey) out = await enrichTokensWithMobula(out, env.mobulaApiKey);
  } catch {
    /* ignore */
  }
  try {
    if (env.customFeedUrl) out = await mergeFluxCustomFeed(out, env.customFeedUrl);
  } catch {
    /* ignore */
  }
  return out;
}
