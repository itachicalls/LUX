import { NextRequest, NextResponse } from 'next/server';
import { getMobulaLogoForMint } from '@/lib/fluxProviders';
import { getStaticMintLogoUrls, uiAvatarFallbackUrl } from '@/lib/tokenLogoCandidates';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEX_TOKENS = 'https://api.dexscreener.com/tokens/v1/solana';

function sniffImageMime(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf);
  if (u.length >= 4 && u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) return 'image/png';
  if (u.length >= 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff) return 'image/jpeg';
  if (u.length >= 12 && u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46) return 'image/webp';
  if (u.length >= 4 && u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46) return 'image/gif';
  return 'image/png';
}

async function pipeRemoteImage(url: string): Promise<Response | null> {
  try {
    const r = await fetch(url, {
      headers: { Accept: 'image/*,*/*', 'User-Agent': 'LuxTerminal/1.0' },
      redirect: 'follow',
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) return null;
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const buf = await r.arrayBuffer();
    if (buf.byteLength < 80) return null;
    if (!ct.includes('image') && !ct.includes('octet-stream') && !ct.includes('binary')) {
      return null;
    }
    const mime =
      ct.includes('octet-stream') || ct.includes('binary') ? sniffImageMime(buf) : ct.split(';')[0].trim() || 'image/png';
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'public, max-age=600, stale-while-revalidate=86400',
      },
    });
  } catch {
    return null;
  }
}

async function dexScreenerProfileUrls(mint: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const res = await fetch(`${DEX_TOKENS}/${encodeURIComponent(mint)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return out;
    const j = (await res.json()) as {
      pairs?: { info?: { imageUrl?: string; icon?: string } }[];
    };
    const pairs = j.pairs || [];
    for (const pair of pairs) {
      const raw = [pair.info?.imageUrl, pair.info?.icon]
        .map((x) => (typeof x === 'string' ? x.trim() : ''))
        .find((x) => /^https?:\/\//i.test(x));
      if (raw && !out.includes(raw)) out.push(raw);
    }
  } catch {
    /* ignore */
  }
  return out;
}

export async function GET(req: NextRequest, { params }: { params: { mint: string } }) {
  const mint = decodeURIComponent(params.mint || '').trim();
  const symbol = (req.nextUrl.searchParams.get('s') || '?').trim().slice(0, 12) || '?';
  const primaryQ = req.nextUrl.searchParams.get('p');

  if (!mint || mint.length < 20) {
    return NextResponse.json({ error: 'invalid mint' }, { status: 400 });
  }

  const tryPrimary = async (raw: string) => {
    const p = raw.trim();
    if (!/^https?:\/\//i.test(p)) return null;
    let img = await pipeRemoteImage(p);
    if (img) return img;
    const proxied = `https://images.weserv.nl/?url=${encodeURIComponent(p)}&w=128&h=128&fit=cover&output=png`;
    img = await pipeRemoteImage(proxied);
    return img;
  };

  if (primaryQ && primaryQ.length < 2000) {
    const img = await tryPrimary(primaryQ);
    if (img) return img;
  }

  for (const u of await dexScreenerProfileUrls(mint)) {
    const img = await tryPrimary(u);
    if (img) return img;
  }

  const mobulaKey = process.env.MOBULA_API_KEY?.trim();
  if (mobulaKey) {
    const mob = await getMobulaLogoForMint(mint, mobulaKey);
    if (mob) {
      const img = await tryPrimary(mob);
      if (img) return img;
    }
  }

  for (const u of getStaticMintLogoUrls(mint)) {
    const img = await pipeRemoteImage(u);
    if (img) return img;
  }

  const fallback = uiAvatarFallbackUrl(symbol, mint);
  return NextResponse.redirect(fallback, 302);
}
