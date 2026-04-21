'use client';

import { useMemo, useState } from 'react';
import Panel from '@/components/terminal/Panel';
import { useTradingStore } from '@/stores/trading';
import { useTokenStore } from '@/stores/tokens';
import { formatPrice, formatPercent, formatNumber } from '@/lib/format';
import { useChartUiStore, ChartInterval } from '@/stores/chartUi';
import clsx from 'clsx';

const INTERVALS: ChartInterval[] = ['30s', '1m', '5m', '15m', '1H', '4H', '1D'];

function ToolbarBtn({
  active,
  children,
  onClick,
  title,
}: {
  active?: boolean;
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={clsx(
        'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-colors shrink-0',
        active
          ? 'bg-lux-blue/20 text-lux-blue border border-lux-blue/35'
          : 'text-lux-dim hover:text-lux-muted border border-transparent'
      )}
    >
      {children}
    </button>
  );
}

function TogglePill({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'px-2 py-0.5 rounded-full text-[8px] font-bold uppercase tracking-wider border transition-colors',
        on
          ? 'border-lux-green/40 bg-lux-green/10 text-lux-green'
          : 'border-lux-border/50 text-lux-dim hover:text-lux-muted'
      )}
    >
      {label}
    </button>
  );
}

export default function PriceChart() {
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const selectedSymbol = useTradingStore((s) => s.selectedSymbol);
  const getToken = useTokenStore((s) => s.getToken);

  const tokenData = useMemo(
    () => (selectedMint ? getToken(selectedMint) : undefined),
    [selectedMint, getToken]
  );

  const interval = useChartUiStore((s) => s.interval);
  const setInterval = useChartUiStore((s) => s.setInterval);
  const quote = useChartUiStore((s) => s.quote);
  const setQuote = useChartUiStore((s) => s.setQuote);
  const seriesMode = useChartUiStore((s) => s.seriesMode);
  const setSeriesMode = useChartUiStore((s) => s.setSeriesMode);
  const overlayMyTrades = useChartUiStore((s) => s.overlayMyTrades);
  const setOverlayMyTrades = useChartUiStore((s) => s.setOverlayMyTrades);
  const overlayOtherTrades = useChartUiStore((s) => s.overlayOtherTrades);
  const setOverlayOtherTrades = useChartUiStore((s) => s.setOverlayOtherTrades);
  const timeFilterEnabled = useChartUiStore((s) => s.timeFilterEnabled);
  const setTimeFilterEnabled = useChartUiStore((s) => s.setTimeFilterEnabled);
  const dexShowTradesOnChart = useChartUiStore((s) => s.dexShowTradesOnChart);
  const setDexShowTradesOnChart = useChartUiStore((s) => s.setDexShowTradesOnChart);

  const [showIndicators, setShowIndicators] = useState(false);

  const pairAddress = tokenData?.pairAddress;
  const hasDexChart = !!pairAddress;

  const dexEmbedUrl = useMemo(() => {
    if (!pairAddress) return null;
    const trades = dexShowTradesOnChart || overlayOtherTrades ? '1' : '0';
    return `https://dexscreener.com/solana/${pairAddress}?embed=1&theme=dark&trades=${trades}&info=0`;
  }, [pairAddress, dexShowTradesOnChart, overlayOtherTrades]);

  const headerRight = tokenData ? (
    <div className="flex items-center gap-3 text-[10px]">
      {tokenData.dexUrl && (
        <a
          href={tokenData.dexUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-lux-dim hover:text-lux-blue transition-colors flex items-center gap-1"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
          DexScreener
        </a>
      )}
    </div>
  ) : null;

  return (
    <Panel title={`${selectedSymbol}/SOL`} headerRight={headerRight} noPadding className="h-full">
      {/* Token stats bar */}
      {tokenData && (
        <div className="flex items-center gap-4 px-4 py-2 border-b border-lux-border/50 shrink-0 bg-[#0e0e0e] flex-wrap">
          {tokenData.imageUrl && (
            <img src={tokenData.imageUrl} alt={tokenData.symbol} className="w-7 h-7 rounded-md object-cover shrink-0" />
          )}

          <div className="flex items-center gap-3">
            <span className={clsx('text-xl font-bold tabular-nums', tokenData.change24h >= 0 ? 'text-lux-green' : 'text-lux-red')}>
              {seriesMode === 'mcap' ? `$${formatNumber(tokenData.marketCap)}` : formatPrice(tokenData.price)}
            </span>
            <span className={clsx('text-xs font-semibold tabular-nums', tokenData.change24h >= 0 ? 'text-lux-green' : 'text-lux-red')}>
              {tokenData.change24h >= 0 ? '+' : ''}
              {formatPercent(tokenData.change24h)}
            </span>
          </div>

          <div className="w-px h-5 bg-lux-border/30 hidden sm:block" />

          <div className="flex items-center gap-4 text-[10px] flex-wrap">
            <span className="text-lux-dim">
              MCap <span className="text-lux-muted tabular-nums">${formatNumber(tokenData.marketCap)}</span>
            </span>
            <span className="text-lux-dim">
              Vol <span className="text-lux-muted tabular-nums">${formatNumber(tokenData.volume24h)}</span>
            </span>
            {(tokenData.txCount ?? 0) > 0 && (
              <span className="text-lux-dim">
                Txns <span className="text-lux-muted tabular-nums">{formatNumber(tokenData.txCount!)}</span>
              </span>
            )}
            {tokenData.liquidityUsd != null && (
              <span className="text-lux-dim">
                Liq <span className="text-lux-muted tabular-nums">${formatNumber(tokenData.liquidityUsd)}</span>
              </span>
            )}
          </div>

          {(tokenData.socials?.length ?? 0) > 0 || (tokenData.websites?.length ?? 0) > 0 ? (
            <>
              <div className="w-px h-5 bg-lux-border/30 hidden sm:block" />
              <div className="flex items-center gap-2">
                {tokenData.socials?.map((s, i) => (
                  <a
                    key={i}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={clsx(
                      'text-lux-dim transition-colors text-[10px]',
                      s.type === 'twitter' ? 'hover:text-[#1DA1F2]' : 'hover:text-[#0088cc]'
                    )}
                  >
                    {s.type === 'twitter' ? '𝕏' : s.type === 'telegram' ? 'TG' : s.type}
                  </a>
                ))}
                {tokenData.websites?.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="text-lux-dim hover:text-white transition-colors text-[10px]">
                    Web
                  </a>
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Chart controls — Flux */}
      <div className="shrink-0 px-3 py-1.5 border-b border-lux-border/40 bg-[#0c0c0f] flex flex-col gap-1.5">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
          <span className="text-[8px] text-lux-dim uppercase tracking-wider mr-1 shrink-0">TF</span>
          {INTERVALS.map((iv) => (
            <ToolbarBtn key={iv} active={interval === iv} onClick={() => setInterval(iv)}>
              {iv}
            </ToolbarBtn>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap text-[9px]">
          <ToolbarBtn active={showIndicators} onClick={() => setShowIndicators((v) => !v)} title="Indicators (DexScreener embed)">
            ƒx
          </ToolbarBtn>
          <span className="text-lux-border/60">|</span>
          <button
            type="button"
            onClick={() => setQuote(quote === 'usd' ? 'sol' : 'usd')}
            className="px-2 py-0.5 rounded border border-lux-border/40 text-lux-dim hover:text-lux-text font-bold uppercase tracking-wider"
            title="Quote display mode for header (embed uses pair default)"
          >
            {quote === 'usd' ? 'Switch to SOL' : 'Switch to USD'}
          </button>
          <div className="flex rounded border border-lux-border/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setSeriesMode('price')}
              className={clsx(
                'px-2 py-0.5 font-bold uppercase text-[8px] tracking-wider',
                seriesMode === 'price' ? 'bg-lux-blue/20 text-lux-blue' : 'text-lux-dim hover:text-lux-muted'
              )}
            >
              Price
            </button>
            <button
              type="button"
              onClick={() => setSeriesMode('mcap')}
              className={clsx(
                'px-2 py-0.5 font-bold uppercase text-[8px] tracking-wider',
                seriesMode === 'mcap' ? 'bg-lux-blue/20 text-lux-blue' : 'text-lux-dim hover:text-lux-muted'
              )}
            >
              MCap
            </button>
          </div>
          <span className="text-lux-border/60 hidden sm:inline">|</span>
          <TogglePill on={overlayMyTrades} onClick={() => setOverlayMyTrades(!overlayMyTrades)} label="My trades" />
          <TogglePill on={overlayOtherTrades} onClick={() => setOverlayOtherTrades(!overlayOtherTrades)} label="Other trades" />
          <TogglePill on={timeFilterEnabled} onClick={() => setTimeFilterEnabled(!timeFilterEnabled)} label="Time filter" />
          <span className="flex-1 min-w-[4px]" />
          <TogglePill on={dexShowTradesOnChart} onClick={() => setDexShowTradesOnChart(!dexShowTradesOnChart)} label="Marks on chart" />
        </div>
        {showIndicators && (
          <div className="text-[8px] text-lux-dim pb-0.5">
            Interval &amp; layout are mirrored in the embed when available. Marks on chart toggles DexScreener trade prints inside the iframe.
          </div>
        )}
      </div>

      {/* Chart area */}
      <div className="flex-1 min-h-0 w-full relative">
        {hasDexChart && dexEmbedUrl ? (
          <iframe
            key={`${pairAddress}-${dexEmbedUrl}`}
            src={dexEmbedUrl}
            className="absolute inset-0 w-full h-full border-0"
            allow="clipboard-write"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center p-8">
            <div className="text-5xl opacity-20">📊</div>
            <div className="text-lux-dim text-sm">
              {selectedMint ? 'No chart data available for this token' : 'Select a token to view chart'}
            </div>
            <p className="text-lux-dim/40 text-xs max-w-sm">
              Charts are powered by DexScreener. Use the toolbar for Flux controls; embed reflects trade marks when enabled.
            </p>
          </div>
        )}
      </div>
    </Panel>
  );
}
