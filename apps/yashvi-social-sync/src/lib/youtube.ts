import { isStorageReady } from '@/db';
import { getApiCredential } from '@/db/repository';
import { fetchWithRetry, HttpRequestError, sanitizeErrorMessage } from './http';
import { getAppBaseUrl } from './formatting';
import type { PrivacyStatus } from '@/db/types';

export const YOUTUBE_REQUIRED_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
];

const UPLOAD_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB (multiple of 256 KB required by YouTube resumable API)
const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB safety cap for serverless memory

export interface GoogleTokenBundle {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
  scopes: string[];
}

export interface YouTubeChannelIdentity {
  channelId: string;
  title: string;
  customUrl: string | null;
  thumbnailUrl: string | null;
  subscriberCount: string | null;
  videoCount: string | null;
}

export interface YouTubeUploadInput {
  accessToken: string;
  videoBuffer: Buffer;
  contentType: string;
  title: string;
  description: string;
  privacyStatus: PrivacyStatus;
  publishAt?: string | null;
}

export interface YouTubeUploadResult {
  youtubeVideoId: string;
  status: 'published' | 'scheduled';
  effectivePrivacy: PrivacyStatus;
  effectivePublishAt: string | null;
}

async function getGoogleConfig() {
  let clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  let clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  let redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${getAppBaseUrl()}/api/oauth/youtube/callback`;

  if (isStorageReady()) {
    try {
      const dbCred = await getApiCredential('youtube');
      if (dbCred) {
        clientId = dbCred.clientId;
        clientSecret = dbCred.clientSecret;
        if (dbCred.redirectUri) redirectUri = dbCred.redirectUri;
      }
    } catch {
      // Fall back to environment variables
    }
  }

  if (!clientId || !clientSecret) {
    throw new Error(
      'Google Client ID & Secret are not configured yet. Add them in Settings -> API Credentials or environment variables.'
    );
  }

  return { clientId, clientSecret, redirectUri };
}

export async function isYouTubeConfigured(): Promise<boolean> {
  if (
    process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim()
  ) {
    return true;
  }
  if (isStorageReady()) {
    try {
      const dbCred = await getApiCredential('youtube');
      return Boolean(dbCred?.clientId && dbCred?.clientSecret);
    } catch {
      return false;
    }
  }
  return false;
}

export async function buildGoogleAuthUrl(state: string): Promise<string> {
  const { clientId, redirectUri } = await getGoogleConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: YOUTUBE_REQUIRED_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(
  code: string
): Promise<GoogleTokenBundle> {
  const { clientId, clientSecret, redirectUri } = await getGoogleConfig();

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const resp = await fetchWithRetry('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Google OAuth token exchange failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const json = JSON.parse(text) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!json.access_token) {
    throw new Error('Google OAuth response did not include an access_token.');
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    expiresInSeconds: json.expires_in ?? 3600,
    scopes: json.scope ? json.scope.split(/\s+/).filter(Boolean) : YOUTUBE_REQUIRED_SCOPES,
  };
}

export async function refreshGoogleAccessToken(
  refreshToken: string
): Promise<{ accessToken: string; expiresInSeconds: number }> {
  const { clientId, clientSecret } = await getGoogleConfig();

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetchWithRetry('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `Google token refresh failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const json = JSON.parse(text) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!json.access_token) {
    throw new Error('Google refresh response did not include an access_token.');
  }

  return {
    accessToken: json.access_token,
    expiresInSeconds: json.expires_in ?? 3600,
  };
}

export async function revokeGoogleToken(token: string): Promise<void> {
  const resp = await fetchWithRetry('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
  });
  // Google returns 200 on success, 400 if token was already expired/revoked
  if (!resp.ok && resp.status !== 400) {
    const text = await resp.text().catch(() => '');
    throw new Error(
      `Google token revocation failed (${resp.status}): ${sanitizeErrorMessage(text)}`
    );
  }
}

