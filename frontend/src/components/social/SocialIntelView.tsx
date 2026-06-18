'use client';

import { useCallback, useState } from 'react';
import clsx from 'clsx';
import { normalizeXHandle } from '@/lib/smartFollowers';
import SmartDataProviderBanner from '@/components/social/SmartDataProviderBanner';
import SmartFollowersPanel from '@/components/social/SmartFollowersPanel';

export default function SocialIntelView() {
  const [input, setInput] = useState('');
  const [activeHandle, setActiveHandle] = useState<string | null>(null);

  const onSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const h = normalizeXHandle(input);
      setActiveHandle(h);
    },
    [input]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-lux-bg">
      <div className="shrink-0 border-b border-lux-border px-4 py-4 bg-gradient-to-b from-violet-950/20 to-transparent">
        <h1 className="text-sm font-bold text-white tracking-wide uppercase mb-1">Social intel</h1>
        <div className="mb-3 max-w-2xl">
          <SmartDataProviderBanner />
        </div>
        <p className="text-[10px] text-lux-dim max-w-xl mb-4">
          Enter a handle. Lux <strong>POSTs</strong> JSON <code className="text-lux-muted">{`{ "handle" }`}</code> to{' '}
          <code className="text-lux-muted">LUX_SMART_FOLLOWER_PROVIDER_URL</code>, then intersects the response with the smart list.
        </p>
        <form onSubmit={onSearch} className="flex flex-wrap items-center gap-2 max-w-lg">
          <span className="text-lux-muted text-sm">@</span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/^@+/, ''))}
            placeholder="username"
            className={clsx(
              'flex-1 min-w-[140px] px-3 py-2 rounded-md bg-[#111] border border-lux-border text-sm text-white',
              'placeholder:text-lux-dim focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/20'
            )}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider bg-violet-600 text-white hover:bg-violet-500 transition-colors"
          >
            Scan
          </button>
        </form>
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-4">
        {!activeHandle && (
          <div className="h-full flex items-center justify-center text-[11px] text-lux-dim text-center px-4">
            Search a public profile to load real registry overlap from X follower data.
          </div>
        )}
        {activeHandle && <SmartFollowersPanel handle={activeHandle} showCostBanner={false} />}
      </div>
    </div>
  );
}
