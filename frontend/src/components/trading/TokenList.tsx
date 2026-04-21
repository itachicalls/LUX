'use client';

import { useMemo, useCallback } from 'react';
import clsx from 'clsx';
import Panel from '@/components/terminal/Panel';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatNumber, formatPercent, timeAgo } from '@/lib/format';
import { isFreshBondingLaunch } from '@/lib/newDeploy';

type FilterTab = 'all' | 'new' | 'graduating' | 'graduated';

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'new', label: 'New' },
  { key: 'graduating', label: 'Graduating' },
  { key: 'graduated', label: 'Graduated' },
  { key: 'all', label: 'All' },
];

function MiniSparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const h = 16;
  const w = 40;
  const step = w / (data.length - 1);
  const points = data
    .map((v, i) => `${i * step},${h - ((v - min) / range) * h}`)
    .join(' ');

  return (
    <svg width={w} height={h} className="shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke={positive ? '#00ff41' : '#ff073a'}
        strokeWidth="1.5"
      />
    </svg>
  );
}

function generateSparklineData(change: number): number[] {
  const points: number[] = [];
  let val = 100;
  for (let i = 0; i < 12; i++) {
    val += (Math.random() - 0.45) * 5;
    points.push(val);
  }
  const target = 100 * (1 + change / 100);
  const adjustment = target - points[points.length - 1];
  for (let i = 0; i < points.length; i++) {
    points[i] += (adjustment * i) / (points.length - 1);
  }
  return points;
}

function TokenRow({
  token,
  rank,
  isSelected,
  onClick,
}: {
  token: TokenInfo;
  rank: number;
  isSelected: boolean;
  onClick: () => void;
}) {
  const sparkline = useMemo(
    () => generateSparklineData(token.change24h),
    [token.change24h]
  );

  return (
    <button
      onClick={onClick}
      className={clsx(
        'w-full flex items-center gap-2 px-2 py-1.5 text-[11px] hover:bg-white/[0.03] transition-colors text-left',
        isSelected && 'bg-lux-blue/[0.07] border-l-2 border-l-lux-blue',
        !isSelected && 'border-l-2 border-l-transparent'
      )}
    >
      <span className="w-5 text-lux-dim text-right tabular-nums">{rank}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-lux-text font-medium truncate">
            {token.symbol}
          </span>
          <span
            className={clsx(
              'text-[9px] px-1 py-0.5 rounded-sm',
              token.status === 'graduated'
                ? 'bg-lux-green/10 text-lux-green'
                : token.status === 'graduating'
                ? 'bg-lux-yellow/10 text-lux-yellow'
                : 'bg-lux-blue/10 text-lux-blue'
            )}
          >
            {token.status === 'graduated'
              ? 'GRAD'
              : token.status === 'graduating'
              ? 'GRAD~'
              : 'BOND'}
          </span>
        </div>
        <span className="text-[10px] text-lux-dim truncate block">
          {token.name}
        </span>
      </div>
      <div className="text-right shrink-0">
        <div className="text-lux-text tabular-nums">
          {formatPrice(token.price)}
        </div>
        <div
          className={clsx(
            'text-[10px] tabular-nums',
            token.change24h >= 0 ? 'text-lux-green' : 'text-lux-red'
          )}
        >
          {formatPercent(token.change24h)}
        </div>
      </div>
      <div className="text-right shrink-0 hidden xl:block">
        <div className="text-[10px] text-lux-dim">MCap</div>
        <div className="text-[10px] text-lux-muted tabular-nums">
          ${formatNumber(token.marketCap)}
        </div>
      </div>
      <MiniSparkline data={sparkline} positive={token.change24h >= 0} />
    </button>
  );
}

export default function TokenList() {
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const setSelectedMint = useTradingStore((s) => s.setSelectedMint);
  const filter = useTokenStore((s) => s.filter);
  const setFilter = useTokenStore((s) => s.setFilter);
  const allTokens = useTokenStore((s) => s.getTokenList());
  const trending = useTokenStore((s) => s.trending);

  const filteredTokens = useMemo(() => {
    let list = [...allTokens];
    if (filter === 'new') {
      list = list.filter(isFreshBondingLaunch);
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } else if (filter === 'graduating') {
      list = list.filter((t) => t.status === 'graduating');
    } else if (filter === 'graduated') {
      list = list.filter((t) => t.status === 'graduated');
    } else {
      list.sort((a, b) => b.volume24h - a.volume24h);
    }
    return list;
  }, [allTokens, filter]);

  const trendingTokens = useMemo(() => {
    return trending
      .map((mint) => allTokens.find((t) => t.mint === mint))
      .filter(Boolean) as TokenInfo[];
  }, [trending, allTokens]);

  const handleSelect = useCallback(
    (token: TokenInfo) => {
      setSelectedMint(token.mint, token.symbol);
    },
    [setSelectedMint]
  );

  const headerRight = (
    <div className="flex items-center gap-0.5">
      {FILTER_TABS.map((tab) => (
        <button
          key={tab.key}
          onClick={() => setFilter(tab.key)}
          className={clsx(
            'text-[9px] px-1.5 py-0.5 rounded-sm transition-colors uppercase tracking-wider',
            filter === tab.key
              ? 'bg-lux-blue/20 text-lux-blue'
              : 'text-lux-dim hover:text-lux-muted'
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  return (
    <Panel title="TOKENS" headerRight={headerRight} noPadding className="h-full">
      {trendingTokens.length > 0 && filter === 'all' && (
        <div className="border-b border-lux-border">
          <div className="px-2 py-1">
            <span className="text-[9px] text-lux-yellow tracking-wider uppercase">
              ▲ Trending
            </span>
          </div>
          {trendingTokens.map((token, i) => (
            <TokenRow
              key={token.mint}
              token={token}
              rank={i + 1}
              isSelected={selectedMint === token.mint}
              onClick={() => handleSelect(token)}
            />
          ))}
          <div className="border-b border-lux-border/50" />
        </div>
      )}

      <div className="flex items-center gap-3 px-2 py-1 text-[9px] text-lux-dim border-b border-lux-border/50 uppercase tracking-wider">
        <span className="w-5 text-right">#</span>
        <span className="flex-1">Token</span>
        <span className="text-right">Price</span>
        <span className="text-right hidden xl:block">MCap</span>
        <span className="w-10" />
      </div>

      <div className="overflow-y-auto flex-1">
        {filteredTokens.map((token, i) => (
          <TokenRow
            key={token.mint}
            token={token}
            rank={i + 1}
            isSelected={selectedMint === token.mint}
            onClick={() => handleSelect(token)}
          />
        ))}
        {filteredTokens.length === 0 && (
          <div className="flex items-center justify-center py-8 text-[11px] text-lux-dim">
            No tokens found
          </div>
        )}
      </div>
    </Panel>
  );
}
