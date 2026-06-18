import type { SmartFollowerAccount } from './types';
import { SMART_FOLLOWER_REGISTRY } from './registry';

const REGISTRY = (() => {
  const m = new Map<string, SmartFollowerAccount>();
  for (const acc of SMART_FOLLOWER_REGISTRY) {
    m.set(acc.handle.toLowerCase(), acc);
  }
  return m;
})();

/**
 * For each X follower `username` from the API, keep rows that exist in the Lux smart registry.
 * Sorted by tier (T1 first), then handle.
 */
export function matchFollowersToRegistry(followerUsernames: string[]): SmartFollowerAccount[] {
  const out = new Map<string, SmartFollowerAccount>();
  for (const raw of followerUsernames) {
    if (!raw) continue;
    const h = raw.trim().toLowerCase();
    const acc = REGISTRY.get(h);
    if (acc) out.set(h, acc);
  }
  return Array.from(out.values()).sort(
    (a, b) => a.tier - b.tier || a.handle.toLowerCase().localeCompare(b.handle.toLowerCase(), 'en')
  );
}
