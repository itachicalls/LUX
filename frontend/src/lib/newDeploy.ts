/** `mapPairToToken` uses this when DexScreener omits `pairCreatedAt` — never treat as “new”. */
export const UNKNOWN_PAIR_CREATED_AT = '1970-01-01T00:00:00.000Z';

/** Max age from real `pairCreatedAt` for “new launch” lists (not 7d — that mixed old curve tokens into New). */
export const NEW_LAUNCH_MAX_MS = 6 * 60 * 60 * 1000;

/** @deprecated alias — use {@link NEW_LAUNCH_MAX_MS} */
export const NEW_DEPLOY_MAX_MS = NEW_LAUNCH_MAX_MS;

export type NewDeployCheck = { status: string; createdAt: string };

export function hasKnownPairCreation(t: NewDeployCheck): boolean {
  return t.createdAt !== UNKNOWN_PAIR_CREATED_AT;
}

/**
 * Recently listed **pre-graduation** pairs with a real Dex `pairCreatedAt`.
 * Used for broad “New” filters (includes bonding + graduating).
 */
export function isNewDeployToken(t: NewDeployCheck): boolean {
  if (t.status === 'graduated') return false;
  if (!hasKnownPairCreation(t)) return false;
  const ts = new Date(t.createdAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts < NEW_LAUNCH_MAX_MS;
}

/**
 * Discover pipeline **New** column: **bonding only**, still within {@link NEW_LAUNCH_MAX_MS} of pair creation.
 * Newly minted / live curve launches — not graduating-near-migration or graduated pools.
 */
export function isFreshBondingLaunch(t: NewDeployCheck): boolean {
  return t.status === 'bonding' && isNewDeployToken(t);
}
