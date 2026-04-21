import { NextRequest, NextResponse } from 'next/server';

const DEX_BASE = 'https://api.dexscreener.com';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q') || '';
  const action = searchParams.get('action') || 'search';

  try {
    let url: string;

    if (action === 'profiles') {
      url = `${DEX_BASE}/token-profiles/latest/v1`;
    } else if (action === 'boosts') {
      url = `${DEX_BASE}/token-boosts/top/v1`;
    } else {
      url = `${DEX_BASE}/latest/dex/search?q=${encodeURIComponent(query)}`;
    }

    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 30 },
    });

    if (!res.ok) {
      return NextResponse.json({ error: `DexScreener ${res.status}` }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to fetch' }, { status: 500 });
  }
}
