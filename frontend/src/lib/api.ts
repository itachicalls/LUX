const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${body}`);
  }
  return res.json();
}

export const api = {
  getTokens: () => request<any[]>('/api/v1/tokens'),
  getToken: (mint: string) => request<any>(`/api/v1/tokens/${mint}`),
  getTrending: () => request<any[]>('/api/v1/tokens/trending'),
  getPrice: (mint: string) => request<any>(`/api/v1/prices/${mint}`),
  getCandles: (mint: string, interval: string = '1m') =>
    request<any[]>(`/api/v1/prices/${mint}/candles?interval=${interval}`),
  getOrderbook: (mint: string) => request<any>(`/api/v1/orderbook/${mint}`),
  submitOrder: (order: {
    mint: string;
    side: 'buy' | 'sell';
    type: 'market' | 'limit';
    size: number;
    price?: number;
    leverage?: number;
    trader: string;
  }) =>
    request<any>('/api/v1/orders', {
      method: 'POST',
      body: JSON.stringify(order),
    }),
  cancelOrder: (id: string) =>
    request<any>(`/api/v1/orders/${id}`, { method: 'DELETE' }),
  getPositions: (trader: string) =>
    request<any[]>(`/api/v1/positions/${trader}`),
  deposit: (data: { trader: string; amount: number; txSignature: string }) =>
    request<any>('/api/v1/account/deposit', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  withdraw: (data: { trader: string; amount: number }) =>
    request<any>('/api/v1/account/withdraw', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getBalance: (trader: string) =>
    request<{ balance: number; available: number; locked: number }>(
      `/api/v1/account/${trader}`
    ),
  getVault: (mint: string) => request<any>(`/api/v1/vaults/${mint}`),
  getFunding: (mint: string) => request<any>(`/api/v1/funding/${mint}`),
  getLeaderboard: () => request<any[]>('/api/v1/leaderboard'),
  grindAddress: () =>
    request<{ address: string; status: string }>('/api/v1/tokens/grind', {
      method: 'POST',
    }),
  launchToken: (data: {
    name: string;
    symbol: string;
    description: string;
    imageUrl: string;
    initialBuySOL: number;
    creator: string;
  }) =>
    request<any>('/api/v1/tokens/launch', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export default api;
