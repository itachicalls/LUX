'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import clsx from 'clsx';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { shortenAddress } from '@/lib/format';

interface MemescopeFeedProps {
  onSelectToken: (token: TokenInfo) => void;
}

type EventType = 'buy' | 'sell' | 'launch' | 'graduate';

interface FeedEvent {
  id: string;
  type: EventType;
  tokenSymbol: string;
  tokenMint: string;
  user: string;
  amount?: number;
  timestamp: number;
}

const EVENT_CONFIG: Record<
  EventType,
  { icon: string; border: string; label: string; color: string }
> = {
  buy: {
    icon: '\u{1F7E2}',
    border: 'border-l-lux-green',
    label: 'bought',
    color: 'text-lux-green',
  },
  sell: {
    icon: '\u{1F534}',
    border: 'border-l-lux-red',
    label: 'sold',
    color: 'text-lux-red',
  },
  launch: {
    icon: '\u{1F680}',
    border: 'border-l-lux-blue',
    label: 'NEW:',
    color: 'text-lux-blue',
  },
  graduate: {
    icon: '\u{1F451}',
    border: 'border-l-lux-yellow',
    label: 'GRADUATED:',
    color: 'text-lux-yellow',
  },
};

function randomHex(len: number): string {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generateAddress(): string {
  return randomHex(32);
}

let eventCounter = 0;

export default function MemescopeFeed({ onSelectToken }: MemescopeFeedProps) {
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [totalCount, setTotalCount] = useState(234);
  const [isPaused, setIsPaused] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const tokens = useTokenStore((s) => s.getTokenList());

  const generateEvent = useCallback((): FeedEvent | null => {
    if (tokens.length === 0) return null;

    const rand = Math.random();
    let type: EventType;
    if (rand < 0.45) type = 'buy';
    else if (rand < 0.8) type = 'sell';
    else if (rand < 0.93) type = 'launch';
    else type = 'graduate';

    const token = tokens[Math.floor(Math.random() * tokens.length)];
    const amount =
      type === 'buy' || type === 'sell'
        ? Math.round((0.1 + Math.random() * 9.9) * 100) / 100
        : undefined;

    eventCounter++;

    return {
      id: `evt-${Date.now()}-${eventCounter}`,
      type,
      tokenSymbol: token.symbol,
      tokenMint: token.mint,
      user: generateAddress(),
      amount,
      timestamp: Date.now(),
    };
  }, [tokens]);

  useEffect(() => {
    if (isPaused) return;

    function scheduleNext() {
      const delay = 500 + Math.random() * 2500;
      return setTimeout(() => {
        const evt = generateEvent();
        if (evt) {
          setEvents((prev) => [evt, ...prev].slice(0, 50));
          setTotalCount((c) => c + 1);
        }
        timerRef = scheduleNext();
      }, delay);
    }

    let timerRef = scheduleNext();
    return () => clearTimeout(timerRef);
  }, [generateEvent, isPaused]);

  function handleTokenClick(mint: string) {
    const token = tokens.find((t) => t.mint === mint);
    if (token) {
      useTradingStore.getState().setSelectedMint(token.mint, token.symbol);
      onSelectToken(token);
    }
  }

  function formatEventTime(ts: number): string {
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 5) return 'just now';
    if (diff < 60) return `${diff}s`;
    return `${Math.floor(diff / 60)}m`;
  }

  function renderDescription(evt: FeedEvent) {
    const cfg = EVENT_CONFIG[evt.type];
    const shortUser = shortenAddress(evt.user);

    if (evt.type === 'buy' || evt.type === 'sell') {
      return (
        <span className="text-[11px]">
          <span className="text-lux-muted">{shortUser}</span>
          <span className="text-lux-dim"> {cfg.label} </span>
          <span className="text-white font-medium">{evt.amount} SOL</span>
          <span className="text-lux-dim"> of </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleTokenClick(evt.tokenMint);
            }}
            className={clsx('font-semibold hover:underline', cfg.color)}
          >
            {evt.tokenSymbol}
          </button>
        </span>
      );
    }

    if (evt.type === 'launch') {
      return (
        <span className="text-[11px]">
          <span className={clsx('font-semibold', cfg.color)}>{cfg.label}</span>
          <span className="text-lux-dim"> </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleTokenClick(evt.tokenMint);
            }}
            className="text-white font-semibold hover:underline"
          >
            {evt.tokenSymbol}
          </button>
          <span className="text-lux-dim"> launched!</span>
        </span>
      );
    }

    return (
      <span className="text-[11px]">
        <span className={clsx('font-semibold', cfg.color)}>{cfg.label}</span>
        <span className="text-lux-dim"> </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleTokenClick(evt.tokenMint);
          }}
          className="text-white font-semibold hover:underline"
        >
          {evt.tokenSymbol}
        </button>
        <span className="text-lux-dim"> reached 69 SOL!</span>
      </span>
    );
  }

  return (
    <div className="flex flex-col h-full font-mono">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-lux-border bg-[#0d0d0d]">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-lux-green opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-lux-green" />
        </span>
        <span className="text-[11px] text-lux-text font-semibold uppercase tracking-wider">
          Live Feed
        </span>
        <span className="text-[10px] text-lux-dim">
          ({totalCount.toLocaleString()})
        </span>
      </div>

      <div
        ref={listRef}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="flex-1 overflow-y-auto overflow-x-hidden"
      >
        {events.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-lux-dim text-[11px]">
            Waiting for activity...
          </div>
        ) : (
          events.map((evt) => {
            const cfg = EVENT_CONFIG[evt.type];
            return (
              <div
                key={evt.id}
                className={clsx(
                  'flex items-start gap-2 px-3 py-2 border-l-2',
                  cfg.border,
                  'hover:bg-white/[0.02] transition-colors animate-fade-in'
                )}
              >
                <span className="text-sm flex-shrink-0 leading-none mt-0.5">
                  {cfg.icon}
                </span>
                <div className="flex-1 min-w-0">{renderDescription(evt)}</div>
                <span className="text-[9px] text-lux-dim flex-shrink-0 tabular-nums mt-0.5">
                  {formatEventTime(evt.timestamp)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
