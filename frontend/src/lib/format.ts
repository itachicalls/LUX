export function formatPrice(n: number, decimals?: number): string {
  if (n === 0) return '$0.00';
  const abs = Math.abs(n);
  if (abs < 0.000001) {
    const str = abs.toFixed(12);
    const match = str.match(/^0\.(0+)(\d{4})/);
    if (match) {
      const zeros = match[1].length;
      const sig = match[2];
      return `${n < 0 ? '-' : ''}$0.0${subscriptZeros(zeros)}${sig}`;
    }
  }
  if (abs < 0.01) return `$${n.toFixed(decimals ?? 6)}`;
  if (abs < 1) return `$${n.toFixed(decimals ?? 4)}`;
  if (abs < 1000) return `$${n.toFixed(decimals ?? 2)}`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function subscriptZeros(count: number): string {
  const subscripts = '₀₁₂₃₄₅₆₇₈₉';
  return String(count)
    .split('')
    .map((d) => subscripts[parseInt(d)])
    .join('');
}

export function formatNumber(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(2)}K`;
  if (abs >= 1) return `${sign}${abs.toFixed(2)}`;
  return `${sign}${abs.toFixed(4)}`;
}

export function formatSOL(lamports: number): string {
  const sol = lamports / 1_000_000_000;
  return `${sol.toFixed(4)} SOL`;
}

export function formatPnL(n: number): string {
  const prefix = n >= 0 ? '+' : '';
  return `${prefix}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPercent(n: number): string {
  const prefix = n >= 0 ? '+' : '';
  return `${prefix}${n.toFixed(2)}%`;
}

export function shortenAddress(addr: string, chars: number = 4): string {
  if (!addr) return '';
  if (addr.length <= chars * 2 + 3) return addr;
  return `${addr.slice(0, chars)}...${addr.slice(-chars)}`;
}

export function timeAgo(date: Date | string | number): string {
  const now = Date.now();
  const then = new Date(date).getTime();
  const diff = Math.max(0, now - then);
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatLeverage(n: number): string {
  return `${n}x`;
}

export function formatUSD(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
