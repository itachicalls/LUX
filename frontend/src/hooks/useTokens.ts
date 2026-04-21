import { useEffect, useState } from 'react';
import { useWebSocket, WsMessage } from './useWebSocket';
import { useTokenStore, TokenInfo } from '@/stores/tokens';
import api from '@/lib/api';
import { UNKNOWN_PAIR_CREATED_AT } from '@/lib/newDeploy';

export function useTokens() {
  const { connected, subscribe, unsubscribe, onMessage } = useWebSocket();
  const { addTokens, addToken, updateToken, setTrending } = useTokenStore();
  const tokens = useTokenStore((s) => s.getTokenList());
  const trending = useTokenStore((s) => s.trending);
  const filter = useTokenStore((s) => s.filter);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const [tokenList, trendingList] = await Promise.all([
          api.getTokens().catch(() => []),
          api.getTrending().catch(() => []),
        ]);
        if (cancelled) return;
        if (Array.isArray(tokenList) && tokenList.length > 0) {
          addTokens(tokenList);
        }
        if (Array.isArray(trendingList) && trendingList.length > 0) {
          setTrending(trendingList.map((t: any) => t.mint ?? t));
        }
      } catch {
        // Engine API not running - DexScreener data will load from page.tsx
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => { cancelled = true; };
  }, [addTokens, setTrending]);

  useEffect(() => {
    if (!connected) return;

    subscribe('tokens');

    const unsub = onMessage((msg: WsMessage) => {
      if (msg.type === 'new_token' && msg.data) {
        const token: TokenInfo = {
          mint: msg.data.mint,
          name: msg.data.name ?? '',
          symbol: msg.data.symbol ?? '',
          imageUrl: msg.data.imageUrl ?? '',
          hasDexProfileImage: !!(msg.data.imageUrl && /^https?:\/\//i.test(String(msg.data.imageUrl).trim())),
          description: msg.data.description ?? '',
          creator: msg.data.creator ?? '',
          marketCap: msg.data.marketCap ?? 0,
          price: msg.data.price ?? 0,
          change24h: 0,
          volume24h: 0,
          high24h: msg.data.price ?? 0,
          low24h: msg.data.price ?? 0,
          holders: msg.data.holders ?? 0,
          supply: msg.data.supply ?? 0,
          status: msg.data.status ?? 'bonding',
          createdAt: (() => {
            const c = msg.data.createdAt;
            if (typeof c === 'number' && c > 0) return new Date(c).toISOString();
            if (typeof c === 'string' && c && c !== UNKNOWN_PAIR_CREATED_AT) {
              const ts = new Date(c).getTime();
              if (Number.isFinite(ts) && ts > 946684800000) return c;
            }
            return UNKNOWN_PAIR_CREATED_AT;
          })(),
          source: msg.data.source ?? 'lux',
          dexId: msg.data.dexId ?? 'lux',
          txCount: msg.data.txCount ?? 0,
        };
        addToken(token);
      }

      if (msg.type === 'token_update' && msg.data?.mint) {
        updateToken(msg.data.mint, msg.data);
      }

      if (msg.type === 'trending_update' && Array.isArray(msg.data)) {
        setTrending(msg.data.map((t: any) => t.mint ?? t));
      }
    });

    return () => {
      unsubscribe('tokens');
      unsub();
    };
  }, [connected, subscribe, unsubscribe, onMessage, addToken, updateToken, setTrending]);

  return { tokens, trending, loading, filter };
}
