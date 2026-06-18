'use client';

import { useEffect, useCallback, useState, useRef } from 'react';
import TopBar from '@/components/terminal/TopBar';
import StatusBar from '@/components/terminal/StatusBar';
import clsx from 'clsx';
import PriceChart from '@/components/trading/PriceChart';
import TradePanel from '@/components/trading/TradePanel';
import PositionPanel from '@/components/trading/PositionPanel';
import TokenMetricsDrawer, {
  loadMetricsExpandedDefault,
} from '@/components/trading/TokenMetricsDrawer';
import TokenLauncher from '@/components/launch/TokenLauncher';
import SocialIntelView from '@/components/social/SocialIntelView';
import KingOfTheHill from '@/components/discover/KingOfTheHill';
import LiveTicker from '@/components/discover/LiveTicker';
import TokenGrid from '@/components/discover/TokenGrid';
import { useTokens } from '@/hooks/useTokens';
import { usePrices } from '@/hooks/usePrices';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { fetchTokenBootstrap } from '@/lib/dexscreener';

const BOOTSTRAP_POLL_DISCOVER_MS = 12_000;
const BOOTSTRAP_POLL_TRADE_MS = 55_000;

function useRealTokenData() {
  const upsertTokens = useTokenStore((s) => s.upsertTokens);
  const setTrending = useTokenStore((s) => s.setTrending);
  const setLoading = useTokenStore((s) => s.setLoading);
  const view = useTradingStore((s) => s.view);
  const pollEffectFirstRun = useRef(true);

  const mergeBootstrap = useCallback(async (cancelled: () => boolean) => {
    try {
      const tokens = await fetchTokenBootstrap();
      if (cancelled()) return;
      if (tokens.length > 0) {
        upsertTokens(tokens);
        setTrending(tokens.map((t) => t.mint));
      }
    } catch (err) {
      console.error('Failed to fetch tokens:', err);
    }
  }, [upsertTokens, setTrending]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      await mergeBootstrap(() => cancelled);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [mergeBootstrap, setLoading]);

  useEffect(() => {
    let cancelled = false;
    if (!pollEffectFirstRun.current && view === 'discover') {
      void mergeBootstrap(() => cancelled);
    }
    pollEffectFirstRun.current = false;
    const pollMs = view === 'discover' ? BOOTSTRAP_POLL_DISCOVER_MS : BOOTSTRAP_POLL_TRADE_MS;
    const poll = window.setInterval(() => {
      void mergeBootstrap(() => cancelled);
    }, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, [view, mergeBootstrap]);
}

const METRICS_COLLAPSED_H = 38;
const MIN_DOCK_H = 140;
const MIN_POSITION_H = 96;
const MIN_METRICS_PANEL_H = 160;
const DEFAULT_DOCK_H = 360;
const DEFAULT_METRICS_PANEL_H = 260;

function ResizableTrade() {
  const [dockHeight, setDockHeight] = useState(DEFAULT_DOCK_H);
  const [metricsExpanded, setMetricsExpanded] = useState(loadMetricsExpandedDefault);
  const [metricsPanelHeight, setMetricsPanelHeight] = useState(DEFAULT_METRICS_PANEL_H);

  const draggingDock = useRef(false);
  const draggingMetrics = useRef(false);
  const startY = useRef(0);
  const startDock = useRef(0);
  const startMetrics = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const onDockPointerDown = useCallback(
    (e: React.PointerEvent) => {
      draggingDock.current = true;
      startY.current = e.clientY;
      startDock.current = dockHeight;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [dockHeight]
  );

  const onMetricsPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!metricsExpanded) return;
      draggingMetrics.current = true;
      startY.current = e.clientY;
      startMetrics.current = metricsPanelHeight;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [metricsPanelHeight, metricsExpanded]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const containerH = containerRef.current?.getBoundingClientRect().height ?? 700;
      if (draggingDock.current) {
        const dy = startY.current - e.clientY;
        const newDock = Math.max(MIN_DOCK_H, Math.min(containerH - 200, startDock.current + dy));
        setDockHeight(newDock);
      } else if (draggingMetrics.current) {
        const dy = startY.current - e.clientY;
        const dockH = dockRef.current?.getBoundingClientRect().height ?? dockHeight;
        const maxMetrics = Math.max(MIN_METRICS_PANEL_H, dockH - MIN_POSITION_H - 8);
        const newM = Math.max(MIN_METRICS_PANEL_H, Math.min(maxMetrics, startMetrics.current + dy));
        setMetricsPanelHeight(newM);
      }
    },
    [dockHeight]
  );

  const onPointerUp = useCallback(() => {
    draggingDock.current = false;
    draggingMetrics.current = false;
  }, []);

  useEffect(() => {
    if (!metricsExpanded) return;
    setMetricsPanelHeight((prev) => {
      const maxMetrics = dockHeight - MIN_POSITION_H - 10;
      if (prev <= maxMetrics) return prev;
      return Math.max(MIN_METRICS_PANEL_H, maxMetrics);
    });
  }, [dockHeight, metricsExpanded]);

  return (
    <div ref={containerRef} className="flex-1 min-h-0 flex overflow-hidden">
      <div className="flex-1 min-w-0 flex flex-col" style={{ minWidth: 0 }}>
        <div className="flex-1 min-h-0 overflow-hidden">
          <PriceChart />
        </div>

        <div
          onPointerDown={onDockPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="shrink-0 h-2 bg-lux-border/50 hover:bg-lux-blue/30 transition-colors cursor-row-resize flex items-center justify-center group select-none"
          title="Resize chart vs dock (metrics + positions)"
        >
          <div className="w-10 h-0.5 rounded-full bg-lux-dim/30 group-hover:bg-lux-blue/60 transition-colors" />
        </div>

        <div
          ref={dockRef}
          className="shrink-0 flex flex-col min-h-0 overflow-hidden border-t border-lux-border/50 bg-lux-bg"
          style={{ height: dockHeight }}
        >
          <div
            className={clsx('shrink-0 flex flex-col min-h-0 overflow-hidden', metricsExpanded && 'border-b border-lux-border/30')}
            style={{ height: metricsExpanded ? metricsPanelHeight : METRICS_COLLAPSED_H }}
          >
            <TokenMetricsDrawer
              expanded={metricsExpanded}
              onToggle={() => setMetricsExpanded((v) => !v)}
            />
          </div>

          {metricsExpanded && (
            <div
              onPointerDown={onMetricsPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              className="shrink-0 h-1.5 bg-lux-border/40 hover:bg-violet-500/30 transition-colors cursor-row-resize flex items-center justify-center group select-none"
              title="Resize metrics vs positions"
            >
              <div className="w-8 h-0.5 rounded-full bg-lux-dim/40 group-hover:bg-violet-400/70 transition-colors" />
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-hidden">
            <PositionPanel />
          </div>
        </div>
      </div>

      <div className="shrink-0 w-[320px] border-l border-lux-border overflow-hidden">
        <TradePanel />
      </div>
    </div>
  );
}

export default function TradingTerminal() {
  useTokens();
  usePrices();
  useRealTokenData();

  const view = useTradingStore((s) => s.view);
  const setSelectedMint = useTradingStore((s) => s.setSelectedMint);
  const tokens = useTokenStore((s) => s.getTokenList());

  const handleSelectToken = useCallback(
    (tokenOrMint: TokenInfo | string) => {
      if (typeof tokenOrMint === 'string') {
        const token = tokens.find((t) => t.mint === tokenOrMint);
        setSelectedMint(tokenOrMint, token?.symbol);
      } else {
        setSelectedMint(tokenOrMint.mint, tokenOrMint.symbol);
      }
    },
    [tokens, setSelectedMint]
  );

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-lux-bg">
      <TopBar />

      {view === 'discover' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <LiveTicker onSelectToken={handleSelectToken} />

          <div className="shrink-0 px-4 pt-3">
            <KingOfTheHill onSelectToken={handleSelectToken} />
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            <TokenGrid onSelectToken={handleSelectToken} />
          </div>
        </div>
      ) : view === 'intel' ? (
        <SocialIntelView />
      ) : (
        <ResizableTrade />
      )}

      <StatusBar />
      <TokenLauncher />
    </div>
  );
}
