'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import clsx from 'clsx';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatNumber } from '@/lib/format';

interface LiveTickerProps {
  onSelectToken: (token: TokenInfo) => void;
}

type EventType = 'buy' | 'sell' | 'launch' | 'graduate';

interface TickerEvent {
  id: string;
  type: EventType;
  tokenSymbol: string;
  tokenMint: string;
  source: string;
  amount?: number;
  timestamp: number;
}

const SOURCE_COLORS: Record<string, string> = {
  lux: 'text-emerald-400',
  pumpfun: 'text-pink-400',
  moonshot: 'text-purple-400',
  raydium: 'text-cyan-400',
  jupiter: 'text-orange-400',
  meteora: 'text-fuchsia-400',
  orca: 'text-sky-400',
  other: 'text-lux-muted',
};

const EVENT_ICONS: Record<EventType, { icon: string; color: string }> = {
  buy: { icon: '●', color: 'text-lux-green' },
  sell: { icon: '●', color: 'text-lux-red' },
  launch: { icon: '◆', color: 'text-lux-blue' },
  graduate: { icon: '★', color: 'text-lux-yellow' },
};

let counter = 0;

export default function LiveTicker({ onSelectToken }: LiveTickerProps) {
  const [events, setEvents] = useState<TickerEvent[]>([]);
  const tokens = useTokenStore((s) => s.getTokenList());
  const scrollRef = useRef<HTMLDivElement>(null);

  const generateEvent = useCallback((): TickerEvent | null => {
    if (tokens.length === 0) return null;
    const rand = Math.random();
    let type: EventType;
    if (rand < 0.45) type = 'buy';
    else if (rand < 0.8) type = 'sell';
    else if (rand < 0.93) type = 'launch';
    else type = 'graduate';

    const token = tokens[Math.floor(Math.random() * tokens.length)];
    counter++;
    return {
      id: `tick-${Date.now()}-${counter}`,
      type,
      tokenSymbol: token.symbol,
      tokenMint: token.mint,
      source: token.source,
      amount: type === 'buy' || type === 'sell'
        ? Math.round((0.1 + Math.random() * 19.9) * 100) / 100
        : undefined,
      timestamp: Date.now(),
    };
  }, [tokens]);

  useEffect(() => {
    function tick() {
      const delay = 300 + Math.random() * 1500;
      return setTimeout(() => {
        const evt = generateEvent();
        if (evt) setEvents((prev) => [...prev, evt].slice(-60));
        timerRef = tick();
      }, delay);
    }
    let timerRef = tick();
    return () => clearTimeout(timerRef);
  }, [generateEvent]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [events]);

  function handleClick(mint: string) {
    const token = tokens.find((t) => t.mint === mint);
    if (token) {
      useTradingStore.getState().setSelectedMint(token.mint, token.symbol);
      onSelectToken(token);
    }
  }

  return (
    <div className="shrink-0 border-b border-lux-border bg-[#080808] overflow-hidden">
      <div
        ref={scrollRef}
        className="flex items-center gap-0 h-8 overflow-x-auto scrollbar-hide"
        style={{ scrollBehavior: 'smooth' }}
      >
        <div className="shrink-0 flex items-center gap-1 px-3 border-r border-lux-border h-full bg-lux-panel/50">
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-lux-green opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-lux-green" />
          </span>
          <span className="text-[10px] text-lux-green font-semibold tracking-wider">LIVE</span>
        </div>

        {events.map((evt) => {
          const ei = EVENT_ICONS[evt.type];
          const sc = SOURCE_COLORS[evt.source] || 'text-lux-dim';
          return (
            <button
              key={evt.id}
              onClick={() => handleClick(evt.tokenMint)}
              className="shrink-0 flex items-center gap-1.5 px-3 h-full hover:bg-white/[0.03] transition-colors border-r border-lux-border/30"
            >
              <span className={clsx('text-[8px]', ei.color)}>{ei.icon}</span>
              <span className={clsx('text-[10px] font-semibold', sc)}>
                {evt.tokenSymbol}
              </span>
              {evt.amount != null && (
                <span className={clsx('text-[10px] tabular-nums', evt.type === 'buy' ? 'text-lux-green' : 'text-lux-red')}>
                  {evt.amount} SOL
                </span>
              )}
              {evt.type === 'launch' && (
                <span className="text-[9px] text-lux-blue">NEW</span>
              )}
              {evt.type === 'graduate' && (
                <span className="text-[9px] text-lux-yellow">GRAD</span>
              )}
            </button>
          );
        })}

        {events.length === 0 && (
          <div className="flex items-center px-4 text-[10px] text-lux-dim animate-pulse">
            Connecting to live feed...
          </div>
        )}
      </div>
    </div>
  );
}
