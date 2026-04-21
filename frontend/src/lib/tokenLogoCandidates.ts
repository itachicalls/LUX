/**
 * Shared mint-based logo URLs + avatar fallback (used by `/api/token-logo/[mint]`).
 */

export function getStaticMintLogoUrls(mint: string): string[] {
  const m = (mint || '').trim();
  if (!m) return [];
  return [
    `https://dd.dexscreener.com/ds-data/tokens/solana/${m}.png`,
    `https://dd.dexscreener.com/ds-data/tokens/solana/${m}.webp`,
    `https://token.jup.ag/strict/${m}/logo.png`,
    `https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/${m}/logo.png`,
  ];
}

export function uiAvatarFallbackUrl(symbol: string, mint: string): string {
  const m = (mint || '').trim();
  const label = (symbol || '?').replace(/\s+/g, '').slice(0, 4) || m.slice(0, 4);
  const bg = mintToAvatarBgHex(m);
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(label)}&size=128&background=${bg}&color=f1f5f9&bold=true&format=png`;
}

function mintToAvatarBgHex(mint: string): string {
  let h = 2166136261;
  for (let i = 0; i < mint.length; i++) {
    h ^= mint.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const palette = ['1e293b', '312e81', '1e3a5f', '14532d', '713f12', '831843', '134e4a', '3b0764'];
  return palette[Math.abs(h) % palette.length] ?? '1e293b';
}
