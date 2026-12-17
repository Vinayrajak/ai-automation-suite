import type { AutomationSettingsRow, InstagramMediaRow } from '@/db/types';

export interface FormattedShortsMetadata {
  title: string;
  description: string;
}

function cleanSingleLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function truncateAtWordBoundary(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  const sliced = text.slice(0, Math.max(0, maxLength - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxLength * 0.5 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trim()}…`;
}

export function formatShortsMetadata(
  media: Pick<InstagramMediaRow, 'caption' | 'permalink' | 'ig_timestamp' | 'username'>,
  settings: Pick<AutomationSettingsRow, 'title_template' | 'description_template'>,
  overrides?: { customTitle?: string | null; customDescription?: string | null }
): FormattedShortsMetadata {
  const rawCaption = (media.caption ?? '').trim();
  const firstLine = cleanSingleLine(
    rawCaption.split(/\r?\n/)[0] ?? ''
  );
  const fallbackHeadline = firstLine || `Instagram Reel by @${media.username ?? 'yashvi'}`;
  const dateLabel = new Date(media.ig_timestamp).toISOString().slice(0, 10);

  const applyTokens = (template: string, captionLineValue: string): string =>
    template
      .replaceAll('{caption_line}', captionLineValue)
      .replaceAll('{caption}', rawCaption)
      .replaceAll('{permalink}', media.permalink)
      .replaceAll('{username}', media.username ?? 'yashvi')
      .replaceAll('{date}', dateLabel);

  const rawTitle = overrides?.customTitle?.trim()
    ? overrides.customTitle.trim()
    : applyTokens(settings.title_template, fallbackHeadline);

  const normalizedTitle = cleanSingleLine(rawTitle) || 'New Reel #Shorts';
  const titleWithTag =
    normalizedTitle.length > 100
      ? truncateAtWordBoundary(normalizedTitle, 100)
      : normalizedTitle;

  const rawDescription = overrides?.customDescription?.trim()
    ? overrides.customDescription.trim()
    : applyTokens(settings.description_template, fallbackHeadline);

  const description =
    rawDescription.length > 5000
      ? rawDescription.slice(0, 4997) + '...'
      : rawDescription.trim();

  return {
    title: titleWithTag,
    description,
  };
}

export function computeNextRetryAt(attemptCount: number, now = new Date()): Date {
  // Exponential backoff: 5m, 15m, 60m, 180m, capped at 360m
  const minutes = Math.min(5 * 3 ** Math.max(0, attemptCount - 1), 360);
  return new Date(now.getTime() + minutes * 60_000);
}

export function computeNextScheduledSync(
  frequencyMinutes: number,
  from = new Date()
): Date {
  return new Date(from.getTime() + frequencyMinutes * 60_000);
}

export function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (process.env.URL) {
    return process.env.URL.replace(/\/+$/, '');
  }
  if (process.env.DEPLOY_PRIME_URL) {
    return process.env.DEPLOY_PRIME_URL.replace(/\/+$/, '');
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return 'http://localhost:3000';
}
