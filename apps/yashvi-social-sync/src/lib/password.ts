import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { safeCompare } from './crypto';
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from './auth';

export function verifyAdminCredentials(email: string, password: string): boolean {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim();
  const configuredPassword = process.env.ADMIN_PASSWORD?.trim();

  if (!configuredEmail || !configuredPassword) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD must be configured in environment variables.'
    );
  }

  if (!safeCompare(email.trim().toLowerCase(), configuredEmail.toLowerCase())) {
    return false;
  }

  if (configuredPassword.startsWith('scrypt:')) {
    const parts = configuredPassword.split(':');
    if (parts.length !== 3) {
      return false;
    }
    const [, saltHex, hashHex] = parts;
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expected);
  }

  return safeCompare(password, configuredPassword);
}

export async function getAuthenticatedSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function verifyCronAuthorization(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return false;
  }
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return safeCompare(token, cronSecret);
}
