import { useEffect, useCallback } from 'react';
import { useWebSocket, WsMessage } from './useWebSocket';
import { useTokenStore, PriceData } from '@/stores/tokens';

export function usePrices() {
  const { connected, subscribe, unsubscribe, onMessage } = useWebSocket();
  const updatePrice = useTokenStore((s) => s.updatePrice);
  const prices = useTokenStore((s) => s.prices);

  useEffect(() => {
    if (!connected) return;

    subscribe('prices');

    const unsub = onMessage((msg: WsMessage) => {
      if (msg.type === 'price_update' && msg.data) {
        const { mint, price, change24h, volume24h, high24h, low24h } = msg.data;
        if (mint && typeof price === 'number') {
          updatePrice(mint, {
            price,
            change24h: change24h ?? 0,
            volume24h: volume24h ?? 0,
            high24h: high24h ?? price,
            low24h: low24h ?? price,
            lastUpdate: Date.now(),
          });
        }
      }
    });

    return () => {
      unsubscribe('prices');
      unsub();
    };
  }, [connected, subscribe, unsubscribe, onMessage, updatePrice]);

  const getPrice = useCallback(
    (mint: string): PriceData | undefined => {
      return prices.get(mint);
    },
    [prices]
  );

  return { prices, getPrice, connected };
}
