import { normalizeXHandle } from './parseTwitter';
import { matchFollowersToRegistry } from './intersectFromFollowers';
import { fetchSmartFollowerUsernamesFromProvider } from './fetchFromProvider';
import type { SmartFollowersApiResponse, SmartFollowersApiErrorBody, SmartFollowersApiErrorCode } from './types';

type Result = { ok: true; data: SmartFollowersApiResponse } | { ok: false; status: number; body: SmartFollowersApiErrorBody };

function errCodeForProvider(status: number, message: string): SmartFollowersApiErrorCode {
  if (status === 503 && message.includes('LUX_SMART_FOLLOWER_PROVIDER_URL')) {
    return 'NO_SOCIAL_DATA_PROVIDER';
  }
  return 'PROVIDER_ERROR';
}

/**
 * Fetches a real username set from your configured `LUX_SMART_FOLLOWER_PROVIDER` HTTP service, then
 * returns **only** the intersection with `registry.ts`. No X developer API, no random rows.
 */
export async function getSmartFollowersData(handleRaw: string | null): Promise<Result> {
  const targetHandle = normalizeXHandle(handleRaw || '');
  if (!targetHandle) {
    return {
      ok: false,
      status: 400,
      body: { error: 'Invalid or missing X handle.', code: 'INVALID_HANDLE' },
    };
  }

  const provider = await fetchSmartFollowerUsernamesFromProvider(targetHandle);
  if (!provider.ok) {
    return {
      ok: false,
      status: provider.status,
      body: {
        error: provider.error,
        code: errCodeForProvider(provider.status, provider.error),
        detail: provider.error,
      },
    };
  }

  const smartFollowers = matchFollowersToRegistry(provider.usernames);
  const n = provider.usernames.length;

  return {
    ok: true,
    data: {
      dataSource: 'external_provider',
      targetHandle,
      targetName: provider.targetName,
      smartFollowers,
      followersScanned: n,
      note:
        n === 0
          ? 'Provider returned 0 usernames. Your pipeline may have no data for this handle yet, or the list is empty.'
          : 'Sources: your LUX_SMART_FOLLOWER_PROVIDER. Lux only filters these usernames through registry.ts (no X API in-app).',
    },
  };
}
