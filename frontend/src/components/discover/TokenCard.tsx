'use client';

import { useMemo } from 'react';
import clsx from 'clsx';
import { TokenInfo, TokenSource } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatNumber, formatPercent, timeAgo } from '@/lib/format';
import { useTokenLogoChain } from '@/hooks/useTokenLogoChain';

interface TokenCardProps {
  token: TokenInfo;
  onSelect: (token: TokenInfo) => void;
}

const SOURCE_CONFIG: Record<TokenSource, { label: string; color: string; bg: string; border: string }> = {
  lux: { label: 'LUX', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  pumpfun: { label: 'PUMP', color: 'text-pink-400', bg: 'bg-pink-500/10', border: 'border-pink-500/20' },
  moonshot: { label: 'MOON', color: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
  raydium: { label: 'RAY', color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
  jupiter: { label: 'JUP', color: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/20' },
  meteora: { label: 'MET', color: 'text-fuchsia-400', bg: 'bg-fuchsia-500/10', border: 'border-fuchsia-500/20' },
  orca: { label: 'ORC', color: 'text-sky-400', bg: 'bg-sky-500/10', border: 'border-sky-500/20' },
  other: { label: 'DEX', color: 'text-lux-muted', bg: 'bg-white/5', border: 'border-lux-border/40' },
};

function hashMint(mint: string): number {
  let hash = 0;
  for (let i = 0; i < mint.length; i++) {
    hash = (hash << 5) - hash + mint.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function mintToGradient(mint: string): string {
  const h = hashMint(mint);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40 + (h % 60)) % 360;
  return `linear-gradient(135deg, hsl(${hue1}, 65%, 35%), hsl(${hue2}, 75%, 20%))`;
}

function generateSparkline(seed: number): number[] {
  const data: number[] = [];
  let val = 50;
  for (let i = 0; i < 20; i++) {
    val += Math.sin(seed * (i + 1) * 0.4) * 8 + (Math.cos(seed * i * 0.7) * 4);
    val = Math.max(10, Math.min(90, val));
    data.push(val);
  }
  return data;
}

function MiniSparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const w = 80;
  const h = 28;
  const step = w / (data.length - 1);

  const points = data.map((v, i) => ({
    x: i * step,
    y: h - ((v - min) / range) * (h - 4) - 2,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  const color = positive ? '#00ff41' : '#ff073a';

  return (
    <svg width={w} height={h} className="shrink-0">
      <defs>
        <linearGradient id={`sg-${positive ? 'g' : 'r'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.2" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#sg-${positive ? 'g' : 'r'})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TwitterIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <path d="M11.944 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 01.171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

function GlobeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
    </svg>
  );
}

export default function TokenCard({ token, onSelect }: TokenCardProps) {
  const { hasImage, imgProps } = useTokenLogoChain(token.mint, token.imageUrl, token.symbol);

  const isNew = Date.now() - new Date(token.createdAt).getTime() < 10 * 60 * 1000;
  const isBonding = token.status === 'bonding' || token.status === 'graduating';
  const tierCap = token.status === 'bonding' ? 16_000 : 72_000;
  const bondingProgress = isBonding ? Math.min(100, (token.marketCap / tierCap) * 100) : 0;
  const changePositive = token.change24h >= 0;
  const gradient = useMemo(() => mintToGradient(token.mint), [token.mint]);
  const sparkData = useMemo(() => generateSparkline(hashMint(token.mint)), [token.mint]);
  const src = SOURCE_CONFIG[token.source] || SOURCE_CONFIG.other;

  const twitter = token.socials?.find((s) => s.type === 'twitter');
  const telegram = token.socials?.find((s) => s.type === 'telegram');
  const website = token.websites?.[0];
  const hasSocials = twitter || telegram || website;

  const statusBadge = {
    bonding: { label: 'BONDING', cls: 'text-sky-400 bg-sky-500/10 border-sky-500/20' },
    graduating: { label: 'GRADUATING', cls: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
    graduated: { label: 'LIVE', cls: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
  }[token.status];

  function handleClick() {
    useTradingStore.getState().setSelectedMint(token.mint, token.symbol);
    onSelect(token);
  }

  return (
    <button
      onClick={handleClick}
      className={clsx(
        'relative flex flex-col p-3 rounded-lg',
        'bg-[#111111] border border-[#1a1a1a]',
        'transition-all duration-200 ease-out cursor-pointer text-left group',
        'hover:border-[#2a2a2a] hover:bg-[#141414] hover:shadow-lg hover:shadow-black/30',
        'focus:outline-none focus:ring-1 focus:ring-lux-blue/30',
        'w-full font-mono'
      )}
    >
      {isNew && (
        <span className="absolute top-2 right-2 flex h-2 w-2 z-10">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-lux-green opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-lux-green" />
        </span>
      )}

      {/* Header: Avatar + Symbol + Source */}
      <div className="flex items-center gap-2.5 mb-2">
        <div
          className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center overflow-hidden"
          style={hasImage ? undefined : { background: gradient }}
        >
          {hasImage ? (
            <img {...imgProps} alt={token.symbol} className="w-full h-full object-cover rounded-full" />
          ) : (
            <span className="text-white font-bold text-xs select-none">
              {token.symbol.slice(0, 2)}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-white font-semibold text-[13px] truncate">{token.symbol}</span>
            <span className={clsx('text-[8px] px-1.5 py-0.5 rounded border font-medium', src.color, src.bg, src.border)}>
              {src.label}
            </span>
          </div>
          <p className="text-lux-dim text-[10px] truncate leading-tight">{token.name}</p>
        </div>
      </div>

      {/* Price + Change + Sparkline */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex flex-col">
          <span className="text-white text-sm font-semibold tabular-nums">{formatPrice(token.price)}</span>
          <span className={clsx('text-[11px] font-medium tabular-nums', changePositive ? 'text-lux-green' : 'text-lux-red')}>
            {changePositive ? '▲' : '▼'} {formatPercent(token.change24h)}
          </span>
        </div>
        <MiniSparkline data={sparkData} positive={changePositive} />
      </div>

      {/* Stats row */}
      <div className="flex items-center justify-between text-[9px] text-lux-dim mb-1.5">
        <span>MCap <span className="text-lux-muted tabular-nums">${formatNumber(token.marketCap)}</span></span>
        <span>Vol <span className="text-lux-muted tabular-nums">${formatNumber(token.volume24h)}</span></span>
      </div>

      {/* Social links + Status */}
      <div className="flex items-center justify-between">
        {hasSocials ? (
          <div className="flex items-center gap-1.5">
            {twitter && (
              <a
                href={twitter.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-lux-dim hover:text-[#1DA1F2] transition-colors p-0.5"
                title="Twitter"
              >
                <TwitterIcon />
              </a>
            )}
            {telegram && (
              <a
                href={telegram.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-lux-dim hover:text-[#0088cc] transition-colors p-0.5"
                title="Telegram"
              >
                <TelegramIcon />
              </a>
            )}
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-lux-dim hover:text-white transition-colors p-0.5"
                title="Website"
              >
                <GlobeIcon />
              </a>
            )}
          </div>
        ) : (
          <span className="text-[9px] text-lux-dim/30">No socials</span>
        )}
        <span className={clsx('text-[8px] px-1.5 py-0.5 rounded border font-medium', statusBadge.cls)}>
          {statusBadge.label}
        </span>
      </div>

      {/* Txns count */}
      {(token.txCount ?? 0) > 0 && (
        <div className="flex items-center justify-between text-[8px] text-lux-dim/60 mt-1.5">
          <span>{formatNumber(token.txCount!)} txns (24h)</span>
          <span>{timeAgo(token.createdAt)}</span>
        </div>
      )}

      {/* Bonding curve progress */}
      {isBonding && (
        <div className="mt-2">
          <div className="w-full h-1 rounded-full bg-[#1a1a1a] overflow-hidden">
            <div
              className={clsx('h-full rounded-full transition-all duration-500', bondingProgress > 80 ? 'bg-amber-400' : 'bg-lux-green')}
              style={{ width: `${bondingProgress}%` }}
            />
          </div>
          <div className="flex justify-between mt-0.5">
            <span className="text-[8px] text-lux-dim">{bondingProgress.toFixed(0)}%</span>
            <span className="text-[8px] text-lux-dim">{timeAgo(token.createdAt)}</span>
          </div>
        </div>
      )}

      {/* Hover glow */}
      <div className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ boxShadow: `inset 0 0 30px rgba(${changePositive ? '0,255,65' : '255,7,58'},0.03)` }} />
    </button>
  );
}
