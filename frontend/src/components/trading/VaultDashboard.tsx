'use client';

import { useState, useEffect } from 'react';
import clsx from 'clsx';

interface VaultStats {
  token_mint: string;
  perps_enabled: boolean;
  vault_balance: string;
  health_tier: string;
  solvency_ratio: string;
  max_leverage: number;
  total_long_oi: string;
  total_short_oi: string;
  max_oi: string;
  utilization: string;
  fee_accumulated: string;
  pending_buyback_sol: string;
  total_buyback_burned: string;
}

interface BuybackEvent {
  id: string;
  token_mint: string;
  sol_spent: string;
  tokens_bought: string;
  tokens_burned: string;
  execution_price: string;
  timestamp: string;
}

const TIER_STYLES: Record<string, { color: string; bg: string }> = {
  Healthy: { color: 'text-lux-green', bg: 'bg-lux-green/10' },
  Caution: { color: 'text-lux-yellow', bg: 'bg-lux-yellow/10' },
  Critical: { color: 'text-lux-red', bg: 'bg-lux-red/10' },
  Emergency: { color: 'text-red-500', bg: 'bg-red-900/20' },
};

export default function VaultDashboard({ mint }: { mint: string }) {
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [buybacks, setBuybacks] = useState<BuybackEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!mint) return;
    let cancelled = false;

    const fetchData = async () => {
      try {
        const [statsRes, buybackRes] = await Promise.all([
          fetch(`/api/v1/perps/${mint}/stats`).catch(() => null),
          fetch(`/api/v1/buybacks/${mint}`).catch(() => null),
        ]);

        if (statsRes?.ok && !cancelled) {
          setStats(await statsRes.json());
        }
        if (buybackRes?.ok && !cancelled) {
          const data = await buybackRes.json();
          setBuybacks(data.history || []);
        }
      } catch {
        // Engine might not be running
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 10000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [mint]);

  if (loading) {
    return (
      <div className="p-4 text-center text-[10px] text-lux-dim animate-pulse">
        Loading vault data...
      </div>
    );
  }

  if (!stats || !stats.perps_enabled) {
    return (
      <div className="p-4 text-center text-[10px] text-lux-dim">
        Perps not enabled for this token
      </div>
    );
  }

  const tier = TIER_STYLES[stats.health_tier] || TIER_STYLES.Healthy;
  const balance = parseFloat(stats.vault_balance) || 0;
  const longOi = parseFloat(stats.total_long_oi) || 0;
  const shortOi = parseFloat(stats.total_short_oi) || 0;
  const maxOi = parseFloat(stats.max_oi) || 0;
  const fees = parseFloat(stats.fee_accumulated) || 0;
  const pendingBuyback = parseFloat(stats.pending_buyback_sol) || 0;
  const totalBurned = parseFloat(stats.total_buyback_burned) || 0;
  const solvency = parseFloat(stats.solvency_ratio) || 0;
  const utilization = parseFloat(stats.utilization) || 0;

  const oiBarLong = maxOi > 0 ? (longOi / maxOi) * 100 : 0;
  const oiBarShort = maxOi > 0 ? (shortOi / maxOi) * 100 : 0;

  return (
    <div className="space-y-3 text-[10px]">
      {/* Health */}
      <div className={clsx('p-2 rounded-sm border', tier.bg, 'border-lux-border/50')}>
        <div className="flex items-center justify-between">
          <span className="text-lux-dim uppercase tracking-wider text-[9px]">Vault Health</span>
          <span className={clsx('font-bold text-[11px]', tier.color)}>
            {stats.health_tier.toUpperCase()}
          </span>
        </div>
        <div className="mt-1 h-1.5 bg-lux-bg rounded-full overflow-hidden">
          <div
            className={clsx('h-full transition-all rounded-full', tier.bg.replace('/10', '/60'))}
            style={{ width: `${Math.min(solvency * 100, 100)}%` }}
          />
        </div>
        <div className="flex justify-between mt-1 text-[8px] text-lux-dim">
          <span>Solvency: {(solvency * 100).toFixed(1)}%</span>
          <span>Util: {(utilization * 100).toFixed(1)}%</span>
        </div>
      </div>

      {/* Key metrics */}
      <div className="grid grid-cols-2 gap-2">
        <MetricBox label="Balance" value={`${balance.toFixed(2)} SOL`} />
        <MetricBox label="Max Leverage" value={`${stats.max_leverage}x`} accent="text-lux-yellow" />
        <MetricBox label="Fees Earned" value={`${fees.toFixed(4)} SOL`} accent="text-lux-green" />
        <MetricBox label="Tokens Burned" value={formatLargeNum(totalBurned)} accent="text-lux-blue" />
      </div>

      {/* OI Bar */}
      <div>
        <div className="flex justify-between mb-1">
          <span className="text-lux-dim uppercase tracking-wider text-[9px]">Open Interest</span>
          <span className="text-lux-dim text-[8px]">Max: {maxOi.toFixed(2)}</span>
        </div>
        <div className="h-3 bg-lux-bg rounded-sm flex overflow-hidden border border-lux-border/30">
          <div
            className="bg-lux-green/40 transition-all"
            style={{ width: `${oiBarLong}%` }}
            title={`Long: ${longOi.toFixed(2)}`}
          />
          <div className="flex-1" />
          <div
            className="bg-lux-red/40 transition-all"
            style={{ width: `${oiBarShort}%` }}
            title={`Short: ${shortOi.toFixed(2)}`}
          />
        </div>
        <div className="flex justify-between mt-0.5 text-[8px]">
          <span className="text-lux-green tabular-nums">Long: {longOi.toFixed(2)}</span>
          <span className="text-lux-red tabular-nums">Short: {shortOi.toFixed(2)}</span>
        </div>
      </div>

      {/* Pending Buyback */}
      {pendingBuyback > 0 && (
        <div className="p-2 bg-lux-blue/5 rounded-sm border border-lux-blue/20">
          <div className="flex justify-between">
            <span className="text-lux-dim">Pending Buyback</span>
            <span className="text-lux-blue font-bold tabular-nums">
              {pendingBuyback.toFixed(4)} SOL
            </span>
          </div>
          <div className="text-[8px] text-lux-dim mt-0.5">
            Next TWAP execution in ~10 minutes
          </div>
        </div>
      )}

      {/* Recent Buybacks */}
      {buybacks.length > 0 && (
        <div>
          <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1">
            Recent Buybacks
          </div>
          <div className="space-y-1 max-h-[120px] overflow-y-auto scrollbar-hide">
            {buybacks.slice(-5).reverse().map((bb) => (
              <div
                key={bb.id}
                className="flex items-center justify-between p-1.5 bg-lux-bg rounded-sm border border-lux-border/30 text-[8px]"
              >
                <div>
                  <span className="text-lux-blue">{parseFloat(bb.sol_spent).toFixed(4)} SOL</span>
                  <span className="text-lux-dim mx-1">→</span>
                  <span className="text-lux-green">{formatLargeNum(parseFloat(bb.tokens_burned))} burned</span>
                </div>
                <span className="text-lux-dim">
                  {new Date(bb.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MetricBox({
  label,
  value,
  accent = 'text-lux-text',
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="p-2 bg-lux-bg rounded-sm border border-lux-border/30">
      <div className="text-[8px] text-lux-dim uppercase tracking-wider">{label}</div>
      <div className={clsx('text-[11px] font-bold tabular-nums mt-0.5', accent)}>{value}</div>
    </div>
  );
}

function formatLargeNum(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return n.toFixed(2);
}
