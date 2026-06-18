'use client';

import clsx from 'clsx';

/**
 * Lux does not call the X(Twitter) developer API. You wire a real HTTP data source.
 */
export default function SmartDataProviderBanner({ compact }: { compact?: boolean }) {
  return (
    <div
      className={clsx(
        'rounded-md border border-lux-border/50 bg-[#0f0f12] text-lux-dim',
        compact ? 'p-1.5 text-[8px] leading-relaxed' : 'p-2.5 text-[9px] leading-relaxed'
      )}
      role="status"
    >
      <p className={clsx('font-bold text-lux-text/90', compact ? 'mb-0.5' : 'mb-1')}>
        No X API in Lux — you bring the social graph
      </p>
      <p>
        Set <code className="text-lux-muted">LUX_SMART_FOLLOWER_PROVIDER_URL</code> to a <strong>POST</strong> endpoint
        you operate (or a vendor you pay). It must return a real JSON list: <code className="text-lux-muted">followerUsernames</code>{' '}
        or <code className="text-lux-muted">smartHandles</code>. Lux intersects with <code className="text-lux-muted">registry.ts</code> only
        — never invents accounts.
      </p>
    </div>
  );
}
