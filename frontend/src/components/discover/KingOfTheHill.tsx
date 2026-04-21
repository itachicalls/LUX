'use client';

import { useMemo } from 'react';
import clsx from 'clsx';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatNumber, formatPercent } from '@/lib/format';
import { pickSurgeLeader } from '@/lib/pickSurgeLeader';
import { useTokenLogoChain } from '@/hooks/useTokenLogoChain';

interface KingOfTheHillProps {
  onSelectToken: (token: TokenInfo) => void;
}

function hashMint(mint: string): number {
  let hash = 0;
  for (let i = 0; i < mint.length; i++) { hash = (hash << 5) - hash + mint.charCodeAt(i); hash |= 0; }
  return Math.abs(hash);
}

function generateSparkline(seed: number): number[] {
  const data: number[] = [];
  let value = 50 + (seed % 30);
  for (let i = 0; i < 24; i++) {
    value = Math.max(10, Math.min(90, value + Math.sin(seed * (i + 1) * 0.3) * 15 * 0.3 + Math.cos(seed * i * 0.7) * 8 * 0.3));
    data.push(value);
  }
  return data;
}

function SurgeKingAvatar({ king }: { king: TokenInfo }) {
  const h = hashMint(king.mint);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40 + (h % 60)) % 360;
  const { hasImage, imgProps } = useTokenLogoChain(king.mint, king.imageUrl, king.symbol);

  return (
    <div className="w-12 h-12 rounded-full flex items-center justify-center overflow-hidden border border-white/10 bg-black/20">
      {hasImage ? (
        <img
          {...imgProps}
          alt={king.symbol}
          className="w-full h-full object-cover rounded-full"
        />
      ) : (
        <div
          className="w-full h-full flex items-center justify-center rounded-full"
          style={{ background: `linear-gradient(135deg, hsl(${hue1}, 65%, 35%), hsl(${hue2}, 75%, 22%))` }}
        >
          <span className="text-white font-bold text-base">{king.symbol.slice(0, 2)}</span>
        </div>
      )}
    </div>
  );
}

