'use client';

import { useMemo, useState, useCallback, useEffect } from 'react';
import clsx from 'clsx';
import { useTradingStore } from '@/stores/trading';
import { useTokenStore } from '@/stores/tokens';
import { formatPrice, formatNumber, shortenAddress } from '@/lib/format';
import { getTwitterHandleFromToken } from '@/lib/smartFollowers';
import SmartFollowersPanel from '@/components/social/SmartFollowersPanel';

const METRICS_EXPANDED_KEY = 'lux-metrics-expanded';

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type MetricsTab =
  | 'transactions'
  | 'holdings'
  | 'top_traders'
  | 'holders'
  | 'smart_followers'
  | 'bubblemaps'
  | 'orders'
  | 'dev'
  | 'risk';

const TABS: { key: MetricsTab; label: string; badge?: string }[] = [
  { key: 'transactions', label: 'Transactions' },
  { key: 'holdings', label: 'My Holdings' },
  { key: 'top_traders', label: 'Top Traders' },
  { key: 'holders', label: 'Holders' },
  { key: 'smart_followers', label: 'Smart followers' },
  { key: 'bubblemaps', label: 'Bubblemaps' },
  { key: 'orders', label: 'Orders' },
  { key: 'dev', label: 'Dev' },
  { key: 'risk', label: 'Risk' },
];

type TxRow = {
  id: string;
  at: string;
  side: 'buy' | 'sell';
  priceUsd: number;
  totalUsd: number;
  priceSol: number;
  amount: number;
  totalSol: number;
  maker: string;
};

function buildMockTxs(mint: string, basePrice: number, count: number): TxRow[] {
  const rnd = mulberry32(hashSeed(mint + 'tx'));
  const rows: TxRow[] = [];
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const side: 'buy' | 'sell' = rnd() > 0.52 ? 'buy' : 'sell';
    const jitter = (rnd() - 0.5) * 0.04;
    const priceUsd = Math.max(basePrice * (1 + jitter), basePrice * 0.2);
    const amount = 500 + rnd() * 400_000;
    const totalUsd = priceUsd * amount;
    const solUsd = 140 + rnd() * 40;
    const priceSol = priceUsd / solUsd;
    const totalSol = totalUsd / solUsd;
    const t = new Date(now - Math.floor(rnd() * 3_600_000 * (i + 1)));
    rows.push({
      id: `${i}-${mint.slice(0, 4)}`,
      at: t.toISOString(),
      side,
      priceUsd,
      totalUsd,
      priceSol,
      amount,
      totalSol,
      maker: `H${Math.floor(rnd() * 9)}${mint.slice(2, 6)}...${mint.slice(-4)}${Math.floor(rnd() * 99)}`,
    });
  }
  return rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

function copyText(text: string) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

function SortIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline opacity-40">
      <path d="M7 15l5 5 5-5M7 9l5-5 5 5" />
    </svg>
  );
}

