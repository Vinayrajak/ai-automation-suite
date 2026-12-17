import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { decryptSecret, encryptSecret, safeCompare } from '@/lib/crypto';
import {
  createOAuthStateToken,
  createSessionToken,
  verifyOAuthStateToken,
  verifySessionToken,
} from '@/lib/auth';
import { verifyAdminCredentials, verifyCronAuthorization } from '@/lib/password';
import { computeNextRetryAt, formatShortsMetadata } from '@/lib/formatting';
import { sanitizeErrorMessage } from '@/lib/http';

describe('crypto and authentication', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.SESSION_SECRET = 'super-secret-session-signing-key-32';
    process.env.CRON_SECRET = 'cron-secret-value-123456';
    process.env.ADMIN_EMAIL = 'yashvi@example.com';
    process.env.ADMIN_PASSWORD = 'correct-horse-battery-staple';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('encrypts and decrypts secrets round-trip with AES-256-GCM', () => {
    const encrypted = encryptSecret('IGQVJ_test_token_123');
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('IGQVJ_test_token_123');
    expect(decryptSecret(encrypted)).toBe('IGQVJ_test_token_123');
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSecret('secret-token');
    const parts = encrypted.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('performs constant-time safeCompare', () => {
    expect(safeCompare('abc', 'abc')).toBe(true);
    expect(safeCompare('abc', 'abd')).toBe(false);
    expect(safeCompare('abc', 'abcd')).toBe(false);
  });

  it('creates and verifies signed session tokens', async () => {
    const token = await createSessionToken('yashvi@example.com');
    const payload = await verifySessionToken(token);
    expect(payload?.email).toBe('yashvi@example.com');
    expect(await verifySessionToken(`${token}tamper`)).toBeNull();
  });

  it('creates and validates OAuth state bound to cookie nonce and provider', async () => {
    const { state, nonce } = await createOAuthStateToken('instagram');
    expect(await verifyOAuthStateToken(state, nonce, 'instagram')).toBe(true);
    expect(await verifyOAuthStateToken(state, nonce, 'youtube')).toBe(false);
    expect(await verifyOAuthStateToken(state, 'wrong-nonce', 'instagram')).toBe(
      false
    );
  });

  it('verifies plaintext and scrypt-hashed admin credentials', () => {
    expect(
      verifyAdminCredentials('YASHVI@example.com', 'correct-horse-battery-staple')
    ).toBe(true);
    expect(verifyAdminCredentials('yashvi@example.com', 'wrong')).toBe(false);

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync('hashed-pass-99', salt, 64).toString('hex');
    process.env.ADMIN_PASSWORD = `scrypt:${salt}:${hash}`;
    expect(verifyAdminCredentials('yashvi@example.com', 'hashed-pass-99')).toBe(
      true
    );
    expect(verifyAdminCredentials('yashvi@example.com', 'wrong')).toBe(false);
  });

  it('verifies cron bearer authorization', () => {
    const validReq = new Request('https://example.com/api/cron/sync', {
      headers: { Authorization: 'Bearer cron-secret-value-123456' },
    });
    const invalidReq = new Request('https://example.com/api/cron/sync', {
      headers: { Authorization: 'Bearer wrong' },
    });
    expect(verifyCronAuthorization(validReq)).toBe(true);
    expect(verifyCronAuthorization(invalidReq)).toBe(false);
  });
});

describe('formatting and error sanitization', () => {
  it('formats Shorts title within 100 chars and expands placeholders', () => {
    const longLine = 'A'.repeat(130);
    const result = formatShortsMetadata(
      {
        caption: `${longLine}\nSecond line details`,
        permalink: 'https://www.instagram.com/reel/C123/',
        ig_timestamp: '2026-12-05T10:00:00Z',
        username: 'yashvi',
      },
      {
        title_template: '{caption_line} #Shorts',
        description_template: '{caption}\n\nSource: {permalink} ({date})',
      }
    );

    expect(result.title.length).toBeLessThanOrEqual(100);
    expect(result.description).toContain('https://www.instagram.com/reel/C123/');
    expect(result.description).toContain('2026-12-05');
  });

  it('computes exponential retry backoff', () => {
    const base = new Date('2026-12-05T12:00:00Z');
    expect(computeNextRetryAt(1, base).getTime() - base.getTime()).toBe(
      5 * 60_000
    );
    expect(computeNextRetryAt(2, base).getTime() - base.getTime()).toBe(
      15 * 60_000
    );
    expect(computeNextRetryAt(3, base).getTime() - base.getTime()).toBe(
      45 * 60_000
    );
  });

  it('redacts sensitive tokens from error strings', () => {
    const sanitized = sanitizeErrorMessage(
      'GET https://graph.instagram.com/me?access_token=SECRET123 failed with Bearer XYZ999'
    );
    expect(sanitized).not.toContain('SECRET123');
    expect(sanitized).not.toContain('XYZ999');
    expect(sanitized).toContain('access_token=[REDACTED]');
    expect(sanitized).toContain('Bearer [REDACTED]');
  });
});