function sparklineToPath(data: number[], width: number, height: number): string {
  if (data.length < 2) return '';
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const step = width / (data.length - 1);
  return data.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

/** Short path from DexScreener multi-horizon changes (no fake RNG). */
function momentumSparkPath(t: TokenInfo, width: number, height: number): string {
  const raw = [
    t.changeM5 ?? 0,
    t.changeH1 ?? t.changeM5 ?? 0,
    t.changeH6 ?? t.changeH1 ?? 0,
    t.change24h ?? 0,
  ];
  const maxAbs = Math.max(6, ...raw.map((x) => Math.abs(x)));
  const norm = raw.map((x) => 50 + (x / maxAbs) * 38);
  return sparklineToPath(norm, width, height);
}

export default function KingOfTheHill({ onSelectToken }: KingOfTheHillProps) {
  const tokens = useTokenStore((s) => s.getTokenList());
  const prices = useTokenStore((s) => s.prices);
  const loading = useTokenStore((s) => s.loading);

  const mergedTokens = useMemo(() => {
    return tokens.map((t) => {
      const p = prices.get(t.mint);
      if (!p) return t;
      return {
        ...t,
        price: p.price,
        change24h: p.change24h,
        volume24h: p.volume24h,
      };
    });
  }, [tokens, prices]);

  const king = useMemo(() => pickSurgeLeader(mergedTokens), [mergedTokens]);

  if (loading && !king) {
    return (
      <div className="rounded-lg overflow-hidden bg-[#0e0e0e] border border-[#1a1a1a] font-mono animate-pulse">
        <div className="flex items-center gap-5 p-4">
          <div className="w-12 h-12 rounded-lg bg-[#1a1a1a]" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-24 rounded bg-[#1a1a1a]" />
            <div className="h-6 w-32 rounded bg-[#1a1a1a]" />
            <div className="h-3 w-48 rounded bg-[#1a1a1a]" />
          </div>
        </div>
      </div>
    );
  }

  if (!king) {
    return (
      <div className="rounded-lg overflow-hidden bg-[#0e0e0e] border border-[#1a1a1a] font-mono">
        <div className="flex flex-col items-center justify-center py-8 gap-2 px-4 text-center">
          <span className="text-2xl opacity-50">📡</span>
          <span className="text-lux-muted text-xs font-semibold uppercase tracking-wider">
            {loading && tokens.length === 0 ? 'Loading tape…' : 'No surge leader'}
          </span>
          {!loading && tokens.length > 0 && (
            <span className="text-lux-dim text-[10px] max-w-sm leading-relaxed">
              Surge needs strong momentum plus enough liquidity. Widen sources or wait for the next poll.
            </span>
          )}
        </div>
      </div>
    );
  }

  const h = hashMint(king.mint);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40 + (h % 60)) % 360;
  const positive = king.change24h >= 0;
  const hasHorizonData =
    king.changeM5 != null || king.changeH1 != null || king.changeH6 != null;
  const sparkPath = hasHorizonData
    ? momentumSparkPath(king, 120, 40)
    : sparklineToPath(generateSparkline(h), 120, 40);
  const twitter = king.socials?.find((s) => s.type === 'twitter');
  const telegram = king.socials?.find((s) => s.type === 'telegram');

  function handleTrade() {
    useTradingStore.getState().setSelectedMint(king!.mint, king!.symbol);
    onSelectToken(king!);
  }

  return (
    <div
      className="relative rounded-lg overflow-hidden font-mono"
      style={{ background: `linear-gradient(135deg, hsl(${hue1}, 25%, 7%) 0%, #0d0d0d 50%, hsl(${hue2}, 20%, 5%) 100%)` }}
    >
      <div className="absolute inset-0 rounded-lg pointer-events-none" style={{ padding: '1px', background: `linear-gradient(135deg, hsl(${hue1}, 60%, 35%, 0.3), rgba(255,215,0,0.15), hsl(${hue2}, 70%, 30%, 0.3))`, mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)', maskComposite: 'exclude', WebkitMaskComposite: 'xor' }} />

      <div className="relative z-10 p-4 flex items-center gap-5">
        {/* Avatar + Crown */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <span className="text-[10px] text-amber-400 font-semibold tracking-widest uppercase flex items-center gap-1">
            <span>⚡</span> SURGE
          </span>
          <SurgeKingAvatar king={king} />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-white text-lg font-bold">{king.symbol}</span>
            <span className="text-lux-dim text-xs truncate">{king.name}</span>
            {/* Social links */}
            {(twitter || telegram) && (
              <div className="flex items-center gap-2 ml-2">
                {twitter && (
                  <a href={twitter.url} target="_blank" rel="noopener noreferrer" className="text-lux-dim hover:text-[#1DA1F2] transition-colors text-[10px]">
                    𝕏
                  </a>
                )}
                {telegram && (
                  <a href={telegram.url} target="_blank" rel="noopener noreferrer" className="text-lux-dim hover:text-[#0088cc] transition-colors text-[10px]">
                    TG
                  </a>
                )}
              </div>
            )}
          </div>
          <div className="flex items-baseline gap-2.5 mb-1.5">
            <span className="text-white text-xl font-bold tabular-nums">{formatPrice(king.price)}</span>
            <span className={clsx('text-xs font-semibold tabular-nums', positive ? 'text-lux-green' : 'text-lux-red')}>
              {positive ? '▲' : '▼'} {formatPercent(king.change24h)}
            </span>
          </div>
          <div className="flex items-center gap-4 text-[10px]">
            <span className="text-lux-dim">MCap <span className="text-lux-muted tabular-nums">${formatNumber(king.marketCap)}</span></span>
            <span className="text-lux-dim">Vol <span className="text-lux-muted tabular-nums">${formatNumber(king.volume24h)}</span></span>
            {(king.txCount ?? 0) > 0 && (
              <span className="text-lux-dim">Txns <span className="text-lux-muted tabular-nums">{formatNumber(king.txCount!)}</span></span>
            )}
          </div>
        </div>

        {/* Sparkline + Trade */}
        <div className="flex flex-col items-end gap-2 shrink-0">
          <svg width="120" height="40" className="opacity-70">
            <defs>
              <linearGradient id="kothGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={positive ? '#00ff41' : '#ff073a'} stopOpacity="0.25" />
                <stop offset="100%" stopColor={positive ? '#00ff41' : '#ff073a'} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${sparkPath} L120,40 L0,40 Z`} fill="url(#kothGrad)" />
            <path d={sparkPath} fill="none" stroke={positive ? '#00ff41' : '#ff073a'} strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <button
            onClick={handleTrade}
            className="px-5 py-1.5 rounded-md text-[11px] font-bold bg-lux-green/10 text-lux-green border border-lux-green/25 hover:bg-lux-green/20 hover:shadow-[0_0_12px_rgba(0,255,65,0.1)] transition-all active:scale-[0.97]"
          >
            TRADE
          </button>
        </div>
      </div>
    </div>
  );
}
