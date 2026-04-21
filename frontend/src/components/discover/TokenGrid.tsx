'use client';

import { useState, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import TokenCard from './TokenCard';
import TokenPipelineRow from './TokenPipelineRow';
import { VENUE_FILTERS, ALL_VENUE_IDS, type VenueId } from '@/lib/tokenDiscovery';
import { isFreshBondingLaunch } from '@/lib/newDeploy';

type StatusFilter = 'all' | 'new' | 'graduating' | 'graduated';
type SortOption = 'volume' | 'marketCap' | 'newest' | 'change' | 'holders' | 'txCount';
type ViewMode = 'pipeline' | 'grid';

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'graduating', label: 'Graduating' },
  { key: 'graduated', label: 'Graduated' },
];

const SORT_OPTIONS: { key: SortOption; label: string }[] = [
  { key: 'volume', label: 'Volume' },
  { key: 'marketCap', label: 'Market Cap' },
  { key: 'newest', label: 'Newest' },
  { key: 'change', label: '% Change' },
  { key: 'holders', label: 'Holders' },
  { key: 'txCount', label: 'Transactions' },
];

interface TokenGridProps {
  searchQuery?: string;
  onSelectToken: (token: TokenInfo) => void;
}

export default function TokenGrid({ searchQuery = '', onSelectToken }: TokenGridProps) {
  const [venues, setVenues] = useState<Set<VenueId>>(() => new Set(ALL_VENUE_IDS));
  const [venuesOpen, setVenuesOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('pipeline');
  const [luxOnly, setLuxOnly] = useState(false);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortOption>('volume');
  const [searchLocal, setSearchLocal] = useState('');
  const tokens = useTokenStore((s) => s.getTokenList());
  const loading = useTokenStore((s) => s.loading);
  const setShowLauncher = useTradingStore((s) => s.setShowLauncher);

  const query = searchQuery || searchLocal;
  const allVenuesSelected = venues.size === VENUE_FILTERS.length;

  const venueCounts = useMemo(() => {
    const c = {} as Record<VenueId, number>;
    for (const v of VENUE_FILTERS) c[v.id] = 0;
    for (const t of tokens) {
      const d = t.dexId || '';
      const hit = VENUE_FILTERS.find((v) => v.matches(d));
      if (hit) c[hit.id]++;
    }
    return c;
  }, [tokens]);

  const luxCount = useMemo(() => tokens.filter((t) => t.source === 'lux').length, [tokens]);

  const filtered = useMemo(() => {
    let list = [...tokens];

    if (luxOnly) {
      list = list.filter((t) => t.source === 'lux');
    }

    if (!allVenuesSelected) {
      list = list.filter((t) =>
        Array.from(venues).some((id) => {
          const def = VENUE_FILTERS.find((v) => v.id === id);
          return def?.matches(t.dexId || '');
        })
      );
    }

    if (status === 'new') {
      list = list.filter(isFreshBondingLaunch);
    } else if (status !== 'all') {
      list = list.filter((t) => t.status === status);
    }

    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.symbol.toLowerCase().includes(q) ||
          t.mint.toLowerCase().includes(q) ||
          (t.dexId || '').toLowerCase().includes(q)
      );
    }

    switch (sort) {
      case 'volume':
        list.sort((a, b) => b.volume24h - a.volume24h);
        break;
      case 'marketCap':
        list.sort((a, b) => b.marketCap - a.marketCap);
        break;
      case 'newest':
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
      case 'change':
        list.sort((a, b) => b.change24h - a.change24h);
        break;
      case 'holders':
        list.sort((a, b) => b.holders - a.holders);
        break;
      case 'txCount':
        list.sort((a, b) => (b.txCount ?? 0) - (a.txCount ?? 0));
        break;
    }

    if (status === 'new') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return list;
  }, [tokens, luxOnly, allVenuesSelected, venues, status, sort, query]);

  const pipelineBuckets = useMemo(() => {
    const basis = filtered;
    const newPairs = basis
      .filter(isFreshBondingLaunch)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const graduating = basis
      .filter(
        (t) =>
          !isFreshBondingLaunch(t) &&
          (t.status === 'graduating' || t.status === 'bonding')
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const graduated = basis
      .filter((t) => t.status === 'graduated')
      .sort((a, b) => b.volume24h - a.volume24h);
    return { newPairs, graduating, graduated };
  }, [filtered]);

  const toggleVenue = useCallback((id: VenueId) => {
    setVenues((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (next.size === 0) return new Set(ALL_VENUE_IDS);
      return next;
    });
  }, []);

  const selectAllVenues = useCallback(() => {
    setVenues(new Set(ALL_VENUE_IDS));
  }, []);

  const venueSummary = useMemo(() => {
    if (allVenuesSelected) return 'All sources';
    const labels = Array.from(venues)
      .map((id) => VENUE_FILTERS.find((v) => v.id === id)?.short)
      .filter(Boolean) as string[];
    if (labels.length <= 3) return labels.join(' · ');
    return `${labels.slice(0, 2).join(' · ')} +${labels.length - 2}`;
  }, [allVenuesSelected, venues]);

  return (
    <div className="flex flex-col h-full bg-lux-bg overflow-hidden font-mono">
      {/* Top: view mode + scale */}
      <div className="shrink-0 border-b border-lux-border bg-[#0c0c0c] px-4 py-2 flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-lux-border/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            className={clsx(
              'px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider',
              viewMode === 'pipeline' ? 'bg-lux-blue/20 text-lux-blue' : 'text-lux-dim hover:text-lux-muted'
            )}
          >
            Pipeline
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={clsx(
              'px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider',
              viewMode === 'grid' ? 'bg-lux-blue/20 text-lux-blue' : 'text-lux-dim hover:text-lux-muted'
            )}
          >
            Grid
          </button>
        </div>

        <button
          type="button"
          onClick={() => setLuxOnly((v) => !v)}
          className={clsx(
            'px-3 py-1.5 rounded-md border text-[10px] font-bold uppercase tracking-wider transition-colors',
            luxOnly
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
              : 'border-lux-border/50 text-lux-dim hover:text-lux-muted'
          )}
        >
          LUX ({luxCount})
        </button>

        <div className="flex-1 min-w-[8px]" />

        <div className="text-[10px] text-lux-dim">
          <span className="text-lux-muted font-bold tabular-nums text-white">{tokens.length}</span> loaded ·{' '}
          <span className="tabular-nums">{filtered.length}</span> visible
        </div>
      </div>

      {/* Venues — compact; expand only when you want to narrow sources */}
      <div className="shrink-0 border-b border-lux-border/60 bg-[#09090b]">
        <button
          type="button"
          onClick={() => setVenuesOpen((o) => !o)}
          className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-white/[0.02]"
          title="Filter which DEX buckets appear in the list"
        >
          <span className="text-[10px] text-lux-dim uppercase tracking-wider shrink-0">Sources</span>
          <span className="text-[10px] text-lux-muted truncate min-w-0">{venueSummary}</span>
          <span className="text-[9px] text-lux-dim shrink-0 ml-auto tabular-nums">
            {venuesOpen ? '▲' : '▼'}
          </span>
        </button>
        {venuesOpen && (
          <div className="px-4 pb-3 pt-0.5 border-t border-lux-border/30">
            <div className="flex flex-wrap items-center gap-1.5 max-w-2xl">
              {VENUE_FILTERS.map((v) => {
                const on = venues.has(v.id);
                const cnt = venueCounts[v.id] ?? 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => toggleVenue(v.id)}
                    className={clsx(
                      'inline-flex items-center gap-1 rounded px-2 py-1 text-[9px] font-medium border transition-colors',
                      on
                        ? 'border-lux-blue/35 bg-lux-blue/10 text-lux-text'
                        : 'border-lux-border/25 bg-transparent text-lux-dim hover:text-lux-muted hover:border-lux-border/45'
                    )}
                  >
                    <span>{v.short}</span>
                    <span className="text-[8px] text-lux-dim/80 tabular-nums">{cnt}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={selectAllVenues}
                className="text-[9px] px-2 py-1 text-lux-dim hover:text-lux-muted underline-offset-2 hover:underline"
              >
                Reset all
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Status + search + sort */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2.5 border-b border-lux-border/50 bg-lux-panel/30 flex-wrap">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatus(f.key)}
                className={clsx(
                  'px-2.5 py-1 rounded-md text-[10px] font-medium transition-all duration-150',
                  status === f.key
                    ? 'bg-lux-blue/15 text-lux-blue'
                    : 'text-lux-dim hover:text-lux-muted hover:bg-white/[0.03]'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="w-px h-5 bg-lux-border/50 hidden sm:block" />

          <div className="relative">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-lux-dim"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              value={searchLocal}
              onChange={(e) => setSearchLocal(e.target.value)}
              placeholder="Filter tokens…"
              className="bg-lux-bg border border-lux-border/50 rounded-md pl-8 pr-3 py-1.5 text-[11px] text-lux-text placeholder:text-lux-dim/40 focus:outline-none focus:border-lux-blue/30 w-52 sm:w-64 transition-colors"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] text-lux-dim tabular-nums">
            {filtered.length} token{filtered.length !== 1 ? 's' : ''}
          </span>

          <div className="w-px h-5 bg-lux-border/50" />

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-lux-dim">Sort:</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              className="bg-lux-bg border border-lux-border/50 rounded-md px-2 py-1 text-[11px] text-lux-text cursor-pointer focus:outline-none focus:border-lux-blue/30 appearance-none pr-6"
              style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='%23666'%3E%3Cpath d='M0 0l5 6 5-6z'/%3E%3C/svg%3E")`,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 6px center',
              }}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Body */}
      <div
        className={clsx(
          'flex-1 overflow-y-auto min-h-0',
          viewMode === 'pipeline' ? 'px-4 py-3' : 'px-3 py-2'
        )}
      >
        {loading && tokens.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {Array.from({ length: 15 }).map((_, i) => (
              <div key={i} className="animate-pulse rounded-lg bg-[#111111] border border-[#1a1a1a] p-3 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1a1a1a]" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-16 bg-[#1a1a1a] rounded" />
                    <div className="h-2 w-24 bg-[#1a1a1a] rounded" />
                  </div>
                </div>
                <div className="flex justify-between">
                  <div className="space-y-1">
                    <div className="h-4 w-20 bg-[#1a1a1a] rounded" />
                    <div className="h-3 w-12 bg-[#1a1a1a] rounded" />
                  </div>
                  <div className="w-20 h-7 bg-[#1a1a1a] rounded" />
                </div>
                <div className="h-2 w-full bg-[#1a1a1a] rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length > 0 ? (
          viewMode === 'pipeline' ? (
            <div className="h-full min-h-[520px] grid grid-cols-1 md:grid-cols-3 gap-3">
              {(
                [
                  { key: 'new' as const, title: 'New', items: pipelineBuckets.newPairs },
                  { key: 'graduating' as const, title: 'Graduating', items: pipelineBuckets.graduating },
                  { key: 'graduated' as const, title: 'Graduated', items: pipelineBuckets.graduated },
                ] as const
              ).map((col) => (
                <div
                  key={col.key}
                  className="flex flex-col min-h-0 rounded-xl border border-lux-border/40 bg-[#08080a] overflow-hidden"
                >
                  <div className="shrink-0 px-4 py-2.5 border-b border-lux-border/40 flex items-center justify-between bg-[#0d0d12]">
                    <span className="text-xs font-bold uppercase tracking-wider text-lux-muted">{col.title}</span>
                    <span className="text-[11px] text-lux-muted tabular-nums font-mono">{col.items.length}</span>
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
                    {col.items.map((t) => (
                      <TokenPipelineRow key={t.mint} token={t} onSelect={onSelectToken} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {filtered.map((token) => (
                <TokenCard key={token.mint} token={token} onSelect={onSelectToken} />
              ))}
            </div>
          )
        ) : (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="text-4xl opacity-30">🔍</div>
            <div className="text-lux-dim text-sm">No tokens found</div>
            <p className="text-lux-dim/50 text-xs max-w-xs text-center">
              Widen venue selection, clear LUX-only, or relax search / status filters.
            </p>
            <button
              type="button"
              onClick={() => setShowLauncher(true)}
              className="mt-2 px-5 py-2 rounded-lg text-sm font-medium bg-lux-green/10 text-lux-green border border-lux-green/30 hover:bg-lux-green/20 transition-all active:scale-[0.98]"
            >
              Launch a new token
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
