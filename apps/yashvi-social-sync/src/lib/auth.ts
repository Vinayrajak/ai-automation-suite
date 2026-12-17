export const SESSION_COOKIE_NAME = 'yss_session';
export const OAUTH_STATE_COOKIE_NAME = 'yss_oauth_state';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

export interface SessionPayload {
  email: string;
  iat: number;
  exp: number;
}

export interface OAuthStatePayload {
  provider: 'instagram' | 'youtube';
  nonce: string;
  iat: number;
  exp: number;
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      'SESSION_SECRET must be configured with at least 16 characters.'
    );
  }
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signHmac(message: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(message)
  );
  return toBase64Url(new Uint8Array(signature));
}

async function verifyHmac(
  message: string,
  signatureB64Url: string,
  secret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  let signatureBytes: Uint8Array;
  try {
    signatureBytes = fromBase64Url(signatureB64Url);
  } catch {
    return false;
  }
  const buffer = new ArrayBuffer(signatureBytes.byteLength);
  new Uint8Array(buffer).set(signatureBytes);
  return globalThis.crypto.subtle.verify(
    'HMAC',
    key,
    buffer,
    encoder.encode(message)
  );
}

export async function createSignedToken<T extends object>(
  payload: T
): Promise<string> {
  const secret = getSessionSecret();
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const sig = await signHmac(encodedPayload, secret);
  return `${encodedPayload}.${sig}`;
}

export async function verifySignedToken<T>(token: string): Promise<T | null> {
  if (!token || !token.includes('.')) {
    return null;
  }
  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const [encodedPayload, sig] = token.split('.', 2);
  if (!encodedPayload || !sig) {
    return null;
  }

  const valid = await verifyHmac(encodedPayload, sig, secret);
  if (!valid) {
    return null;
  }

  try {
    const json = new TextDecoder().decode(fromBase64Url(encodedPayload));
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export async function createSessionToken(email: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    email,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  return createSignedToken(payload);
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const payload = await verifySignedToken<SessionPayload>(token);
  if (!payload || typeof payload.exp !== 'number' || typeof payload.email !== 'string') {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    return null;
  }
  return payload;
}

export async function createOAuthStateToken(
  provider: 'instagram' | 'youtube'
): Promise<{ state: string; nonce: string }> {
  const randomBytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(randomBytes);
  const nonce = toBase64Url(randomBytes);
  const now = Math.floor(Date.now() / 1000);
  const payload: OAuthStatePayload = {
    provider,
    nonce,
    iat: now,
    exp: now + OAUTH_STATE_TTL_SECONDS,
  };
  const state = await createSignedToken(payload);
  return { state, nonce };
}

export async function verifyOAuthStateToken(
  state: string | null | undefined,
  expectedCookieNonce: string | null | undefined,
  expectedProvider: 'instagram' | 'youtube'
): Promise<boolean> {
  if (!state || !expectedCookieNonce) {
    return false;
  }
  const payload = await verifySignedToken<OAuthStatePayload>(state);
  if (!payload) {
    return false;
  }
  const now = Math.floor(Date.now() / 1000);
  if (
    payload.provider !== expectedProvider ||
    payload.exp <= now ||
    payload.nonce !== expectedCookieNonce
  ) {
    return false;
  }
  return true;
}

function shouldUseSecureCookies(): boolean {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    return appUrl.startsWith('https://');
  }
  if (process.env.URL) {
    return process.env.URL.startsWith('https://');
  }
  return Boolean(process.env.VERCEL || process.env.NETLIFY);
}

export function getSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: shouldUseSecureCookies(),
    path: '/',
    maxAge,
  };
}

export function getOAuthStateCookieOptions(maxAge = OAUTH_STATE_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: shouldUseSecureCookies(),
    path: '/',
    maxAge,
  };
}
