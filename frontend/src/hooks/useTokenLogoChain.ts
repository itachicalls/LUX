'use client';

import { useEffect, useMemo, useState } from 'react';

/**
 * Same-origin logo URL — server resolves DexScreener pair art, Mobula, CDNs, then redirects to UI Avatars.
 * If the API fails, we try DexScreener `ds-data` once more directly from the client.
 */
export function useTokenLogoChain(mint: string, imageUrl?: string | null, symbol?: string | null) {
  const m = (mint || '').trim();
  const apiSrc = useMemo(() => {
    if (!m) return '';
    const qs = new URLSearchParams();
    qs.set('s', (symbol || '?').trim().slice(0, 12) || '?');
    const p = (imageUrl || '').trim();
    if (/^https?:\/\//i.test(p) && p.length < 1800) {
      qs.set('p', p);
    }
    return `/api/token-logo/${encodeURIComponent(m)}?${qs.toString()}`;
  }, [m, symbol, imageUrl]);

  const dexDirect = useMemo(
    () => (m ? `https://dd.dexscreener.com/ds-data/tokens/solana/${m}.png` : ''),
    [m]
  );

  const [tier, setTier] = useState(0);
  useEffect(() => {
    setTier(0);
  }, [apiSrc]);

  const src = tier === 0 ? apiSrc : dexDirect;
  const [busted, setBusted] = useState(false);
  useEffect(() => {
    setBusted(false);
  }, [apiSrc]);

  const hasImage = !!src && !busted;
  const imgProps = {
    src,
    key: `${tier}-${src}`,
    referrerPolicy: 'no-referrer' as const,
    loading: 'lazy' as const,
    onError: () => {
      if (tier === 0 && dexDirect) {
        setTier(1);
        return;
      }
      setBusted(true);
    },
  };

  return { src, hasImage, imgProps, exhausted: busted };
}