export default function TokenMetricsDrawer({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: () => void;
}) {
  const selectedSymbol = useTradingStore((s) => s.selectedSymbol);
  const mint = useTradingStore((s) => s.selectedMint);
  const getToken = useTokenStore((s) => s.getToken);
  const token = mint ? getToken(mint) : undefined;

  const [tab, setTab] = useState<MetricsTab>('transactions');
  const [sortKey, setSortKey] = useState<keyof TxRow>('at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const basePrice = token?.price ?? 0.0001;
  const txs = useMemo(
    () => (mint ? buildMockTxs(mint, Math.max(basePrice, 1e-9), 18) : []),
    [mint, basePrice]
  );

  const sortedTxs = useMemo(() => {
    const arr = [...txs];
    arr.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const mul = sortDir === 'asc' ? 1 : -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mul;
      return String(av).localeCompare(String(bv)) * mul;
    });
    return arr;
  }, [txs, sortKey, sortDir]);

  const walletStats = useMemo(() => {
    if (!mint) return { invested: 0, remaining: 0, sold: 0, pnlPct: 0, pnlAbs: 0 };
    const rnd = mulberry32(hashSeed(mint + 'wallet'));
    const invested = 0.25 + rnd() * 4;
    const sold = rnd() * invested * 1.2;
    const remaining = Math.max(0, invested * (0.2 + rnd() * 0.5) - sold * 0.1);
    const pnlAbs = sold - invested * 0.85 + (rnd() - 0.3) * 0.4;
    const pnlPct = (pnlAbs / invested) * 100;
    return { invested, remaining, sold, pnlPct, pnlAbs };
  }, [mint]);

  const holdersCount = useMemo(() => {
    if (!mint) return 0;
    const h = token?.holders;
    if (h && h > 0) return h;
    return 200 + (hashSeed(mint + 'hold') % 8000);
  }, [mint, token?.holders]);

  const toggleSort = useCallback(
    (k: keyof TxRow) => {
      setSortKey((prev) => {
        if (prev === k) {
          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
          return prev;
        }
        setSortDir('desc');
        return k;
      });
    },
    []
  );

  useEffect(() => {
    try {
      localStorage.setItem(METRICS_EXPANDED_KEY, expanded ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [expanded]);

  const headerSymbol = token?.symbol ?? selectedSymbol;
  const twitterHandle = token ? getTwitterHandleFromToken(token) : null;

  return (
    <div className="h-full min-h-0 border-b border-lux-border bg-[#0a0a0c] flex flex-col overflow-hidden">
      {/* Collapse header — always visible */}
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center justify-between w-full px-3 py-2 text-left hover:bg-white/[0.03] transition-colors border-b border-lux-border/40"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-bold text-lux-dim uppercase tracking-wider shrink-0">Flux metrics</span>
          {token?.imageUrl ? (
            <img src={token.imageUrl} alt="" className="w-5 h-5 rounded object-cover shrink-0" />
          ) : null}
          <span className="text-xs font-bold text-white truncate">{headerSymbol}</span>
          {!mint && <span className="text-[10px] text-lux-dim">— select token</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[9px] text-lux-dim hidden sm:inline">{expanded ? 'Hide' : 'Show'}</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className={clsx('text-lux-muted transition-transform', expanded && 'rotate-180')}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </div>
      </button>

      {expanded && mint && token && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Photon-style position strip */}
          <div className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] border-b border-lux-border/30 bg-[#0d0d10]">
            <div className="flex items-center gap-1.5">
              <span className="text-lux-dim">Token</span>
              <button
                type="button"
                onClick={() => copyText(mint)}
                className="font-mono text-lux-blue hover:underline"
                title="Copy mint"
              >
                {shortenAddress(mint, 4)}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-lux-dim">Pair</span>
              <button
                type="button"
                onClick={() => token.pairAddress && copyText(token.pairAddress)}
                className="font-mono text-lux-muted hover:text-lux-text"
                title="Copy pair"
              >
                {token.pairAddress ? shortenAddress(token.pairAddress, 4) : '—'}
              </button>
            </div>
            <div className="w-px h-4 bg-lux-border/50 hidden sm:block" />
            <div>
              <span className="text-lux-dim">Invested </span>
              <span className="text-white tabular-nums font-semibold">{walletStats.invested.toFixed(4)}</span>
            </div>
            <div>
              <span className="text-lux-dim">Remaining </span>
              <span className="text-white tabular-nums font-semibold">{walletStats.remaining.toFixed(4)}</span>
            </div>
            <div>
              <span className="text-lux-dim">Sold </span>
              <span className="text-white tabular-nums font-semibold">{walletStats.sold.toFixed(4)}</span>
            </div>
            <div>
              <span className="text-lux-dim">P&amp;L </span>
              <span
                className={clsx(
                  'tabular-nums font-bold',
                  walletStats.pnlPct >= 0 ? 'text-lux-green' : 'text-lux-red'
                )}
              >
                {walletStats.pnlPct >= 0 ? '+' : ''}
                {walletStats.pnlPct.toFixed(2)}% ({walletStats.pnlAbs >= 0 ? '+' : ''}
                {walletStats.pnlAbs.toFixed(4)})
              </span>
            </div>
            <div className="flex-1 min-w-[8px]" />
            <button
              type="button"
              className="px-2 py-1 rounded-md bg-lux-purple/20 text-lux-purple border border-lux-purple/30 text-[9px] font-bold uppercase tracking-wider hover:bg-lux-purple/30"
              title="Quick swap routes to trade panel"
            >
              Quick swap
            </button>
          </div>

          {/* Market strip — every coin */}
          <div className="px-3 py-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-lux-dim border-b border-lux-border/20">
            <span>
              Liq{' '}
              <span className="text-lux-text tabular-nums">
                {token.liquidityUsd != null ? `$${formatNumber(token.liquidityUsd)}` : '—'}
              </span>
            </span>
            <span>
              Vol 24h <span className="text-lux-text tabular-nums">${formatNumber(token.volume24h)}</span>
            </span>
            <span>
              Txns <span className="text-lux-text tabular-nums">{token.txCount ?? '—'}</span>
            </span>
            {token.buys24h != null && token.sells24h != null && (
              <span className="flex items-center gap-2 tabular-nums">
                <span>
                  <span className="text-lux-green">{token.buys24h}</span>
                  <span className="text-lux-dim"> / </span>
                  <span className="text-lux-red">{token.sells24h}</span>
                  <span className="text-lux-dim ml-1">buys / sells</span>
                </span>
                <span className="hidden sm:inline-flex w-20 h-1.5 rounded-full overflow-hidden bg-lux-border/40">
                  <span
                    className="bg-lux-green/70 h-full"
                    style={{
                      width: `${(100 * token.buys24h) / Math.max(1, token.buys24h + token.sells24h)}%`,
                    }}
                  />
                  <span className="bg-lux-red/70 h-full flex-1" />
                </span>
              </span>
            )}
            <span className="flex gap-2">
              {[
                { l: '5m', v: token.changeM5 },
                { l: '1h', v: token.changeH1 },
                { l: '6h', v: token.changeH6 },
                { l: '24h', v: token.change24h },
              ].map(
                (x) =>
                  x.v != null && (
                    <span key={x.l}>
                      {x.l}{' '}
                      <span className={clsx(x.v >= 0 ? 'text-lux-green' : 'text-lux-red', 'font-semibold')}>
                        {x.v >= 0 ? '+' : ''}
                        {x.v.toFixed(2)}%
                      </span>
                    </span>
                  )
              )}
            </span>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-0.5 px-2 pt-1.5 pb-0 overflow-x-auto scrollbar-hide border-b border-lux-border/30">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={clsx(
                  'shrink-0 px-2 py-1 rounded-t text-[9px] font-bold uppercase tracking-wider transition-colors',
                  tab === t.key
                    ? 'bg-lux-panel text-lux-blue border border-b-0 border-lux-border/50'
                    : 'text-lux-dim hover:text-lux-muted'
                )}
              >
                {t.label}
                {t.key === 'holders' ? ` (${holdersCount})` : ''}
              </button>
            ))}
          </div>

          {/* Tab body */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col bg-lux-panel/80">
            {tab === 'transactions' && (
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-[9px] font-mono border-collapse">
                  <thead className="sticky top-0 bg-[#12121a] z-10 border-b border-lux-border/40">
                    <tr className="text-lux-dim text-left">
                      <th className="py-1.5 px-2 whitespace-nowrap cursor-pointer hover:text-lux-text" onClick={() => toggleSort('at')}>
                        Age <SortIcon />
                      </th>
                      <th className="py-1.5 px-2">Type</th>
                      <th className="py-1.5 px-2 text-right cursor-pointer hover:text-lux-text" onClick={() => toggleSort('priceUsd')}>
                        Price USD <SortIcon />
                      </th>
                      <th className="py-1.5 px-2 text-right cursor-pointer hover:text-lux-text" onClick={() => toggleSort('totalUsd')}>
                        Total USD <SortIcon />
                      </th>
                      <th className="py-1.5 px-2 text-right cursor-pointer hover:text-lux-text" onClick={() => toggleSort('priceSol')}>
                        Price SOL <SortIcon />
                      </th>
                      <th className="py-1.5 px-2 text-right cursor-pointer hover:text-lux-text" onClick={() => toggleSort('amount')}>
                        Amount <SortIcon />
                      </th>
                      <th className="py-1.5 px-2 text-right cursor-pointer hover:text-lux-text" onClick={() => toggleSort('totalSol')}>
                        Total SOL <SortIcon />
                      </th>
                      <th className="py-1.5 px-2">Maker</th>
                      <th className="py-1.5 px-1 w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTxs.map((r) => (
                      <tr key={r.id} className="border-b border-lux-border/20 hover:bg-white/[0.02]">
                        <td className="py-1 px-2 text-lux-muted whitespace-nowrap">
                          {new Date(r.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>
                        <td className="py-1 px-2">
                          <span
                            className={clsx(
                              'px-1 py-0.5 rounded font-bold uppercase',
                              r.side === 'buy' ? 'bg-lux-green/15 text-lux-green' : 'bg-lux-red/15 text-lux-red'
                            )}
                          >
                            {r.side}
                          </span>
                        </td>
                        <td className="py-1 px-2 text-right text-lux-text tabular-nums">{formatPrice(r.priceUsd)}</td>
                        <td className="py-1 px-2 text-right text-lux-muted tabular-nums">{formatPrice(r.totalUsd)}</td>
                        <td className="py-1 px-2 text-right text-lux-muted tabular-nums">{r.priceSol.toExponential(2)}</td>
                        <td className="py-1 px-2 text-right text-lux-text tabular-nums">{formatNumber(r.amount)}</td>
                        <td className="py-1 px-2 text-right text-lux-muted tabular-nums">{r.totalSol.toFixed(4)}</td>
                        <td className="py-1 px-2 text-lux-muted">{r.maker}</td>
                        <td className="py-1 px-1">
                          <button
                            type="button"
                            className="p-0.5 text-lux-dim hover:text-lux-text"
                            title="Copy maker"
                            onClick={() => copyText(r.maker)}
                          >
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="px-3 py-2 text-[8px] text-lux-dim/70">
                  Flux streams live pair stats from DexScreener. Transaction tape is simulated for layout until on-chain indexer is wired.
                </p>
              </div>
            )}

            {tab === 'holdings' && (
              <div className="p-3 text-[10px] text-lux-dim space-y-2">
                <p className="text-lux-text">Connect wallet to sync real balances and average entry.</p>
                <p>Preview uses deterministic demo P&amp;L for the selected mint (see strip above).</p>
              </div>
            )}

            {tab === 'top_traders' && (
              <div className="p-2 text-[9px] font-mono space-y-1 overflow-auto">
                {Array.from({ length: 8 }).map((_, i) => {
                  const rnd = mulberry32(hashSeed(mint + 'tt' + i));
                  const pnl = (rnd() - 0.45) * 120_000;
                  return (
                    <div key={i} className="flex justify-between border-b border-lux-border/20 py-1">
                      <span className="text-lux-muted">{shortenAddress(mint.slice(0, 6) + i + 'x', 5)}</span>
                      <span className={pnl >= 0 ? 'text-lux-green' : 'text-lux-red'}>{pnl >= 0 ? '+' : ''}${formatNumber(Math.abs(pnl))}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'holders' && (
              <div className="p-3 text-[10px] text-lux-dim">
                <span className="text-white font-bold">{holdersCount}</span> unique holders (estimate). Full holder table requires indexer.
              </div>
            )}

            {tab === 'smart_followers' && (
              <div className="p-2 min-h-0 flex-1 overflow-auto">
                {twitterHandle && (
                  <p className="text-[9px] text-lux-dim mb-2">
                    Team X <span className="text-lux-muted font-mono">@{twitterHandle}</span> from Dex profile
                  </p>
                )}
                <SmartFollowersPanel handle={twitterHandle} compact />
              </div>
            )}

            {tab === 'bubblemaps' && (
              <div className="p-3 text-[10px] text-lux-dim">Wallet cluster map — connect Bubblemaps-style graph when backend is ready.</div>
            )}

            {tab === 'orders' && (
              <div className="p-3 text-[10px] text-lux-dim">No open orders for this pair in Flux paper mode.</div>
            )}

            {tab === 'dev' && (
              <div className="p-3 text-[10px] space-y-1">
                <div>
                  <span className="text-lux-dim">Creator </span>
                  <span className="font-mono text-lux-muted">{shortenAddress(mint + 'dev', 6)}</span>
                </div>
                <div className="text-lux-dim">Deployer activity and linked tokens — coming with on-chain trace.</div>
              </div>
            )}

            {tab === 'risk' && (
              <div className="p-3 text-[10px] text-lux-dim space-y-1">
                <div>
                  24h range:{' '}
                  <span className="text-lux-text">{formatPrice(token.low24h)}</span> —{' '}
                  <span className="text-lux-text">{formatPrice(token.high24h)}</span>
                </div>
                <div>Source: {token.source} · Quote: {token.quoteSymbol ?? 'SOL'}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {expanded && !mint && (
        <div className="flex-1 min-h-0 px-3 py-4 text-center text-[10px] text-lux-dim flex items-center justify-center">
          Select a token from Discover or the ticker to load Flux metrics for that coin.
        </div>
      )}
    </div>
  );
}

export function loadMetricsExpandedDefault(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const v = localStorage.getItem(METRICS_EXPANDED_KEY);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch {
    /* ignore */
  }
  return true;
}
