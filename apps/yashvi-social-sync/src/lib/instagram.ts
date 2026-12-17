import { isStorageReady } from '@/db';
import { getApiCredential } from '@/db/repository';
import { fetchWithRetry, HttpRequestError, sanitizeErrorMessage } from './http';
import { getAppBaseUrl } from './formatting';

export interface InstagramProfile {
  id: string;
  userId: string;
  username: string;
  name: string | null;
  accountType: string | null;
  profilePictureUrl: string | null;
}

export interface InstagramMediaItem {
  id: string;
  caption: string | null;
  media_type: string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  username?: string;
}

export interface InstagramMediaPage {
  items: InstagramMediaItem[];
  nextCursor: string | null;
  hasNextPage: boolean;
}

export interface InstagramTokenBundle {
  accessToken: string;
  userId: string;
  expiresInSeconds: number;
  scopes: string[];
}

async function getInstagramConfig() {
  let appId = process.env.INSTAGRAM_APP_ID?.trim();
  let appSecret = process.env.INSTAGRAM_APP_SECRET?.trim();
  let redirectUri =
    process.env.INSTAGRAM_REDIRECT_URI?.trim() ||
    `${getAppBaseUrl()}/api/oauth/instagram/callback`;
  const graphVersion = process.env.INSTAGRAM_GRAPH_VERSION?.trim() || 'v21.0';

  if (isStorageReady()) {
    try {
      const dbCred = await getApiCredential('instagram');
      if (dbCred) {
        appId = dbCred.clientId;
        appSecret = dbCred.clientSecret;
        if (dbCred.redirectUri) redirectUri = dbCred.redirectUri;
      }
    } catch {
      // Fall back to environment variables if storage credential lookup is unavailable
    }
  }

  if (!appId || !appSecret) {
    throw new Error(
      'Instagram App ID & Secret are not configured yet. Add them in Settings -> API Credentials or environment variables.'
    );
  }

  return { appId, appSecret, redirectUri, graphVersion };
}

export async function isInstagramConfigured(): Promise<boolean> {
  if (
    process.env.INSTAGRAM_APP_ID?.trim() &&
    process.env.INSTAGRAM_APP_SECRET?.trim()
  ) {
    return true;
  }
  if (isStorageReady()) {
    try {
      const dbCred = await getApiCredential('instagram');
      return Boolean(dbCred?.clientId && dbCred?.clientSecret);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Official Instagram API with Instagram Login authorization URL.
 * Only requests instagram_business_basic (least privilege; no publishing to IG).
 */
export async function buildInstagramAuthUrl(state: string): Promise<string> {
  const { appId, redirectUri } = await getInstagramConfig();
  const params = new URLSearchParams({
    enable_fb_login: '0',
    force_authentication: '1',
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'instagram_business_basic',
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeInstagramCode(
  rawCode: string
): Promise<InstagramTokenBundle> {
  const { appId, appSecret, redirectUri } = await getInstagramConfig();
  const code = rawCode.replace(/#_$/, '').trim();

  const body = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    code,
  });

  const shortResp = await fetchWithRetry(
    'https://api.instagram.com/oauth/access_token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    }
  );

  const shortText = await shortResp.text();
  if (!shortResp.ok) {
    throw new HttpRequestError(
      `Instagram short-lived token exchange failed (${shortResp.status}): ${sanitizeErrorMessage(shortText)}`,
      { status: shortResp.status, bodyText: shortText }
    );
  }

  const shortJson = JSON.parse(shortText) as
    | { access_token?: string; user_id?: string | number; permissions?: string[] | string }
    | { data?: Array<{ access_token?: string; user_id?: string | number; permissions?: string[] | string }> };

  const tokenEntry =
    'data' in shortJson && Array.isArray(shortJson.data)
      ? shortJson.data[0]
      : (shortJson as { access_token?: string; user_id?: string | number; permissions?: string[] | string });

  if (!tokenEntry?.access_token) {
    throw new Error('Instagram token exchange response did not include an access_token.');
  }

  const rawPermissions = tokenEntry.permissions;
  const scopes = Array.isArray(rawPermissions)
    ? rawPermissions
    : typeof rawPermissions === 'string'
      ? rawPermissions.split(',').map((s) => s.trim()).filter(Boolean)
      : ['instagram_business_basic'];

  // Exchange 1-hour short-lived token for 60-day long-lived token
  const longParams = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: appSecret,
    access_token: tokenEntry.access_token,
  });

  const longResp = await fetchWithRetry(
    `https://graph.instagram.com/access_token?${longParams.toString()}`,
    { method: 'GET' }
  );

  const longText = await longResp.text();
  if (!longResp.ok) {
    throw new HttpRequestError(
      `Instagram long-lived token exchange failed (${longResp.status}): ${sanitizeErrorMessage(longText)}`,
      { status: longResp.status, bodyText: longText }
    );
  }

  const longJson = JSON.parse(longText) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
  };

  if (!longJson.access_token) {
    throw new Error('Instagram long-lived token response did not include an access_token.');
  }

  return {
    accessToken: longJson.access_token,
    userId: String(tokenEntry.user_id ?? ''),
    expiresInSeconds: longJson.expires_in ?? 60 * 60 * 24 * 60,
    scopes,
  };
}

export async function refreshInstagramLongLivedToken(
  accessToken: string
): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const params = new URLSearchParams({
    grant_type: 'ig_refresh_token',
    access_token: accessToken,
  });

  const resp = await fetchWithRetry(
    `https://graph.instagram.com/refresh_access_token?${params.toString()}`,
    { method: 'GET' }
  );

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Instagram token refresh failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const json = JSON.parse(text) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!json.access_token) {
    throw new Error('Instagram refresh response did not return access_token.');
  }

  return {
    accessToken: json.access_token,
    expiresInSeconds: json.expires_in ?? 60 * 60 * 24 * 60,
  };
}