export async function fetchYouTubeChannelIdentity(
  accessToken: string
): Promise<YouTubeChannelIdentity> {
  const params = new URLSearchParams({
    part: 'snippet,statistics,status',
    mine: 'true',
  });

  const resp = await fetchWithRetry(
    `https://www.googleapis.com/youtube/v3/channels?${params.toString()}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  const text = await resp.text();
  if (!resp.ok) {
    throw new HttpRequestError(
      `YouTube channel verification failed (${resp.status}): ${sanitizeErrorMessage(text)}`,
      { status: resp.status, bodyText: text }
    );
  }

  const json = JSON.parse(text) as {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: {
          default?: { url?: string };
          medium?: { url?: string };
        };
      };
      statistics?: {
        subscriberCount?: string;
        videoCount?: string;
      };
    }>;
  };

  const channel = json.items?.[0];
  if (!channel) {
    throw new Error(
      'No YouTube channel found on the authenticated Google account. Create a YouTube channel first and reconnect.'
    );
  }

  return {
    channelId: channel.id,
    title: channel.snippet?.title ?? 'YouTube Channel',
    customUrl: channel.snippet?.customUrl ?? null,
    thumbnailUrl:
      channel.snippet?.thumbnails?.medium?.url ??
      channel.snippet?.thumbnails?.default?.url ??
      null,
    subscriberCount: channel.statistics?.subscriberCount ?? null,
    videoCount: channel.statistics?.videoCount ?? null,
  };
}

export async function downloadAndValidateReelVideo(mediaUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
  byteLength: number;
}> {
  const resp = await fetchWithRetry(
    mediaUrl,
    {
      method: 'GET',
      headers: { Accept: 'video/mp4,video/*;q=0.9,*/*;q=0.8' },
    },
    { maxAttempts: 3, timeoutMs: 60_000 }
  );

  if (!resp.ok) {
    throw new HttpRequestError(
      `Failed to download Reel video from Instagram CDN (${resp.status}).`,
      { status: resp.status }
    );
  }

  const contentType = resp.headers.get('content-type') || 'video/mp4';
  if (
    !contentType.startsWith('video/') &&
    !contentType.includes('application/octet-stream')
  ) {
    throw new Error(
      `Unexpected content-type "${contentType}" returned by Instagram media_url.`
    );
  }

  const contentLengthHeader = resp.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_VIDEO_BYTES) {
      await resp.body?.cancel().catch(() => undefined);
      throw new Error(
        `Reel video size (${Math.round(declaredLength / 1024 / 1024)} MB) exceeds serverless upload safety cap (250 MB).`
      );
    }
  }

  const arrayBuffer = await resp.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.byteLength === 0) {
    throw new Error('Downloaded Reel video is empty (0 bytes).');
  }
  if (buffer.byteLength > MAX_VIDEO_BYTES) {
    throw new Error(
      `Downloaded Reel video (${Math.round(buffer.byteLength / 1024 / 1024)} MB) exceeds serverless upload safety cap (250 MB).`
    );
  }

  return {
    buffer,
    contentType: contentType.startsWith('video/') ? contentType.split(';')[0] : 'video/mp4',
    byteLength: buffer.byteLength,
  };
}

export function resolveYouTubePublishPolicy(
  requestedPrivacy: PrivacyStatus,
  publishAt?: string | null
): {
  effectivePrivacy: PrivacyStatus;
  effectivePublishAt: string | null;
} {
  if (publishAt) {
    const targetMs = Date.parse(publishAt);
    if (Number.isFinite(targetMs) && targetMs > Date.now() + 60_000) {
      // YouTube Data API v3 requires privacyStatus = "private" whenever publishAt is set
      return {
        effectivePrivacy: 'private',
        effectivePublishAt: new Date(targetMs).toISOString(),
      };
    }
  }

  return {
    effectivePrivacy: requestedPrivacy,
    effectivePublishAt: null,
  };
}

function parseYouTubeErrorCode(bodyText: string): string | undefined {
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { errors?: Array<{ reason?: string }>; status?: string };
    };
    return parsed.error?.errors?.[0]?.reason ?? parsed.error?.status;
  } catch {
    return undefined;
  }
}

/**
 * Uploads a Reel video to YouTube using the YouTube Data API v3 Resumable Upload protocol.
 * Preserves the original video bytes and vertical aspect ratio.
 */
export async function uploadVideoToYouTubeResumable(
  input: YouTubeUploadInput
): Promise<YouTubeUploadResult> {
  const { effectivePrivacy, effectivePublishAt } = resolveYouTubePublishPolicy(
    input.privacyStatus,
    input.publishAt
  );

  const metadataBody = {
    snippet: {
      title: input.title,
      description: input.description,
      categoryId: '22',
      tags: ['Shorts'],
    },
    status: {
      privacyStatus: effectivePrivacy,
      ...(effectivePublishAt ? { publishAt: effectivePublishAt } : {}),
      selfDeclaredMadeForKids: false,
    },
  };

  // Step 1: Initialize resumable upload session
  const initResp = await fetchWithRetry(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': input.contentType,
        'X-Upload-Content-Length': String(input.videoBuffer.byteLength),
      },
      body: JSON.stringify(metadataBody),
    },
    { maxAttempts: 3, timeoutMs: 30_000 }
  );

  if (!initResp.ok) {
    const errText = await initResp.text();
    throw new HttpRequestError(
      `YouTube upload initialization failed (${initResp.status}): ${sanitizeErrorMessage(errText)}`,
      {
        status: initResp.status,
        code: parseYouTubeErrorCode(errText),
        bodyText: errText,
      }
    );
  }

  const uploadLocation = initResp.headers.get('location');
  if (!uploadLocation) {
    throw new Error('YouTube upload session did not return a Location header.');
  }

  // Step 2: Stream video bytes in 4 MB chunks using Content-Range
  const totalBytes = input.videoBuffer.byteLength;
  let offset = 0;

  while (offset < totalBytes) {
    const endExclusive = Math.min(offset + UPLOAD_CHUNK_SIZE, totalBytes);
    const chunk = input.videoBuffer.subarray(offset, endExclusive);
    const contentRange = `bytes ${offset}-${endExclusive - 1}/${totalBytes}`;

    const chunkResp = await fetchWithRetry(
      uploadLocation,
      {
        method: 'PUT',
        headers: {
          'Content-Length': String(chunk.byteLength),
          'Content-Type': input.contentType,
          'Content-Range': contentRange,
        },
        body: new Uint8Array(chunk),
      },
      {
        maxAttempts: 3,
        timeoutMs: 90_000,
        retryOnStatuses: [429, 500, 502, 503, 504],
      }
    );

    if (chunkResp.status === 308) {
      const rangeHeader = chunkResp.headers.get('range');
      if (rangeHeader) {
        const match = /bytes=0-(\d+)/.exec(rangeHeader);
        if (match) {
          offset = Number(match[1]) + 1;
          continue;
        }
      }
      offset = endExclusive;
      continue;
    }

    const respText = await chunkResp.text();
    if (!chunkResp.ok) {
      throw new HttpRequestError(
        `YouTube video chunk upload failed (${chunkResp.status}): ${sanitizeErrorMessage(respText)}`,
        {
          status: chunkResp.status,
          code: parseYouTubeErrorCode(respText),
          bodyText: respText,
        }
      );
    }

    const uploadedJson = JSON.parse(respText) as { id?: string };
    if (!uploadedJson.id) {
      throw new Error('YouTube upload completed but did not return a video ID.');
    }

    return {
      youtubeVideoId: uploadedJson.id,
      status: effectivePublishAt ? 'scheduled' : 'published',
      effectivePrivacy,
      effectivePublishAt,
    };
  }

  throw new Error('YouTube upload loop exited without a final video response.');
}
