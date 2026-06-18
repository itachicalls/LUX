import { NextResponse } from 'next/server';
import { DEV_SMART_FOLLOWER_LOOKUP } from '@/lib/smartFollowers/devProviderLookup';
import { fetchFollowerHandlesFromDb } from '@/lib/socialCache/postgres';

/**
 * **Built-in** POST provider for smart-follower lookups.
 *
 * 1. If `DATABASE_URL` is set → reads cached rows from `lux_social_follower_edges` (created by the Rust engine
 *    migration on startup, or apply the same DDL manually).
 * 2. Else → falls back to `devProviderLookup.ts` for local-only testing.
 *
 * Your batch job inserts `(target_handle, follower_handle)` rows; Lux intersects with `registry.ts` upstream.
 */
export const dynamic = 'force-dynamic';

function unauthorized() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function POST(req: Request) {
  const need = process.env.LUX_SMART_FOLLOWER_PROVIDER_KEY?.trim();
  if (need) {
    const h = req.headers.get('authorization');
    if (h !== `Bearer ${need}`) return unauthorized();
  }

  let body: { handle?: string };
  try {
    body = (await req.json()) as { handle?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const raw = (body?.handle || '').toString().trim().toLowerCase().replace(/^@/, '');
  if (!raw) {
    return NextResponse.json({ error: 'Missing handle' }, { status: 400 });
  }

  let followerUsernames: string[];
  try {
    const fromDb = await fetchFollowerHandlesFromDb(raw);
    if (fromDb !== null) {
      followerUsernames = fromDb;
    } else {
      followerUsernames = DEV_SMART_FOLLOWER_LOOKUP[raw] ?? [];
    }
  } catch {
    return NextResponse.json(
      {
        error:
          'Database read failed. Ensure Postgres is up, DATABASE_URL is correct, and table lux_social_follower_edges exists (start the engine once to run migrations, or run the DDL from engine/src/db/schema.rs).',
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ followerUsernames, targetDisplayName: raw });
}
