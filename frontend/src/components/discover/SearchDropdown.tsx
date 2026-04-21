'use client';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import { useTradingStore } from '@/stores/trading';
import { formatPrice, formatPercent } from '@/lib/format';
import { searchTokens } from '@/lib/dexscreener';

interface SearchDropdownProps {
  onSelectToken: (token: TokenInfo | any) => void;
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-white font-bold">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </>
  );
}

export default function SearchDropdown({ onSelectToken }: SearchDropdownProps) {
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [apiResults, setApiResults] = useState<TokenInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<NodeJS.Timeout>();
  const tokens = useTokenStore((s) => s.getTokenList());
  const addTokens = useTokenStore((s) => s.addTokens);

  const localResults = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return tokens.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.symbol.toLowerCase().includes(q) ||
        t.mint.toLowerCase().includes(q)
    );
  }, [tokens, query]);

  const results = useMemo(() => {
    const localMints = new Set(localResults.map((t) => t.mint));
    const deduped = apiResults.filter((t) => !localMints.has(t.mint));
    return [...localResults, ...deduped];
  }, [localResults, apiResults]);

  useEffect(() => {
    if (!query.trim() || query.length < 2) {
      setApiResults([]);
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const tokens = await searchTokens(query);
        setApiResults(tokens);
      } catch {
        setApiResults([]);
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  const showDropdown = isFocused && query.trim().length > 0;

  useEffect(() => {
    setSelectedIndex(0);
  }, [results.length]);

  const selectToken = useCallback(
    (token: TokenInfo) => {
      addTokens([token]);
      useTradingStore.getState().setSelectedMint(token.mint, token.symbol);
      onSelectToken(token);
      setQuery('');
      setIsFocused(false);
      inputRef.current?.blur();
    },
    [onSelectToken, addTokens]
  );

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showDropdown) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        selectToken(results[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      inputRef.current?.blur();
    }
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative font-mono">
      <div className="relative">
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 text-lux-dim"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search any Solana token..."
          className={clsx(
            'w-full bg-lux-panel border border-lux-border rounded-lg',
            'pl-9 pr-3 py-2 text-[12px] text-lux-text',
            'placeholder:text-lux-dim/60',
            'focus:outline-none focus:border-lux-blue/40',
            'transition-colors duration-150'
          )}
        />
        {searching && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <div className="w-3 h-3 border border-lux-blue/40 border-t-lux-blue rounded-full animate-spin" />
          </div>
        )}
        {!searching && query && (
          <button
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-lux-dim hover:text-lux-text transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          className={clsx(
            'absolute top-full left-0 right-0 mt-1 z-50',
            'bg-lux-panel border border-lux-border rounded-lg',
            'shadow-[0_8px_32px_rgba(0,0,0,0.6)]',
            'overflow-hidden animate-fade-in max-h-[400px] overflow-y-auto'
          )}
        >
          {results.length === 0 && !searching ? (
            <div className="px-4 py-6 text-center">
              <span className="text-lux-dim text-[11px]">
                {query.length < 2 ? 'Type at least 2 characters...' : 'No tokens found'}
              </span>
            </div>
          ) : (
            <>
              {results.map((token, idx) => {
                const changePositive = token.change24h >= 0;
                return (
                  <button
                    key={token.mint}
                    onClick={() => selectToken(token)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={clsx(
                      'w-full flex items-center gap-3 px-3 py-2.5 text-left',
                      'transition-colors duration-75',
                      idx === selectedIndex ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
                    )}
                  >
                    <div className="flex-shrink-0 w-7 h-7 rounded-md flex items-center justify-center overflow-hidden bg-[#1a1a1a]">
                      {token.imageUrl ? (
                        <img
                          src={token.imageUrl}
                          alt={token.symbol}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-white font-bold text-[10px] select-none">{token.symbol.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-white text-[12px] font-semibold">{highlightMatch(token.symbol, query)}</span>
                        <span className="text-lux-dim text-[10px] truncate">{highlightMatch(token.name, query)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-lux-text text-[11px] tabular-nums">{formatPrice(token.price)}</span>
                      <span className={clsx('text-[10px] tabular-nums font-medium', changePositive ? 'text-lux-green' : 'text-lux-red')}>
                        {formatPercent(token.change24h)}
                      </span>
                    </div>
                  </button>
                );
              })}
              {searching && (
                <div className="px-4 py-2 text-center text-[10px] text-lux-dim animate-pulse">
                  Searching DexScreener...
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
