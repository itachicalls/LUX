import type { TokenInfo } from '@/stores/tokens';

/** Strip @ and lowercase for API / comparisons */
export function normalizeXHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim().replace(/^@+/, '');
  // X usernames: conservative max for route validation (API returns canonical form).
  if (!/^[a-zA-Z0-9_]{1,30}$/.test(t)) return null;
  return t.toLowerCase();
}

export function extractTwitterHandleFromUrl(url: string): string | null {
  const u = (url || '').trim();
  if (!u) return null;
  try {
    const noProto = u.replace(/^https?:\/\//i, '');
    const m = noProto.match(/^(?:www\.)?(?:x|twitter)\.com\/@?([a-zA-Z0-9_]{1,30})(?:\/|\?|#|$)/i);
    if (m) return normalizeXHandle(m[1]);
  } catch {
    /* ignore */
  }
  return null;
}

/** First X / Twitter URL on the token Dex profile */
export function getTwitterHandleFromToken(token: TokenInfo | undefined): string | null {
  if (!token?.socials?.length) return null;
  for (const s of token.socials) {
    const url = s.url || '';
    const typ = (s.type || '').toLowerCase();
    if (typ === 'twitter' || /(?:^|\.)x\.com\//i.test(url) || /twitter\.com/i.test(url)) {
      const h = extractTwitterHandleFromUrl(url);
      if (h) return h;
    }
  }
  for (const s of token.socials) {
    const h = extractTwitterHandleFromUrl(s.url || '');
    if (h) return h;
  }
  return null;
}
