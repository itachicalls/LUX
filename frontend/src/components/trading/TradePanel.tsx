'use client';

import { useState, useMemo, useCallback, useEffect } from 'react';
import clsx from 'clsx';
import { useTradingStore } from '@/stores/trading';
import { useTokenStore } from '@/stores/tokens';
import {
  formatPrice,
  formatLeverage,
  formatNumber,
} from '@/lib/format';
import {
  calculateSlippage,
  calculateLiquidationPrice,
  calculateMarginRequired,
  calculatePnL,
} from '@/lib/math';
import api from '@/lib/api';

type TradeMode = 'spot' | 'perp';
type SpotSide = 'buy' | 'sell';
type PerpSide = 'long' | 'short';
type OrderType = 'market' | 'limit';
type VaultHealthTier = 'Healthy' | 'Caution' | 'Critical' | 'Emergency';

interface VaultInfo {
  health_tier: VaultHealthTier;
  balance: string;
  max_leverage: number;
  utilization: string;
  solvency_ratio: string;
  current_long_oi: string;
  current_short_oi: string;
  perps_enabled: boolean;
}

const TIER_COLORS: Record<VaultHealthTier, string> = {
  Healthy: 'text-lux-green',
  Caution: 'text-lux-yellow',
  Critical: 'text-lux-red',
  Emergency: 'text-red-500',
};

// ── Helpers ───────────────────────────────────────────────────────────

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  return `$${n.toFixed(2)}`;
}

function formatSolPrice(p: number): string {
  if (p < 0.0001) return p.toExponential(2);
  if (p < 1) return p.toFixed(6);
  return p.toFixed(4);
}

// ── Token Info Header ─────────────────────────────────────────────────

