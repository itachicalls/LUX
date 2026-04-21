'use client';

import { useState, useMemo } from 'react';
import clsx from 'clsx';
import Panel from '@/components/terminal/Panel';
import { useTradingStore, Position, Order, Trade } from '@/stores/trading';
import {
  formatPrice,
  formatPercent,
  formatPnL,
  formatLeverage,
  formatNumber,
  timeAgo,
} from '@/lib/format';
import api from '@/lib/api';
import VaultDashboard from './VaultDashboard';
import FeePreferences from './FeePreferences';

type BottomTab = 'positions' | 'orders' | 'trades' | 'vault' | 'fees' | 'points';

const TABS: { key: BottomTab; label: string }[] = [
  { key: 'positions', label: 'Positions' },
  { key: 'orders', label: 'Orders' },
  { key: 'trades', label: 'Trades' },
  { key: 'vault', label: 'Vault' },
  { key: 'fees', label: 'Fees' },
  { key: 'points', label: 'Points' },
];

function PositionRow({ position }: { position: Position }) {
  const removePosition = useTradingStore((s) => s.removePosition);
  const [closing, setClosing] = useState(false);

  const handleClose = async () => {
    setClosing(true);
    try {
      await api.submitOrder({
        mint: position.mint,
        side: position.side === 'long' ? 'sell' : 'buy',
        type: 'market',
        size: position.size,
        trader: 'wallet',
      });
      removePosition(position.id);
    } catch (err) {
      console.error('Close position failed:', err);
    } finally {
      setClosing(false);
    }
  };

  return (
    <tr className="border-b border-lux-border/30 hover:bg-white/[0.02] transition-colors">
      <td className="py-1.5 px-2 text-lux-text">{position.symbol}</td>
      <td className="py-1.5 px-2">
        <span
          className={clsx(
            'text-[9px] px-1.5 py-0.5 rounded-sm uppercase font-bold',
            position.side === 'long'
              ? 'bg-lux-green/15 text-lux-green'
              : 'bg-lux-red/15 text-lux-red'
          )}
        >
          {position.side}
        </span>
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatNumber(position.size)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-muted text-right">
        {formatPrice(position.entryPrice)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatPrice(position.markPrice)}
      </td>
      <td
        className={clsx(
          'py-1.5 px-2 tabular-nums text-right font-medium',
          position.pnl >= 0 ? 'text-lux-green' : 'text-lux-red'
        )}
      >
        <div>{formatPnL(position.pnl)}</div>
        <div className="text-[9px]">{formatPercent(position.pnlPercent)}</div>
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-red/70 text-right">
        {formatPrice(position.liquidationPrice)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-yellow text-right">
        {formatLeverage(position.leverage)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-dim text-right">
        {position.fundingAccrued.toFixed(4)}
      </td>
      <td className="py-1.5 px-2 text-right">
        <button
          onClick={handleClose}
          disabled={closing}
          className="text-[9px] px-2 py-0.5 bg-lux-red/10 text-lux-red border border-lux-red/30 rounded-sm hover:bg-lux-red/20 transition-colors uppercase"
        >
          {closing ? '...' : 'Close'}
        </button>
      </td>
    </tr>
  );
}

function OrderRow({ order }: { order: Order }) {
  const cancelOrder = useTradingStore((s) => s.cancelOrder);
  const [cancelling, setCancelling] = useState(false);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await api.cancelOrder(order.id);
      cancelOrder(order.id);
    } catch (err) {
      console.error('Cancel order failed:', err);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <tr className="border-b border-lux-border/30 hover:bg-white/[0.02] transition-colors">
      <td className="py-1.5 px-2 text-lux-text">{order.symbol}</td>
      <td className="py-1.5 px-2">
        <span
          className={clsx(
            'text-[9px] px-1.5 py-0.5 rounded-sm uppercase font-bold',
            order.side === 'buy'
              ? 'bg-lux-green/15 text-lux-green'
              : 'bg-lux-red/15 text-lux-red'
          )}
        >
          {order.side}
        </span>
      </td>
      <td className="py-1.5 px-2 text-lux-muted uppercase text-[9px]">
        {order.type}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatPrice(order.price)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatNumber(order.size)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-muted text-right">
        {formatNumber(order.filled)}/{formatNumber(order.size)}
      </td>
      <td className="py-1.5 px-2">
        <span
          className={clsx(
            'text-[9px] px-1.5 py-0.5 rounded-sm uppercase',
            order.status === 'open'
              ? 'bg-lux-blue/15 text-lux-blue'
              : order.status === 'filled'
              ? 'bg-lux-green/15 text-lux-green'
              : order.status === 'partial'
              ? 'bg-lux-yellow/15 text-lux-yellow'
              : 'bg-lux-dim/15 text-lux-dim'
          )}
        >
          {order.status}
        </span>
      </td>
      <td className="py-1.5 px-2 text-right">
        {order.status === 'open' || order.status === 'partial' ? (
          <button
            onClick={handleCancel}
            disabled={cancelling}
            className="text-[9px] px-2 py-0.5 bg-lux-red/10 text-lux-red border border-lux-red/30 rounded-sm hover:bg-lux-red/20 transition-colors uppercase"
          >
            {cancelling ? '...' : 'Cancel'}
          </button>
        ) : null}
      </td>
    </tr>
  );
}

function TradeRow({ trade }: { trade: Trade }) {
  return (
    <tr className="border-b border-lux-border/30 hover:bg-white/[0.02] transition-colors">
      <td className="py-1.5 px-2 tabular-nums text-lux-dim text-[10px]">
        {timeAgo(trade.timestamp)}
      </td>
      <td className="py-1.5 px-2 text-lux-text">{trade.symbol}</td>
      <td className="py-1.5 px-2">
        <span
          className={clsx(
            'text-[9px] px-1.5 py-0.5 rounded-sm uppercase font-bold',
            trade.side === 'buy'
              ? 'bg-lux-green/15 text-lux-green'
              : 'bg-lux-red/15 text-lux-red'
          )}
        >
          {trade.side}
        </span>
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatPrice(trade.price)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-text text-right">
        {formatNumber(trade.size)}
      </td>
      <td className="py-1.5 px-2 tabular-nums text-lux-dim text-right">
        {trade.fee.toFixed(4)}
      </td>
    </tr>
  );
}

function PointsDisplay() {
  const [points] = useState(12_450);
  const [rank] = useState(342);

  return (
    <div className="p-3 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-lux-bg rounded-sm border border-lux-border p-3 text-center">
          <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1">
            Total Points
          </div>
          <div className="text-lg font-bold text-lux-yellow">
            {points.toLocaleString()}
          </div>
        </div>
        <div className="bg-lux-bg rounded-sm border border-lux-border p-3 text-center">
          <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1">
            Rank
          </div>
          <div className="text-lg font-bold text-lux-blue">#{rank}</div>
        </div>
        <div className="bg-lux-bg rounded-sm border border-lux-border p-3 text-center">
          <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-1">
            Season
          </div>
          <div className="text-lg font-bold text-lux-green">1</div>
        </div>
      </div>

      <div>
        <div className="text-[9px] text-lux-dim uppercase tracking-wider mb-2">
          Points Breakdown
        </div>
        <div className="space-y-1">
          {[
            { label: 'Trading Volume', pts: 8200 },
            { label: 'Positions Held', pts: 2100 },
            { label: 'Token Launches', pts: 1500 },
            { label: 'Referrals', pts: 650 },
          ].map((item) => (
            <div
              key={item.label}
              className="flex justify-between text-[11px] py-1 border-b border-lux-border/20"
            >
              <span className="text-lux-muted">{item.label}</span>
              <span className="text-lux-yellow tabular-nums">
                +{item.pts.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function PositionPanel() {
  const [activeTab, setActiveTab] = useState<BottomTab>('positions');
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const trades = useTradingStore((s) => s.trades);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled'),
    [orders]
  );

  const headerRight = (
    <div className="flex items-center gap-0.5">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          onClick={() => setActiveTab(tab.key)}
          className={clsx(
            'text-[9px] px-2 py-0.5 rounded-sm transition-colors relative',
            activeTab === tab.key
              ? 'bg-lux-blue/20 text-lux-blue'
              : 'text-lux-dim hover:text-lux-muted'
          )}
        >
          {tab.label}
          {tab.key === 'positions' && positions.length > 0 && (
            <span className="ml-1 text-[8px] text-lux-yellow">
              {positions.length}
            </span>
          )}
          {tab.key === 'orders' && activeOrders.length > 0 && (
            <span className="ml-1 text-[8px] text-lux-blue">
              {activeOrders.length}
            </span>
          )}
        </button>
      ))}
    </div>
  );

  return (
    <Panel title="PORTFOLIO" headerRight={headerRight} noPadding className="h-full">
      {activeTab === 'positions' && (
        <div className="overflow-x-auto h-full">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-lux-border text-lux-dim text-[9px] uppercase tracking-wider">
                <th className="py-1.5 px-2 text-left font-normal">Token</th>
                <th className="py-1.5 px-2 text-left font-normal">Side</th>
                <th className="py-1.5 px-2 text-right font-normal">Size</th>
                <th className="py-1.5 px-2 text-right font-normal">Entry</th>
                <th className="py-1.5 px-2 text-right font-normal">Mark</th>
                <th className="py-1.5 px-2 text-right font-normal">PnL</th>
                <th className="py-1.5 px-2 text-right font-normal">Liq</th>
                <th className="py-1.5 px-2 text-right font-normal">Lev</th>
                <th className="py-1.5 px-2 text-right font-normal">Fund</th>
                <th className="py-1.5 px-2 text-right font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {positions.map((pos) => (
                <PositionRow key={pos.id} position={pos} />
              ))}
            </tbody>
          </table>
          {positions.length === 0 && (
            <div className="flex items-center justify-center py-6 text-[11px] text-lux-dim">
              No open positions
            </div>
          )}
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="overflow-x-auto h-full">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-lux-border text-lux-dim text-[9px] uppercase tracking-wider">
                <th className="py-1.5 px-2 text-left font-normal">Token</th>
                <th className="py-1.5 px-2 text-left font-normal">Side</th>
                <th className="py-1.5 px-2 text-left font-normal">Type</th>
                <th className="py-1.5 px-2 text-right font-normal">Price</th>
                <th className="py-1.5 px-2 text-right font-normal">Size</th>
                <th className="py-1.5 px-2 text-right font-normal">Filled</th>
                <th className="py-1.5 px-2 text-left font-normal">Status</th>
                <th className="py-1.5 px-2 text-right font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {activeOrders.map((order) => (
                <OrderRow key={order.id} order={order} />
              ))}
            </tbody>
          </table>
          {activeOrders.length === 0 && (
            <div className="flex items-center justify-center py-6 text-[11px] text-lux-dim">
              No open orders
            </div>
          )}
        </div>
      )}

      {activeTab === 'trades' && (
        <div className="overflow-x-auto h-full">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-lux-border text-lux-dim text-[9px] uppercase tracking-wider">
                <th className="py-1.5 px-2 text-left font-normal">Time</th>
                <th className="py-1.5 px-2 text-left font-normal">Token</th>
                <th className="py-1.5 px-2 text-left font-normal">Side</th>
                <th className="py-1.5 px-2 text-right font-normal">Price</th>
                <th className="py-1.5 px-2 text-right font-normal">Size</th>
                <th className="py-1.5 px-2 text-right font-normal">Fee</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => (
                <TradeRow key={trade.id} trade={trade} />
              ))}
            </tbody>
          </table>
          {trades.length === 0 && (
            <div className="flex items-center justify-center py-6 text-[11px] text-lux-dim">
              No trade history
            </div>
          )}
        </div>
      )}

      {activeTab === 'vault' && (
        <div className="p-2 overflow-y-auto h-full scrollbar-hide">
          <VaultDashboard mint={useTradingStore.getState().selectedMint || ''} />
        </div>
      )}

      {activeTab === 'fees' && (
        <div className="p-2 overflow-y-auto h-full scrollbar-hide">
          <FeePreferences trader="wallet" />
        </div>
      )}

      {activeTab === 'points' && <PointsDisplay />}
    </Panel>
  );
}