export async function fetchInstagramProfile(
  accessToken: string
): Promise<InstagramProfile> {
  const graphVersion = process.env.INSTAGRAM_GRAPH_VERSION?.trim() || 'v21.0';
  const params = new URLSearchParams({
    fields: 'id,user_id,username,name,account_type,profile_picture_url',
    access_token: accessToken,
  });

  const resp = await fetchWithRetry(
    `https://graph.instagram.com/${graphVersion}/me?${params.toString()}`,
    { method: 'GET' }
  );

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Instagram /me request failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const raw = JSON.parse(text) as {
    id?: string;
    user_id?: string;
    username?: string;
    name?: string;
    account_type?: string;
    profile_picture_url?: string;
  };

  return {
    id: String(raw.id ?? raw.user_id ?? ''),
    userId: String(raw.user_id ?? raw.id ?? ''),
    username: raw.username ?? 'unknown',
    name: raw.name ?? null,
    accountType: raw.account_type ?? null,
    profilePictureUrl: raw.profile_picture_url ?? null,
  };
}

export async function fetchInstagramMediaPage(
  accessToken: string,
  options: { after?: string | null; limit?: number } = {}
): Promise<InstagramMediaPage> {
  const graphVersion = process.env.INSTAGRAM_GRAPH_VERSION?.trim() || 'v21.0';
  const params = new URLSearchParams({
    fields:
      'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,username',
    limit: String(options.limit ?? 25),
    access_token: accessToken,
  });
  if (options.after) {
    params.set('after', options.after);
  }

  const resp = await fetchWithRetry(
    `https://graph.instagram.com/${graphVersion}/me/media?${params.toString()}`,
    { method: 'GET' }
  );

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Instagram /me/media failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const json = JSON.parse(text) as {
    data?: InstagramMediaItem[];
    paging?: {
      cursors?: { after?: string };
      next?: string;
    };
  };

  return {
    items: Array.isArray(json.data) ? json.data : [],
    nextCursor: json.paging?.cursors?.after ?? null,
    hasNextPage: Boolean(json.paging?.next && json.paging?.cursors?.after),
  };
}

export async function fetchSingleInstagramMedia(
  accessToken: string,
  igMediaId: string
): Promise<InstagramMediaItem> {
  const graphVersion = process.env.INSTAGRAM_GRAPH_VERSION?.trim() || 'v21.0';
  const params = new URLSearchParams({
    fields:
      'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,username',
    access_token: accessToken,
  });

  const resp = await fetchWithRetry(
    `https://graph.instagram.com/${graphVersion}/${encodeURIComponent(igMediaId)}?${params.toString()}`,
    { method: 'GET' }
  );

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Instagram media lookup failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  return JSON.parse(text) as InstagramMediaItem;
}

export function isInstagramReel(item: Pick<InstagramMediaItem, 'media_type' | 'media_product_type'>): boolean {
  return (
    item.media_type === 'VIDEO' &&
    (item.media_product_type === 'REELS' || item.media_product_type === undefined)
  );
}

export function validateReelDownloadability(item: Pick<InstagramMediaItem, 'media_url'>): {
  downloadable: boolean;
  reason: string | null;
} {
  if (item.media_url && item.media_url.trim().length > 0) {
    return { downloadable: true, reason: null };
  }
  return {
    downloadable: false,
    reason:
      'Instagram Graph API omitted media_url for this Reel. Meta omits media_url when a Reel uses licensed/copyrighted audio from the Instagram audio library or has download restrictions. Use original audio on Instagram or upload this Short manually on YouTube.',
  };
}
