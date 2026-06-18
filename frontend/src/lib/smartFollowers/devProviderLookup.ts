/**
 * **Dev / manual lookup** when `DATABASE_URL` is unset.
 * If `DATABASE_URL` is set, the built-in provider reads `lux_social_follower_edges` instead (see `socialCache/postgres.ts`).
 *
 * Fill with real usernames *you* obtained from a source you trust (batch export, vendor snapshot, hand research).
 * Keys: target @handle, lowercase, no @. Values: that account’s **follower** usernames (or a subset) as strings.
 */
export const DEV_SMART_FOLLOWER_LOOKUP: Readonly<Record<string, string[]>> = {
  // 'someproject': ['VitalikButerin', 'aeyakovenko', 'cobie'],
};
