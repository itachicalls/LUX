'use client';

import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import type { SmartFollowersApiResponse, SmartFollowersApiErrorBody } from '@/lib/smartFollowers/types';
import SmartDataProviderBanner from '@/components/social/SmartDataProviderBanner';

function avatarUrl(handle: string) {
  return `https://unavatar.io/twitter/${encodeURIComponent(handle)}?fallback=false`;
}

export default function SmartFollowersPanel({
  handle,
  compact,
  showCostBanner = true,
}: {
  handle: string | null;
  compact?: boolean;
  /** Set false when the parent (e.g. Social intel) already shows the data-provider banner */
  showCostBanner?: boolean;
}) {
  const [data, setData] = useState<SmartFollowersApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [errCode, setErrCode] = useState<SmartFollowersApiErrorBody['code'] | undefined>(undefined);

  const load = useCallback(async (h: string) => {
    setLoading(true);
    setErr(null);
    setErrCode(undefined);
    try {
      const res = await fetch(`/api/smart-followers?q=${encodeURIComponent(h)}`, { cache: 'no-store' });
      const json = (await res.json()) as (SmartFollowersApiResponse & SmartFollowersApiErrorBody) | { error?: string };
      if (!res.ok) {
        const errBody = json as SmartFollowersApiErrorBody;
        setErrCode(errBody.code);
        throw new Error(errBody.error || (json as { error?: string }).error || res.statusText);
      }
      setErrCode(undefined);
      setData(json as SmartFollowersApiResponse);
    } catch (e) {
      setData(null);
      const message = e instanceof Error ? e.message : 'Request failed';
      setErr(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!handle) {
      setData(null);
      setErr(null);
      setErrCode(undefined);
      return;
    }
    void load(handle);
  }, [handle, load]);

  if (!handle) {
    return (
      <div
        className={clsx(
          'rounded-lg border border-lux-border/40 bg-[#0d0d10] text-lux-dim',
          compact ? 'p-2 text-[9px]' : 'p-4 text-[10px]'
        )}
      >
        No X (Twitter) link on this token&apos;s Dex profile. Add socials on the pair or look up the team handle in{' '}
        <span className="text-lux-muted">Social intel</span>.
      </div>
    );
  }

  return (
    <div className={clsx('flex flex-col min-h-0 gap-2', compact ? 'min-h-[120px]' : 'min-h-[200px]')}>
      {showCostBanner && (compact ? <SmartDataProviderBanner compact /> : <SmartDataProviderBanner />)}

      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={clsx('font-bold uppercase tracking-wider text-lux-purple', compact ? 'text-[9px]' : 'text-[10px]')}
          >
            Smart followers
          </span>
          {!loading && data && (
            <span className={clsx('text-lux-text tabular-nums', compact ? 'text-[9px]' : 'text-xs')}>
              {data.smartFollowers.length} match{data.smartFollowers.length === 1 ? '' : 'es'}
            </span>
          )}
        </div>
        {!loading && data && data.dataSource === 'external_provider' && (
          <span className="text-[8px] text-lux-dim tabular-nums">
            {data.followersScanned.toLocaleString()} usernames from provider
          </span>
        )}
      </div>

      {loading && (
        <div className={clsx('text-lux-dim animate-pulse', compact ? 'text-[9px]' : 'text-[10px]')}>
          Calling your smart-follower data provider…
        </div>
      )}

      {err && !loading && (
        <div className="rounded border border-lux-border/50 bg-red-950/20 p-2 text-lux-red text-[10px] space-y-1">
          <div className="font-bold">Could not load real smart followers</div>
          <div className="text-lux-dim/90 font-normal leading-snug">{err}</div>
          {errCode === 'NO_SOCIAL_DATA_PROVIDER' && (
            <p className="text-[9px] text-lux-muted">
              Set <code className="text-lux-text">LUX_SMART_FOLLOWER_PROVIDER_URL</code> in the server environment (e.g.{' '}
              <code className="text-lux-text">frontend/.env.local</code>) to your own POST API that returns follower usernames
              or pre-filtered smart handles (see <code className="text-lux-text">fetchFromProvider.ts</code> contract). Then
              restart <code className="text-lux-text">npm run dev</code>.
            </p>
          )}
        </div>
      )}

      {!loading && data && (
        <>
          {data.smartFollowers.length === 0 && !err && (
            <p className={clsx('text-lux-dim', compact ? 'text-[9px]' : 'text-[10px]')}>
              None of the usernames your provider returned are on the Lux smart list (or the provider list was empty). Expand
              <code className="text-lux-muted"> registry.ts</code> or have your pipeline return a richer follower set.
            </p>
          )}
          <div
            className={clsx(
              'grid gap-1.5 overflow-auto min-h-0',
              compact
                ? 'grid-cols-1 sm:grid-cols-2 max-h-[220px]'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-h-[min(52vh,520px)]'
            )}
          >
            {data.smartFollowers.map((acc) => (
              <a
                key={acc.handle}
                href={`https://x.com/${acc.handle}`}
                target="_blank"
                rel="noreferrer"
                className={clsx(
                  'flex items-center gap-2 rounded-md border border-violet-500/25 bg-[#121018] px-2 py-1.5',
                  'hover:border-violet-400/50 hover:bg-violet-500/5 transition-colors text-left min-w-0'
                )}
              >
                <img
                  src={avatarUrl(acc.handle)}
                  alt=""
                  className="w-7 h-7 rounded-full bg-lux-border shrink-0 object-cover"
                  loading="lazy"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0 text-[8px] font-bold tabular-nums text-violet-300/90">T{acc.tier}</span>
                    <span className={clsx('font-bold text-white truncate', compact ? 'text-[9px]' : 'text-[10px]')}>
                      @{acc.handle}
                    </span>
                  </div>
                  <div className={clsx('text-lux-muted truncate', compact ? 'text-[8px]' : 'text-[9px]')}>
                    {acc.name} — {acc.label.replace(/^T\d+ · /, '')}
                  </div>
                </div>
              </a>
            ))}
          </div>
          {data.note && <p className={clsx('text-lux-muted/90 leading-snug', compact ? 'text-[8px]' : 'text-[9px]')}>{data.note}</p>}
          <p
            className={clsx(
              'text-lux-dim/80 leading-snug',
              compact ? 'text-[8px]' : 'text-[9px]'
            )}
          >
            Shown: <strong>provider usernames</strong> ∩ <code className="text-lux-text/90">registry.ts</code> for @
            {data.targetHandle}. Your server owns where those usernames come from (ETL, vendor, etc.) — not Lux.
          </p>
        </>
      )}
    </div>
  );
}
