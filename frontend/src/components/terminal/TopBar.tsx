'use client';

import { useState, useCallback, useEffect } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useConnection } from '@solana/wallet-adapter-react';
import { shortenAddress, formatSOL } from '@/lib/format';
import { useTradingStore } from '@/stores/trading';
import { useTokenStore } from '@/stores/tokens';
import SearchDropdown from '@/components/discover/SearchDropdown';
import clsx from 'clsx';

export default function TopBar() {
  const { publicKey, connected, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const { connection } = useConnection();
  const [solBalance, setSolBalance] = useState<number | null>(null);

  const view = useTradingStore((s) => s.view);
  const setView = useTradingStore((s) => s.setView);
  const selectedMint = useTradingStore((s) => s.selectedMint);
  const setSelectedMint = useTradingStore((s) => s.setSelectedMint);
  const setShowLauncher = useTradingStore((s) => s.setShowLauncher);

  const selectedToken = useTokenStore((s) =>
    selectedMint ? s.getToken(selectedMint) : undefined
  );

  useEffect(() => {
    if (!publicKey || !connected) { setSolBalance(null); return; }
    let active = true;
    const fetchBalance = async () => {
      try {
        const bal = await connection.getBalance(publicKey);
        if (active) setSolBalance(bal);
      } catch { if (active) setSolBalance(null); }
    };
    fetchBalance();
    const interval = setInterval(fetchBalance, 15000);
    return () => { active = false; clearInterval(interval); };
  }, [publicKey, connected, connection]);

  const handleWalletClick = useCallback(() => {
    if (connected) disconnect();
    else setVisible(true);
  }, [connected, disconnect, setVisible]);

  const handleSelectToken = useCallback(
    (tokenOrMint: any) => {
      if (typeof tokenOrMint === 'string') setSelectedMint(tokenOrMint);
      else if (tokenOrMint?.mint) setSelectedMint(tokenOrMint.mint, tokenOrMint.symbol);
    },
    [setSelectedMint]
  );

  const handleBackToDiscover = useCallback(() => {
    setSelectedMint(null);
    setView('discover');
  }, [setSelectedMint, setView]);

  const goDiscover = useCallback(() => {
    setSelectedMint(null);
    setView('discover');
  }, [setSelectedMint, setView]);

  const goIntel = useCallback(() => {
    setView('intel');
  }, [setView]);

  return (
    <div className="relative flex items-center justify-between h-12 px-4 bg-[#0d0d0d] border-b border-[#1a1a1a] shrink-0">
      {/* Left */}
      <div className="flex items-center gap-3">
        {view === 'trade' && (
          <button
            onClick={handleBackToDiscover}
            className="flex items-center gap-1 text-xs text-lux-dim hover:text-white transition-colors mr-1 group"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="group-hover:-translate-x-0.5 transition-transform"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
            <span className="tracking-wider uppercase text-[10px] hidden sm:inline">Back</span>
          </button>
        )}
        <div className="flex items-center gap-2">
          <div className="lux-wordmark flex items-center leading-none" aria-label="Lux Terminal">
            <div className="lux-wordmark-track">
              {(['L', 'U', 'X'] as const).map((ch) => (
                <span key={ch} className="lux-letter-3d">
                  {ch}
                </span>
              ))}
            </div>
          </div>
          {view === 'discover' && (
            <span className="text-[8px] text-lux-dim tracking-[0.15em] uppercase leading-none hidden sm:inline">
              TERMINAL
            </span>
          )}
        </div>

        <div className="flex items-center rounded-md border border-lux-border/50 overflow-hidden shrink-0 max-w-[min(100%,200px)]">
          <button
            type="button"
            onClick={goDiscover}
            className={clsx(
              'px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider transition-colors',
              view === 'discover' ? 'bg-lux-panel text-lux-blue' : 'text-lux-dim hover:text-lux-text bg-black/40'
            )}
          >
            Discover
          </button>
          <button
            type="button"
            onClick={goIntel}
            className={clsx(
              'px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider border-l border-lux-border/40 transition-colors',
              view === 'intel' ? 'bg-violet-950/50 text-violet-300' : 'text-lux-dim hover:text-lux-text bg-black/40'
            )}
          >
            Social intel
          </button>
        </div>

        {/* Show selected token info in trade view */}
        {view === 'trade' && selectedToken && (
          <>
            <div className="w-px h-6 bg-lux-border/50" />
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-white">{selectedToken.symbol}</span>
              <span className="text-[10px] text-lux-dim truncate max-w-[100px]">{selectedToken.name}</span>
            </div>
          </>
        )}
      </div>

      {/* Center: Search */}
      <div className="flex-1 max-w-md mx-4">
        <SearchDropdown onSelectToken={handleSelectToken} />
      </div>

      {/* Right */}
      <div className="flex items-center gap-2.5">
        <button
          onClick={() => setShowLauncher(true)}
          className={clsx(
            'px-3.5 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider',
            'bg-gradient-to-r from-amber-500 to-orange-500',
            'text-black',
            'hover:shadow-[0_0_16px_rgba(255,165,0,0.3)] hover:scale-[1.02]',
            'active:scale-[0.98]',
            'transition-all duration-150'
          )}
        >
          Launch
        </button>

        <div className="flex items-center gap-1.5 px-2 py-1 rounded border border-lux-border/40 bg-lux-bg/50">
          <div className={clsx('w-1.5 h-1.5 rounded-full', connected ? 'bg-lux-green' : 'bg-amber-400')} />
          <span className="text-[9px] text-lux-dim uppercase tracking-wider">{connected ? 'devnet' : 'demo'}</span>
        </div>

        {connected && solBalance !== null && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="text-lux-dim">BAL</span>
            <span className="text-lux-text tabular-nums">{formatSOL(solBalance)}</span>
          </div>
        )}

        <button
          onClick={handleWalletClick}
          className={clsx(
            'text-[10px] px-3 py-1.5 rounded-md border transition-all font-mono',
            connected
              ? 'bg-[#111] border-lux-border text-lux-text hover:border-lux-red/40 hover:text-lux-red'
              : 'bg-lux-blue/10 border-lux-blue/30 text-lux-blue hover:bg-lux-blue/20'
          )}
        >
          {connected && publicKey ? shortenAddress(publicKey.toBase58()) : 'Connect'}
        </button>
      </div>
    </div>
  );
}
