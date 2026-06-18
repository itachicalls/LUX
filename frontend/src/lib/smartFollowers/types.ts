export type SmartFollowerCategory =
  | 'protocol'
  | 'cex_ecosystem'
  | 'dex_venue'
  | 'kol_trader'
  | 'media'
  | 'nft'
  | 'founder'
  | 'builder'
  | 'analyst'
  | 'solana_ct'
  | 'tech';

export interface SmartFollowerAccount {
  /** Normalized X handle without @ */
  handle: string;
  /** Short display name */
  name: string;
  /** Subtitle line in chips (tier + group) */
  label: string;
  category: SmartFollowerCategory;
  /** 1 = highest-signal; used for default sort in UI / intersection */
  tier: number;
}

/**
 * Matches: real `handle[]` from your LUX_SMART_FOLLOWER_PROVIDER (or similar) **∩** Lux registry. No in-app X API, no
 * synthetic followers.
 */
export interface SmartFollowersApiResponse {
  dataSource: 'external_provider';
  targetHandle: string;
  targetName?: string;
  smartFollowers: SmartFollowerAccount[];
  /** How many usernames the provider returned (before registry intersection) */
  followersScanned: number;
  note?: string;
}

export type SmartFollowersApiErrorCode =
  | 'INVALID_HANDLE'
  | 'NO_SOCIAL_DATA_PROVIDER'
  | 'PROVIDER_ERROR';

export type SmartFollowersApiErrorBody = {
  error: string;
  code?: SmartFollowersApiErrorCode;
  detail?: string;
};
