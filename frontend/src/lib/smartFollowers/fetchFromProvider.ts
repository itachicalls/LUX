/**
 * Lux does **not** call the X (Twitter) developer API. At scale, you supply real social-graph data
 * from your own pipeline: licensed vendor, batch ETL, browser session collector, on-prem crawl you
 * own — whatever is legal for your use case. This client only does server-to-server HTTP to **your**
 * endpoint and intersects the returned handles with `registry.ts`.
 *
 * **Recommended production shape (cached lookups):**
 * - Ingest (batch / careful collection) writes rows like `(target_handle, follower_handle, snapshot_at)` or a
 *   materialized `follower_handles[]` per target in your DB.
 * - Your `LUX_SMART_FOLLOWER_PROVIDER` handler does `SELECT … WHERE lower(target) = $handle` and returns
 *   `{ followerUsernames: string[] }` from that cache only (no live scrape in the request path).
 * - Lux then does **registry ∩ followerUsernames** — same as today, no synthetic KOL rows.
 *
 * ## Contract
 *
 * `LUX_SMART_FOLLOWER_PROVIDER_URL` = full URL (POST). Optional `LUX_SMART_FOLLOWER_PROVIDER_KEY` = Bearer.
 *
 * **Request (JSON):**
 * `{ "handle": "sacramosa" }`  (lowercased, no @)
 *
 * **Response 200 (JSON) — one of:**
 *
 * A) `followerUsernames`: `string[]` — X (or your source) usernames; Lux does **registry ∩ this set** only.
 * B) `smartHandles`: `string[]` — you already pre-filtered to your smart set; Lux still re-intersects
 *    with the Lux registry (drops unknown handles).
 *
 * Do **not** return fabricated lists; empty array is valid.
 */
export type ProviderResponseJson = {
  targetDisplayName?: string;
  followerUsernames?: string[];
  smartHandles?: string[];
};

export type ProviderResult =
  | { ok: true; usernames: string[]; targetName?: string }
  | { ok: false; error: string; status: number };

export async function fetchSmartFollowerUsernamesFromProvider(handle: string): Promise<ProviderResult> {
  const url = process.env.LUX_SMART_FOLLOWER_PROVIDER_URL?.trim();
  if (!url) {
    return { ok: false, error: 'LUX_SMART_FOLLOWER_PROVIDER_URL is not set', status: 503 };
  }

  const key = process.env.LUX_SMART_FOLLOWER_PROVIDER_KEY?.trim();
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 60_000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ handle }),
      cache: 'no-store',
      signal: ac.signal,
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return { ok: false, error: 'Provider did not return valid JSON', status: 502 };
    }

    if (!res.ok) {
      const errMsg =
        (typeof data === 'object' && data && 'error' in data && typeof (data as { error: string }).error === 'string'
          ? (data as { error: string }).error
          : null) || `Provider HTTP ${res.status}`;
      return { ok: false, error: errMsg, status: 502 };
    }

    if (typeof data !== 'object' || data === null) {
      return { ok: false, error: 'Provider JSON must be an object', status: 502 };
    }

    const b = data as ProviderResponseJson;
    const hasA = Array.isArray(b.followerUsernames);
    const hasS = Array.isArray(b.smartHandles);
    if (hasA && hasS) {
      return {
        ok: false,
        error: 'Response must include only one of: followerUsernames, smartHandles',
        status: 502,
      };
    }
    const norm = (u: string) => String(u).replace(/^@/, '').trim();
    if (hasA) {
      return {
        ok: true,
        usernames: b.followerUsernames!.map(norm).filter(Boolean),
        targetName: b.targetDisplayName,
      };
    }
    if (hasS) {
      return {
        ok: true,
        usernames: b.smartHandles!.map(norm).filter(Boolean),
        targetName: b.targetDisplayName,
      };
    }
    return { ok: false, error: 'Response must include followerUsernames or smartHandles array', status: 502 };
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      return { ok: false, error: 'Provider request timed out (60s)', status: 504 };
    }
    return { ok: false, error: e instanceof Error ? e.message : 'Provider request failed', status: 502 };
  } finally {
    clearTimeout(t);
  }
}
