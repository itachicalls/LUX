'use client';

import { useState, useEffect, useMemo } from 'react';
import { useTokenStore } from '@/stores/tokens';
import { formatNumber } from '@/lib/format';

export default function StatusBar() {
  const [time, setTime] = useState('');
  const [blockHeight, setBlockHeight] = useState(0);
  const tokens = useTokenStore((s) => s.getTokenList());
  const loading = useTokenStore((s) => s.loading);
  const tokenCount = tokens.length;

  const totalVolume = useMemo(() => {
    return tokens.reduce((sum, t) => sum + (t.volume24h || 0), 0);
  }, [tokens]);

  const totalTxns = useMemo(() => {
    return tokens.reduce((sum, t) => sum + (t.txCount || 0), 0);
  }, [tokens]);

  useEffect(() => {
    const tick = () => {
      setTime(new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setBlockHeight(285_000_000 + Math.floor(Math.random() * 1_000_000));
    const id = setInterval(() => setBlockHeight((p) => p + 1), 400);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex items-center justify-between h-6 px-4 bg-[#080808] border-t border-[#141414] text-[9px] font-mono shrink-0">
      <div className="flex items-center gap-2">
        <div className={`w-1.5 h-1.5 rounded-full ${loading ? 'bg-amber-400 animate-pulse' : 'bg-lux-green'}`} />
        <span className={loading ? 'text-amber-400' : 'text-lux-green'}>
          {loading ? 'LOADING' : 'LIVE DATA'}
        </span>
        <span className="text-[#222]">|</span>
        <span className="text-lux-dim">Flux · DEX bootstrap</span>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <span className="text-lux-dim">TOKENS</span>
          <span className="text-lux-text tabular-nums">{tokenCount}</span>
        </div>
        <span className="text-[#222]">|</span>
        <div className="flex items-center gap-1.5">
          <span className="text-lux-dim">VOL 24H</span>
          <span className="text-lux-yellow tabular-nums">${formatNumber(totalVolume)}</span>
        </div>
        <span className="text-[#222]">|</span>
        <div className="flex items-center gap-1.5">
          <span className="text-lux-dim">TXNS</span>
          <span className="text-lux-blue tabular-nums">{formatNumber(totalTxns)}</span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-lux-dim">BLK</span>
          <span className="text-lux-text tabular-nums">{blockHeight.toLocaleString()}</span>
        </div>
        <span className="text-[#222]">|</span>
        <span className="text-lux-muted tabular-nums">{time}</span>
      </div>
    </div>
  );
}
