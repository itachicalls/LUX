'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import Panel from '@/components/terminal/Panel';
import { useTradingStore } from '@/stores/trading';
import { useWebSocket, WsMessage } from '@/hooks/useWebSocket';
import { formatPrice, formatNumber } from '@/lib/format';
import api from '@/lib/api';

interface OrderBookLevel {
  price: number;
  size: number;
  total: number;
}

interface OrderBookData {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
  spread: number;
  spreadPercent: number;
}

function generateMockOrderbook(): OrderBookData {
  const midPrice = 0.000234;
  const asks: OrderBookLevel[] = [];
  const bids: OrderBookLevel[] = [];
  let askTotal = 0;
  let bidTotal = 0;

  for (let i = 0; i < 12; i++) {
    const askSize = Math.random() * 50000 + 5000;
    askTotal += askSize;
    asks.push({
      price: midPrice * (1 + (i + 1) * 0.002),
      size: askSize,
      total: askTotal,
    });
  }

  for (let i = 0; i < 12; i++) {
    const bidSize = Math.random() * 50000 + 5000;
    bidTotal += bidSize;
    bids.push({
      price: midPrice * (1 - (i + 1) * 0.002),
      size: bidSize,
      total: bidTotal,
    });
  }

  const bestAsk = asks[0]?.price ?? midPrice;
  const bestBid = bids[0]?.price ?? midPrice;
  const spread = bestAsk - bestBid;
  const spreadPercent = (spread / midPrice) * 100;

  return { asks: asks.reverse(), bids, spread, spreadPercent };
}

function OrderBookRow({
  level,
  side,
  maxTotal,
  onPriceClick,
}: {
  level: OrderBookLevel;
  side: 'ask' | 'bid';
  maxTotal: number;
  onPriceClick: (price: number) => void;
}) {
  const depthPercent = maxTotal > 0 ? (level.total / maxTotal) * 100 : 0;

  return (
    <button
      onClick={() => onPriceClick(level.price)}
      className="w-full grid grid-cols-3 gap-1 text-[10px] py-[3px] px-2 hover:bg-white/[0.04] transition-colors relative"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            side === 'bid'
              ? `linear-gradient(to left, rgba(0,255,65,0.08) ${depthPercent}%, transparent ${depthPercent}%)`
              : `linear-gradient(to left, rgba(255,7,58,0.08) ${depthPercent}%, transparent ${depthPercent}%)`,
        }}
      />
      <span
        className={clsx(
          'tabular-nums text-left relative z-10',
          side === 'bid' ? 'text-lux-green' : 'text-lux-red'
        )}
      >
        {formatPrice(level.price)}
      </span>
      <span className="tabular-nums text-right text-lux-text relative z-10">
        {formatNumber(level.size)}
      </span>
      <span className="tabular-nums text-right text-lux-dim relative z-10">
        {formatNumber(level.total)}
      </span>
    </button>
  );
}

