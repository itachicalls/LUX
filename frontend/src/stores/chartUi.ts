import { create } from 'zustand';

export type ChartInterval = '30s' | '1m' | '5m' | '15m' | '1H' | '4H' | '1D';
export type ChartQuote = 'usd' | 'sol';
export type ChartSeriesMode = 'price' | 'mcap';

interface ChartUiState {
  interval: ChartInterval;
  quote: ChartQuote;
  seriesMode: ChartSeriesMode;
  overlayMyTrades: boolean;
  overlayOtherTrades: boolean;
  timeFilterEnabled: boolean;
  dexShowTradesOnChart: boolean;
  setInterval: (v: ChartInterval) => void;
  setQuote: (v: ChartQuote) => void;
  setSeriesMode: (v: ChartSeriesMode) => void;
  setOverlayMyTrades: (v: boolean) => void;
  setOverlayOtherTrades: (v: boolean) => void;
  setTimeFilterEnabled: (v: boolean) => void;
  setDexShowTradesOnChart: (v: boolean) => void;
}

export const useChartUiStore = create<ChartUiState>((set) => ({
  interval: '5m',
  quote: 'usd',
  seriesMode: 'price',
  overlayMyTrades: false,
  overlayOtherTrades: true,
  timeFilterEnabled: false,
  dexShowTradesOnChart: false,
  setInterval: (interval) => set({ interval }),
  setQuote: (quote) => set({ quote }),
  setSeriesMode: (seriesMode) => set({ seriesMode }),
  setOverlayMyTrades: (overlayMyTrades) => set({ overlayMyTrades }),
  setOverlayOtherTrades: (overlayOtherTrades) => set({ overlayOtherTrades }),
  setTimeFilterEnabled: (timeFilterEnabled) => set({ timeFilterEnabled }),
  setDexShowTradesOnChart: (dexShowTradesOnChart) => set({ dexShowTradesOnChart }),
}));
