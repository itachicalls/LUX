import { create } from 'zustand';

export interface Position {
  id: string;
  mint: string;
  symbol: string;
  side: 'long' | 'short';
  size: number;
  entryPrice: number;
  markPrice: number;
  leverage: number;
  liquidationPrice: number;
  pnl: number;
  pnlPercent: number;
  fundingAccrued: number;
  openedAt: string;
}

export interface Order {
  id: string;
  mint: string;
  symbol: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit';
  price: number;
  size: number;
  filled: number;
  status: 'open' | 'partial' | 'filled' | 'cancelled';
  createdAt: string;
}

export interface Trade {
  id: string;
  mint: string;
  symbol: string;
  side: 'buy' | 'sell';
  price: number;
  size: number;
  fee: number;
  timestamp: string;
}

export interface UserBalance {
  balance: number;
  available: number;
  locked: number;
}

interface TradingState {
  /** `intel` = Social intel (smart followers) tab */
  view: 'discover' | 'trade' | 'intel';
  selectedMint: string | null;
  selectedSymbol: string;
  selectedTab: 'spot' | 'perp';
  positions: Position[];
  orders: Order[];
  trades: Trade[];
  balance: UserBalance | null;
  showLauncher: boolean;

  setView: (view: 'discover' | 'trade' | 'intel') => void;
  setSelectedMint: (mint: string | null, symbol?: string) => void;
  setSelectedTab: (tab: 'spot' | 'perp') => void;
  setPositions: (positions: Position[]) => void;
  addPosition: (position: Position) => void;
  updatePosition: (id: string, updates: Partial<Position>) => void;
  removePosition: (id: string) => void;
  setOrders: (orders: Order[]) => void;
  addOrder: (order: Order) => void;
  cancelOrder: (id: string) => void;
  updateOrder: (id: string, updates: Partial<Order>) => void;
  addTrade: (trade: Trade) => void;
  setTrades: (trades: Trade[]) => void;
  setBalance: (balance: UserBalance) => void;
  setShowLauncher: (show: boolean) => void;
}

export const useTradingStore = create<TradingState>((set) => ({
  view: 'discover',
  selectedMint: null,
  selectedSymbol: 'LUX',
  selectedTab: 'spot',
  positions: [],
  orders: [],
  trades: [],
  balance: null,
  showLauncher: false,

  setView: (view) => set({ view }),

  setSelectedMint: (mint, symbol) =>
    set({
      selectedMint: mint,
      selectedSymbol: symbol ?? 'LUX',
      ...(mint ? { view: 'trade' as const } : {}),
    }),

  setSelectedTab: (tab) => set({ selectedTab: tab }),

  setPositions: (positions) => set({ positions }),

  addPosition: (position) =>
    set((state) => ({ positions: [position, ...state.positions] })),

  updatePosition: (id, updates) =>
    set((state) => ({
      positions: state.positions.map((p) =>
        p.id === id ? { ...p, ...updates } : p
      ),
    })),

  removePosition: (id) =>
    set((state) => ({
      positions: state.positions.filter((p) => p.id !== id),
    })),

  setOrders: (orders) => set({ orders }),

  addOrder: (order) =>
    set((state) => ({ orders: [order, ...state.orders] })),

  cancelOrder: (id) =>
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === id ? { ...o, status: 'cancelled' as const } : o
      ),
    })),

  updateOrder: (id, updates) =>
    set((state) => ({
      orders: state.orders.map((o) =>
        o.id === id ? { ...o, ...updates } : o
      ),
    })),

  addTrade: (trade) =>
    set((state) => ({ trades: [trade, ...state.trades].slice(0, 200) })),

  setTrades: (trades) => set({ trades }),

  setBalance: (balance) => set({ balance }),

  setShowLauncher: (show) => set({ showLauncher: show }),
}));