export default function OrderBook() {
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const { connected, subscribe, unsubscribe, onMessage } = useWebSocket();
  const [book, setBook] = useState<OrderBookData>(() => generateMockOrderbook());

  useEffect(() => {
    if (!selectedMint) return;
    let cancelled = false;
    api
      .getOrderbook(selectedMint)
      .then((data) => {
        if (cancelled || !data) return;
        const processLevels = (
          levels: [number, number][],
          ascending: boolean
        ): OrderBookLevel[] => {
          const sorted = [...levels].sort((a, b) =>
            ascending ? a[0] - b[0] : b[0] - a[0]
          );
          let total = 0;
          return sorted.map(([price, size]) => {
            total += size;
            return { price, size, total };
          });
        };
        if (data.asks && data.bids) {
          const asks = processLevels(data.asks, true).reverse();
          const bids = processLevels(data.bids, false);
          const bestAsk = asks[asks.length - 1]?.price ?? 0;
          const bestBid = bids[0]?.price ?? 0;
          setBook({
            asks,
            bids,
            spread: bestAsk - bestBid,
            spreadPercent:
              bestBid > 0 ? ((bestAsk - bestBid) / bestBid) * 100 : 0,
          });
        }
      })
      .catch(() => {
        setBook(generateMockOrderbook());
      });
    return () => { cancelled = true; };
  }, [selectedMint]);

  useEffect(() => {
    if (!connected || !selectedMint) return;
    const channel = `orderbook:${selectedMint}`;
    subscribe(channel);

    const unsub = onMessage((msg: WsMessage) => {
      if (msg.type === 'orderbook_update' && msg.data) {
        setBook((prev) => {
          const updateSide = (
            existing: OrderBookLevel[],
            updates: [number, number][],
            ascending: boolean
          ): OrderBookLevel[] => {
            const map = new Map(existing.map((l) => [l.price, l.size]));
            updates.forEach(([price, size]) => {
              if (size <= 0) map.delete(price);
              else map.set(price, size);
            });
            const sorted = Array.from(map.entries()).sort((a, b) =>
              ascending ? a[0] - b[0] : b[0] - a[0]
            );
            let total = 0;
            return sorted.map(([price, size]) => {
              total += size;
              return { price, size, total };
            });
          };

          const asks = msg.data.asks
            ? updateSide(prev.asks, msg.data.asks, true).reverse()
            : prev.asks;
          const bids = msg.data.bids
            ? updateSide(prev.bids, msg.data.bids, false)
            : prev.bids;
          const bestAsk = asks[asks.length - 1]?.price ?? 0;
          const bestBid = bids[0]?.price ?? 0;
          return {
            asks,
            bids,
            spread: bestAsk - bestBid,
            spreadPercent:
              bestBid > 0 ? ((bestAsk - bestBid) / bestBid) * 100 : 0,
          };
        });
      }
    });

    return () => {
      unsubscribe(channel);
      unsub();
    };
  }, [connected, selectedMint, subscribe, unsubscribe, onMessage]);

  const maxAskTotal = useMemo(
    () => Math.max(...book.asks.map((l) => l.total), 1),
    [book.asks]
  );
  const maxBidTotal = useMemo(
    () => Math.max(...book.bids.map((l) => l.total), 1),
    [book.bids]
  );

  const handlePriceClick = useCallback((price: number) => {
    console.log('Set price:', price);
  }, []);

  return (
    <Panel title="ORDER BOOK" className="h-full" noPadding>
      <div className="grid grid-cols-3 gap-1 text-[9px] text-lux-dim uppercase tracking-wider px-2 py-1 border-b border-lux-border/50">
        <span className="text-left">Price</span>
        <span className="text-right">Size</span>
        <span className="text-right">Total</span>
      </div>

      <div className="flex flex-col h-full min-h-0">
        <div className="flex-1 overflow-y-auto flex flex-col justify-end">
          {book.asks.map((level, i) => (
            <OrderBookRow
              key={`ask-${i}`}
              level={level}
              side="ask"
              maxTotal={maxAskTotal}
              onPriceClick={handlePriceClick}
            />
          ))}
        </div>

        <div className="flex items-center justify-between px-2 py-1.5 border-y border-lux-border/50 bg-lux-bg/50">
          <span className="text-[11px] font-bold text-lux-text tabular-nums">
            {formatPrice(
              book.bids[0]
                ? (book.bids[0].price +
                    (book.asks[book.asks.length - 1]?.price ?? book.bids[0].price)) /
                    2
                : 0
            )}
          </span>
          <div className="flex items-center gap-2 text-[9px]">
            <span className="text-lux-dim">SPREAD</span>
            <span className="text-lux-muted tabular-nums">
              {formatPrice(book.spread)}
            </span>
            <span className="text-lux-dim tabular-nums">
              ({book.spreadPercent.toFixed(2)}%)
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {book.bids.map((level, i) => (
            <OrderBookRow
              key={`bid-${i}`}
              level={level}
              side="bid"
              maxTotal={maxBidTotal}
              onPriceClick={handlePriceClick}
            />
          ))}
        </div>
      </div>
    </Panel>
  );
}