function TokenHeader() {
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const getToken = useTokenStore((s) => s.getToken);
  const token = selectedMint ? getToken(selectedMint) : null;

  if (!token) {
    return (
      <div className="px-4 py-3 text-center text-xs text-lux-dim">
        Select a token to trade
      </div>
    );
  }

  const socials = token.socials || [];
  const twitter = socials.find((s) => s.type === 'twitter');
  const telegram = socials.find((s) => s.type === 'telegram');
  const website = token.websites?.[0];

  return (
    <div className="px-4 py-3 space-y-3">
      {/* Name row */}
      <div className="flex items-center gap-2.5">
        {token.imageUrl ? (
          <img
            src={token.imageUrl}
            alt={token.symbol}
            className="w-9 h-9 rounded-full border border-lux-border/50 object-cover shrink-0"
          />
        ) : (
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-lux-blue/30 to-lux-green/30 border border-lux-border/50 flex items-center justify-center text-[11px] font-bold text-lux-text shrink-0">
            {token.symbol.slice(0, 2)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-white truncate">
              {token.symbol}
            </span>
            <span className="text-[8px] px-1.5 py-0.5 rounded bg-lux-blue/15 text-lux-blue uppercase tracking-wider shrink-0">
              {token.source}
            </span>
          </div>
          <div className="text-[10px] text-lux-dim truncate">{token.name}</div>
        </div>
        {/* Social icons */}
        <div className="flex items-center gap-1 shrink-0">
          {twitter && (
            <a href={twitter.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="w-6 h-6 rounded bg-lux-bg border border-lux-border/50 flex items-center justify-center text-lux-dim hover:text-[#1DA1F2] transition-colors">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            </a>
          )}
          {telegram && (
            <a href={telegram.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="w-6 h-6 rounded bg-lux-bg border border-lux-border/50 flex items-center justify-center text-lux-dim hover:text-[#0088cc] transition-colors">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
            </a>
          )}
          {website && (
            <a href={website} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="w-6 h-6 rounded bg-lux-bg border border-lux-border/50 flex items-center justify-center text-lux-dim hover:text-white transition-colors">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            </a>
          )}
        </div>
      </div>

      {/* Price row */}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <div className="text-[8px] text-lux-dim uppercase tracking-wider">Price USD</div>
          <div className="text-xs font-bold text-white tabular-nums">
            {formatCompact(token.price).replace('$', '$')}
          </div>
        </div>
        <div>
          <div className="text-[8px] text-lux-dim uppercase tracking-wider">Price SOL</div>
          <div className="text-xs font-bold text-white tabular-nums">
            {formatSolPrice(token.price / 150)}
          </div>
        </div>
        <div>
          <div className="text-[8px] text-lux-dim uppercase tracking-wider">Supply</div>
          <div className="text-xs font-bold text-white tabular-nums">
            {token.supply >= 1e9 ? `${(token.supply / 1e9).toFixed(0)}B` : formatNumber(token.supply)}
          </div>
        </div>
      </div>

      {/* MCap + Volume */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-lux-bg rounded-md border border-lux-border/30 px-2.5 py-1.5">
          <div className="text-[8px] text-lux-dim uppercase tracking-wider">Mkt Cap</div>
          <div className="text-[11px] font-bold text-white tabular-nums">{formatCompact(token.marketCap)}</div>
        </div>
        <div className="bg-lux-bg rounded-md border border-lux-border/30 px-2.5 py-1.5">
          <div className="text-[8px] text-lux-dim uppercase tracking-wider">Volume 24H</div>
          <div className="text-[11px] font-bold text-white tabular-nums">{formatCompact(token.volume24h)}</div>
        </div>
      </div>

      {/* Change badge */}
      <div className="flex gap-1.5">
        {[
          { label: '24H', val: token.change24h },
        ].map(({ label, val }) => (
          <div
            key={label}
            className={clsx(
              'flex-1 rounded-md px-2 py-1.5 text-center border',
              val >= 0
                ? 'bg-lux-green/8 border-lux-green/20 text-lux-green'
                : 'bg-lux-red/8 border-lux-red/20 text-lux-red'
            )}
          >
            <div className="text-[8px] text-lux-dim mb-0.5">{label}</div>
            <div className="text-[11px] font-bold tabular-nums">
              {val >= 0 ? '+' : ''}{val.toFixed(2)}%
            </div>
          </div>
        ))}
        {token.txCount != null && (
          <div className="flex-1 rounded-md px-2 py-1.5 text-center border border-lux-border/30 bg-lux-bg">
            <div className="text-[8px] text-lux-dim mb-0.5">TXNS</div>
            <div className="text-[11px] font-bold text-white tabular-nums">
              {token.txCount >= 1000 ? `${(token.txCount / 1000).toFixed(1)}K` : token.txCount}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Vault Health Badge (compact) ──────────────────────────────────────

function VaultHealthBadge({ mint }: { mint: string | null }) {
  const [vault, setVault] = useState<VaultInfo | null>(null);

  useEffect(() => {
    if (!mint) return;
    let cancelled = false;
    const fetchVault = async () => {
      try {
        const res = await fetch(`/api/v1/perps/${mint}/vault`).catch(() => null);
        if (res && res.ok && !cancelled) {
          const data = await res.json();
          if (data.vault) setVault(data.vault);
        }
      } catch { /* engine might not be running */ }
    };
    fetchVault();
    const interval = setInterval(fetchVault, 5000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [mint]);

  if (!vault || !vault.perps_enabled) {
    return (
      <div className="px-3 py-2 bg-lux-bg rounded-lg border border-lux-border/30 text-[10px] text-lux-dim text-center">
        Perps not enabled for this token
      </div>
    );
  }

  const tierColor = TIER_COLORS[vault.health_tier] || TIER_COLORS.Healthy;
  const bal = parseFloat(vault.balance) || 0;
  const longOi = parseFloat(vault.current_long_oi) || 0;
  const shortOi = parseFloat(vault.current_short_oi) || 0;
  const totalOi = longOi + shortOi;
  const longPct = totalOi > 0 ? (longOi / totalOi) * 100 : 50;

  return (
    <div className="rounded-lg border border-lux-border/30 bg-lux-bg overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-lux-border/20">
        <span className="text-[9px] text-lux-dim uppercase tracking-wider">Vault</span>
        <span className={clsx('text-[9px] font-bold uppercase', tierColor)}>
          {vault.health_tier}
        </span>
      </div>
      <div className="px-3 py-2 grid grid-cols-3 gap-2 text-[10px]">
        <div>
          <div className="text-[8px] text-lux-dim">Balance</div>
          <div className="text-white font-bold tabular-nums">{bal.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-[8px] text-lux-dim">Max Lev</div>
          <div className="text-lux-yellow font-bold tabular-nums">{vault.max_leverage}x</div>
        </div>
        <div>
          <div className="text-[8px] text-lux-dim">OI</div>
          <div className="text-white font-bold tabular-nums">{(longOi + shortOi).toFixed(1)}</div>
        </div>
      </div>
      {/* OI bar */}
      <div className="px-3 pb-2">
        <div className="h-1.5 rounded-full flex overflow-hidden bg-lux-panel">
          <div className="bg-lux-green/50 transition-all" style={{ width: `${longPct}%` }} />
          <div className="bg-lux-red/50 transition-all" style={{ width: `${100 - longPct}%` }} />
        </div>
        <div className="flex justify-between mt-0.5 text-[8px]">
          <span className="text-lux-green tabular-nums">L {longOi.toFixed(1)}</span>
          <span className="text-lux-red tabular-nums">S {shortOi.toFixed(1)}</span>
        </div>
      </div>
    </div>
  );
}

// ── Amount Preset Grid ────────────────────────────────────────────────

const SPOT_AMOUNTS = [0.25, 0.5, 1, 2, 5, 10];

function AmountGrid({ selected, onSelect }: { selected: string; onSelect: (v: string) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {SPOT_AMOUNTS.map((v) => (
        <button
          key={v}
          onClick={() => onSelect(String(v))}
          className={clsx(
            'py-2.5 rounded-lg text-xs font-bold transition-all text-center',
            selected === String(v)
              ? 'bg-lux-blue/20 text-lux-blue border border-lux-blue/40 shadow-[0_0_8px_rgba(0,212,255,0.15)]'
              : 'bg-lux-bg border border-lux-border/40 text-lux-muted hover:text-white hover:border-lux-border'
          )}
        >
          <span className="text-[9px] text-lux-dim mr-0.5">≡</span> {v}
        </button>
      ))}
    </div>
  );
}

// ── Advanced Settings ─────────────────────────────────────────────────

function AdvancedSettings({
  slippage,
  setSlippage,
}: {
  slippage: number;
  setSlippage: (v: number) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-lux-border/30 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-3 py-2 text-[10px] text-lux-dim hover:text-lux-muted transition-colors"
      >
        <div className="flex items-center gap-1.5">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-lux-dim">
            <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
          </svg>
          <span>Advanced Settings</span>
        </div>
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={clsx('transition-transform', open && 'rotate-180')}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-lux-border/20 animate-fade-in">
          <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1.5">
            Slippage Tolerance
          </div>
          <div className="flex gap-1">
            {[0.5, 1, 3, 5].map((s) => (
              <button
                key={s}
                onClick={() => setSlippage(s)}
                className={clsx(
                  'flex-1 py-1.5 rounded-md text-[10px] font-medium transition-colors',
                  slippage === s
                    ? 'bg-lux-blue/15 text-lux-blue border border-lux-blue/30'
                    : 'bg-lux-panel text-lux-dim border border-lux-border/30 hover:text-lux-muted'
                )}
              >
                {s}%
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main TradePanel ───────────────────────────────────────────────────

const LEVERAGE_MARKS = [1, 2, 3, 5, 7, 10];

export default function TradePanel() {
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const selectedSymbol = useTradingStore((s) => s.selectedSymbol);
  const selectedTab = useTradingStore((s) => s.selectedTab);
  const setSelectedTab = useTradingStore((s) => s.setSelectedTab);

  const [spotSide, setSpotSide] = useState<SpotSide>('buy');
  const [perpSide, setPerpSide] = useState<PerpSide>('long');
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [amount, setAmount] = useState('');
  const [limitPrice, setLimitPrice] = useState('');
  const [slippage, setSlippage] = useState(1);
  const [leverage, setLeverage] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const mockPrice = 0.000234;
  const mockReserveIn = 1000;
  const mockReserveOut = 5000000;

  const spotEstimate = useMemo(() => {
    const amtNum = parseFloat(amount) || 0;
    if (amtNum <= 0) return null;
    const result = calculateSlippage(amtNum, mockReserveIn, mockReserveOut);
    return {
      outputAmount: result.outputAmount,
      priceImpact: result.priceImpact * 100,
      effectivePrice: result.effectivePrice,
      fee: amtNum * 0.01,
    };
  }, [amount]);

  const perpEstimate = useMemo(() => {
    const sizeNum = parseFloat(amount) || 0;
    const price = orderType === 'limit' ? parseFloat(limitPrice) || mockPrice : mockPrice;
    if (sizeNum <= 0 || price <= 0) return null;
    const margin = calculateMarginRequired(sizeNum, price, leverage);
    const liqPrice = calculateLiquidationPrice(price, leverage, perpSide);
    const pnlUp = calculatePnL(price, price * 1.05, sizeNum, perpSide, leverage);
    const pnlDown = calculatePnL(price, price * 0.95, sizeNum, perpSide, leverage);
    return { margin, liqPrice, pnlUp, pnlDown, notional: sizeNum * price };
  }, [amount, limitPrice, leverage, perpSide, orderType]);

  const handleSubmitSpot = useCallback(async () => {
    if (!selectedMint || !amount || submitting) return;
    setSubmitting(true);
    try {
      await api.submitOrder({ mint: selectedMint, side: spotSide, type: 'market', size: parseFloat(amount), trader: 'wallet' });
      setAmount('');
    } catch (err) {
      console.error('Order failed:', err);
    } finally {
      setSubmitting(false);
    }
  }, [selectedMint, amount, spotSide, submitting]);

  const handleSubmitPerp = useCallback(async () => {
    if (!selectedMint || !amount || submitting) return;
    setSubmitting(true);
    try {
      await api.submitOrder({
        mint: selectedMint,
        side: perpSide === 'long' ? 'buy' : 'sell',
        type: orderType,
        size: parseFloat(amount),
        price: orderType === 'limit' ? parseFloat(limitPrice) : undefined,
        leverage,
        trader: 'wallet',
      });
      setAmount('');
      setLimitPrice('');
    } catch (err) {
      console.error('Order failed:', err);
    } finally {
      setSubmitting(false);
    }
  }, [selectedMint, amount, perpSide, orderType, limitPrice, leverage, submitting]);

  return (
    <div className="h-full flex flex-col bg-lux-panel overflow-hidden">
      {/* SPOT / PERP tabs */}
      <div className="flex items-center border-b border-lux-border shrink-0">
        <div className="flex-1 flex items-center px-3 py-1.5">
          <span className="text-[10px] font-bold text-lux-dim uppercase tracking-wider mr-3">Trade</span>
          {(['spot', 'perp'] as TradeMode[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setSelectedTab(tab)}
              className={clsx(
                'text-[10px] px-3 py-1 rounded font-bold uppercase tracking-wider transition-all',
                selectedTab === tab
                  ? tab === 'spot'
                    ? 'bg-lux-blue/20 text-lux-blue'
                    : 'bg-lux-yellow/20 text-lux-yellow'
                  : 'text-lux-dim hover:text-lux-muted'
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto scrollbar-hide">
        {/* Token info header */}
        <TokenHeader />

        <div className="px-4 pb-4 space-y-3">
          {selectedTab === 'spot' ? (
            <>
              {/* Buy / Sell toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setSpotSide('buy')}
                  className={clsx(
                    'py-2 rounded-lg text-center uppercase tracking-wider font-bold transition-all text-xs',
                    spotSide === 'buy'
                      ? 'bg-lux-green/20 text-lux-green border border-lux-green/40 shadow-[0_0_12px_rgba(0,255,65,0.1)]'
                      : 'bg-lux-bg text-lux-dim border border-lux-border/40 hover:text-lux-muted'
                  )}
                >
                  Buy
                </button>
                <button
                  onClick={() => setSpotSide('sell')}
                  className={clsx(
                    'py-2 rounded-lg text-center uppercase tracking-wider font-bold transition-all text-xs',
                    spotSide === 'sell'
                      ? 'bg-lux-red/20 text-lux-red border border-lux-red/40 shadow-[0_0_12px_rgba(255,7,58,0.1)]'
                      : 'bg-lux-bg text-lux-dim border border-lux-border/40 hover:text-lux-muted'
                  )}
                >
                  Sell
                </button>
              </div>

              {/* Quick amount grid */}
              <AmountGrid selected={amount} onSelect={setAmount} />

              {/* Custom amount input */}
              <div className="relative">
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Amount to buy in SOL"
                  className="w-full bg-lux-bg border border-lux-border/40 rounded-lg py-2.5 px-3 pr-12 text-sm text-lux-text font-mono focus:outline-none focus:border-lux-blue/40 tabular-nums placeholder:text-lux-dim/40"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-lux-dim">SOL</span>
              </div>

              {/* Estimate */}
              {spotEstimate && (
                <div className="rounded-lg bg-lux-bg border border-lux-border/30 p-3 space-y-1.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Est. Output</span>
                    <span className="text-white tabular-nums font-medium">
                      {formatNumber(spotEstimate.outputAmount)} {selectedSymbol}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Price Impact</span>
                    <span className={clsx('tabular-nums', spotEstimate.priceImpact > 5 ? 'text-lux-red' : spotEstimate.priceImpact > 2 ? 'text-lux-yellow' : 'text-lux-green')}>
                      {spotEstimate.priceImpact.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Fee (1%)</span>
                    <span className="text-lux-muted tabular-nums">{spotEstimate.fee.toFixed(4)} SOL</span>
                  </div>
                </div>
              )}

              {/* Advanced Settings */}
              <AdvancedSettings slippage={slippage} setSlippage={setSlippage} />

              {/* Submit */}
              <button
                onClick={handleSubmitSpot}
                disabled={!amount || !selectedMint || submitting}
                className={clsx(
                  'w-full py-3 rounded-lg text-sm font-bold uppercase tracking-wider transition-all',
                  !amount || !selectedMint || submitting
                    ? 'bg-lux-border/50 text-lux-dim cursor-not-allowed'
                    : spotSide === 'buy'
                    ? 'bg-gradient-to-r from-lux-green/30 to-lux-green/20 text-lux-green border border-lux-green/40 hover:from-lux-green/40 hover:to-lux-green/30 active:scale-[0.98] shadow-[0_0_16px_rgba(0,255,65,0.1)]'
                    : 'bg-gradient-to-r from-lux-red/30 to-lux-red/20 text-lux-red border border-lux-red/40 hover:from-lux-red/40 hover:to-lux-red/30 active:scale-[0.98] shadow-[0_0_16px_rgba(255,7,58,0.1)]'
                )}
              >
                {submitting ? 'Submitting...' : spotSide === 'buy' ? `⚡ Quick Buy` : `Quick Sell`}
              </button>
            </>
          ) : (
            <>
              {/* Long / Short toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setPerpSide('long')}
                  className={clsx(
                    'py-2 rounded-lg text-center uppercase tracking-wider font-bold transition-all text-xs',
                    perpSide === 'long'
                      ? 'bg-lux-green/20 text-lux-green border border-lux-green/40 shadow-[0_0_12px_rgba(0,255,65,0.1)]'
                      : 'bg-lux-bg text-lux-dim border border-lux-border/40 hover:text-lux-muted'
                  )}
                >
                  Long
                </button>
                <button
                  onClick={() => setPerpSide('short')}
                  className={clsx(
                    'py-2 rounded-lg text-center uppercase tracking-wider font-bold transition-all text-xs',
                    perpSide === 'short'
                      ? 'bg-lux-red/20 text-lux-red border border-lux-red/40 shadow-[0_0_12px_rgba(255,7,58,0.1)]'
                      : 'bg-lux-bg text-lux-dim border border-lux-border/40 hover:text-lux-muted'
                  )}
                >
                  Short
                </button>
              </div>

              {/* Market / Limit */}
              <div className="grid grid-cols-2 gap-1.5">
                {(['market', 'limit'] as OrderType[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => setOrderType(t)}
                    className={clsx(
                      'py-1.5 rounded-lg text-center uppercase tracking-wider transition-all text-[10px] font-medium',
                      orderType === t
                        ? 'bg-lux-blue/15 text-lux-blue border border-lux-blue/30'
                        : 'bg-lux-bg text-lux-dim border border-lux-border/30 hover:text-lux-muted'
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {/* Size input */}
              <div>
                <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1.5">Size (SOL)</div>
                <div className="relative">
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-lux-bg border border-lux-border/40 rounded-lg py-2.5 px-3 pr-12 text-sm text-lux-text font-mono focus:outline-none focus:border-lux-blue/40 tabular-nums placeholder:text-lux-dim/40"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-lux-dim">SOL</span>
                </div>
              </div>

              {orderType === 'limit' && (
                <div>
                  <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1.5">Limit Price</div>
                  <input
                    type="number"
                    value={limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    placeholder={formatPrice(mockPrice)}
                    className="w-full bg-lux-bg border border-lux-border/40 rounded-lg py-2.5 px-3 text-sm text-lux-text font-mono focus:outline-none focus:border-lux-blue/40 tabular-nums placeholder:text-lux-dim/40"
                  />
                </div>
              )}

              {/* Leverage */}
              <div>
                <div className="flex justify-between mb-1.5">
                  <span className="text-[9px] text-lux-dim uppercase tracking-wider">Leverage</span>
                  <span className="text-lux-yellow font-bold text-sm tabular-nums">{formatLeverage(leverage)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={leverage}
                  onChange={(e) => setLeverage(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-lux-bg rounded-full appearance-none cursor-pointer accent-lux-yellow"
                />
                <div className="flex justify-between mt-1.5">
                  {LEVERAGE_MARKS.map((m) => (
                    <button
                      key={m}
                      onClick={() => setLeverage(m)}
                      className={clsx(
                        'text-[9px] font-medium transition-colors px-1',
                        leverage === m ? 'text-lux-yellow' : 'text-lux-dim hover:text-lux-muted'
                      )}
                    >
                      {m}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Vault Health */}
              <VaultHealthBadge mint={selectedMint} />

              {/* Perp estimate */}
              {perpEstimate && (
                <div className="rounded-lg bg-lux-bg border border-lux-border/30 p-3 space-y-1.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Margin</span>
                    <span className="text-white tabular-nums font-medium">{perpEstimate.margin.toFixed(4)} SOL</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Notional</span>
                    <span className="text-white tabular-nums">{formatPrice(perpEstimate.notional)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-lux-dim">Liq. Price</span>
                    <span className="text-lux-red tabular-nums font-medium">{formatPrice(perpEstimate.liqPrice)}</span>
                  </div>
                  <div className="border-t border-lux-border/20 pt-1.5 mt-1">
                    <div className="text-[8px] text-lux-dim uppercase tracking-wider mb-1">Est. PnL</div>
                    <div className="flex justify-between">
                      <span className="text-lux-dim">+5%</span>
                      <span className={clsx('tabular-nums', perpEstimate.pnlUp.pnl >= 0 ? 'text-lux-green' : 'text-lux-red')}>
                        {perpEstimate.pnlUp.pnl >= 0 ? '+' : ''}{perpEstimate.pnlUp.pnl.toFixed(4)} ({perpEstimate.pnlUp.roe.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-lux-dim">-5%</span>
                      <span className={clsx('tabular-nums', perpEstimate.pnlDown.pnl >= 0 ? 'text-lux-green' : 'text-lux-red')}>
                        {perpEstimate.pnlDown.pnl >= 0 ? '+' : ''}{perpEstimate.pnlDown.pnl.toFixed(4)} ({perpEstimate.pnlDown.roe.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Submit perp */}
              <button
                onClick={handleSubmitPerp}
                disabled={!amount || !selectedMint || submitting}
                className={clsx(
                  'w-full py-3 rounded-lg text-sm font-bold uppercase tracking-wider transition-all',
                  !amount || !selectedMint || submitting
                    ? 'bg-lux-border/50 text-lux-dim cursor-not-allowed'
                    : perpSide === 'long'
                    ? 'bg-gradient-to-r from-lux-green/30 to-lux-green/20 text-lux-green border border-lux-green/40 hover:from-lux-green/40 hover:to-lux-green/30 active:scale-[0.98] shadow-[0_0_16px_rgba(0,255,65,0.1)]'
                    : 'bg-gradient-to-r from-lux-red/30 to-lux-red/20 text-lux-red border border-lux-red/40 hover:from-lux-red/40 hover:to-lux-red/30 active:scale-[0.98] shadow-[0_0_16px_rgba(255,7,58,0.1)]'
                )}
              >
                {submitting ? 'Submitting...' : `Open ${perpSide.toUpperCase()} ${formatLeverage(leverage)}`}
              </button>
            </>
          )}

          {/* Footer info */}
          <div className="text-[9px] text-center text-lux-dim/40 pt-1">
            {selectedMint && typeof selectedMint === 'string'
              ? `${selectedSymbol} • ${selectedMint.slice(0, 6)}...${selectedMint.slice(-3)}`
              : 'Select a token to trade'}
          </div>
        </div>
      </div>
    </div>
  );
}
