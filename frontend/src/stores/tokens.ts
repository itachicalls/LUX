import { create } from 'zustand';
import { isFreshBondingLaunch } from '@/lib/newDeploy';

export type TokenSource =
  | 'lux'
  | 'pumpfun'
  | 'moonshot'
  | 'raydium'
  | 'jupiter'
  | 'meteora'
  | 'orca'
  | 'other';

export interface TokenInfo {
  mint: string;
  name: string;
  symbol: string;
  imageUrl: string;
  /** DexScreener returned `info.imageUrl` / `icon` — used to avoid SURGE spotlight on placeholder art. */
  hasDexProfileImage?: boolean;
  description: string;
  creator: string;
  marketCap: number;
  price: number;
  change24h: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  holders: number;
  supply: number;
  status: 'bonding' | 'graduating' | 'graduated';
  createdAt: string;
  source: TokenSource;
  /** Raw DexScreener dexId (e.g. pumpswap, raydium, meteora) — used for venue filters */
  dexId: string;
  txCount?: number;
  pairAddress?: string;
  dexUrl?: string;
  websites?: string[];
  socials?: { type: string; url: string }[];
  /** Quote token symbol from pair (SOL / USDC) */
  quoteSymbol?: string;
  /** Last price in quote (native) from DEX */
  priceNative?: number;
  liquidityUsd?: number;
  buys24h?: number;
  sells24h?: number;
  changeM5?: number;
  changeH1?: number;
  changeH6?: number;
}

export interface PriceData {
  price: number;
  change24h: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  lastUpdate: number;
}

interface TokenState {
  tokens: Map<string, TokenInfo>;
  trending: string[];
  prices: Map<string, PriceData>;
  filter: 'all' | 'new' | 'graduating' | 'graduated';
  loading: boolean;

  setTokens: (tokens: TokenInfo[]) => void;
  addTokens: (tokens: TokenInfo[]) => void;
  /** Replace rows for these mints with fresh API snapshots (bootstrap / polling). */
  upsertTokens: (tokens: TokenInfo[]) => void;
  addToken: (token: TokenInfo) => void;
  updateToken: (mint: string, updates: Partial<TokenInfo>) => void;
  removeToken: (mint: string) => void;
  setTrending: (mints: string[]) => void;
  updatePrice: (mint: string, data: PriceData) => void;
  setFilter: (filter: 'all' | 'new' | 'graduating' | 'graduated') => void;
  setLoading: (loading: boolean) => void;

  getTokenList: () => TokenInfo[];
  getFilteredTokens: () => TokenInfo[];
  getToken: (mint: string) => TokenInfo | undefined;
  getPrice: (mint: string) => PriceData | undefined;
}

export const useTokenStore = create<TokenState>((set, get) => ({
  tokens: new Map(),
  trending: [],
  prices: new Map(),
  filter: 'all',
  loading: true,

  setTokens: (tokens) =>
    set(() => {
      const map = new Map<string, TokenInfo>();
      tokens.forEach((t) => map.set(t.mint, t));
      return { tokens: map };
    }),

  addTokens: (tokens) =>
    set((state) => {
      const next = new Map(state.tokens);
      tokens.forEach((t) => {
        if (!next.has(t.mint) || t.volume24h > (next.get(t.mint)?.volume24h || 0)) {
          next.set(t.mint, t);
        }
      });
      return { tokens: next };
    }),

  upsertTokens: (tokens) =>
    set((state) => {
      const next = new Map(state.tokens);
      for (const t of tokens) {
        next.set(t.mint, t);
      }
      return { tokens: next };
    }),

  addToken: (token) =>
    set((state) => {
      const next = new Map(state.tokens);
      next.set(token.mint, token);
      return { tokens: next };
    }),

  updateToken: (mint, updates) =>
    set((state) => {
      const existing = state.tokens.get(mint);
      if (!existing) return state;
      const next = new Map(state.tokens);
      next.set(mint, { ...existing, ...updates });
      return { tokens: next };
    }),

  removeToken: (mint) =>
    set((state) => {
      const next = new Map(state.tokens);
      next.delete(mint);
      return { tokens: next };
    }),

  setTrending: (mints) => set({ trending: mints }),

  updatePrice: (mint, data) =>
    set((state) => {
      const next = new Map(state.prices);
      next.set(mint, data);
      return { prices: next };
    }),

  setFilter: (filter) => set({ filter }),
  setLoading: (loading) => set({ loading }),

  getTokenList: () => Array.from(get().tokens.values()),

  getFilteredTokens: () => {
    const { tokens, filter } = get();
    const list = Array.from(tokens.values());
    if (filter === 'all') return list;
    if (filter === 'new') {
      return list
        .filter(isFreshBondingLaunch)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return list.filter((t) => t.status === filter);
  },

  getToken: (mint) => get().tokens.get(mint),
  getPrice: (mint) => get().prices.get(mint),
}));
