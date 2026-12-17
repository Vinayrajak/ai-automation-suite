'use client';

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Link2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Unplug,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function YoutubeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
      <path d="m10 15 5-3-5-3v6Z" />
    </svg>
  );
}
import { AppShell } from './AppShell';
import type {
  AutomationSettingsRow,
  InstagramMediaRow,
  PrivacyStatus,
  SafeConnectedAccount,
  SyncLogRow,
  UploadStatus,
} from '@/db/types';

interface DashboardMediaItem extends InstagramMediaRow {
  youtube_video_id: string | null;
  upload_status: UploadStatus | null;
  upload_error: string | null;
  upload_privacy: PrivacyStatus | null;
  publish_at: string | null;
  attempt_count: number | null;
}

interface DashboardSnapshot {
  databaseConfigured: boolean;
  accounts: SafeConnectedAccount[];
  settings: AutomationSettingsRow;
  metrics: {
    totalReelsDetected: number;
    totalShortsPublished: number;
    failedUploads: number;
    pendingUploads: number;
    duplicatesPrevented: number;
    unavailableMedia: number;
    pendingMigrations: number;
    completedMigrations: number;
    failedMigrations: number;
  };
  recentMedia: DashboardMediaItem[];
  recentLogs: SyncLogRow[];
  configStatus: {
    databaseConfigured: boolean;
    instagramAppConfigured: boolean;
    youtubeAppConfigured: boolean;
    encryptionConfigured: boolean;
    cronSecretConfigured: boolean;
    appUrl?: string;
  };
}

function formatRelativeOrDate(iso: string | null | undefined): string {
  if (!iso) return 'Not yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not yet';
  return d.toLocaleString();
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    connected: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    published: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    uploaded: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    scheduled: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    queued: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    detected: 'border-slate-600 bg-slate-800 text-slate-300',
    uploading: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
    retrying: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    partial: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    paused: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    skipped: 'border-slate-600 bg-slate-800 text-slate-300',
    media_unavailable: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    failed: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    expired: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    error: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        styles[status] ?? 'border-slate-700 bg-slate-800 text-slate-300'
      }`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function DashboardView() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      const json = (await res.json()) as DashboardSnapshot & { error?: string };
      if (!res.ok) {
        setError(json.error ?? 'Failed to load dashboard data.');
        return;
      }
      setData(json);
      setLastUpdatedAt(new Date().toISOString());
      setError(null);
    } catch {
      setError('Failed to connect to dashboard API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch('/api/dashboard', { cache: 'no-store' });
        const json = (await res.json()) as DashboardSnapshot & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error ?? 'Failed to load dashboard data.');
          return;
        }
        setData(json);
        setLastUpdatedAt(new Date().toISOString());
        setError(null);
      } catch {
        if (!cancelled) {
          setError('Failed to connect to dashboard API.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      void loadSnapshot();
    }, 15_000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadSnapshot]);

  const queryBanner = useMemo<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(() => {
    const errParam = searchParams.get('error');
    const connParam = searchParams.get('connected');
    if (errParam) {
      return { type: 'error', text: errParam };
    }
    if (connParam) {
      return {
        type: 'success',
        text: `Successfully connected ${connParam.replace(':', ' account ')}.`,
      };
    }
    return null;
  }, [searchParams]);

  const activeBanner = banner ?? queryBanner;

  async function handleTestConnections() {
    setBusyAction('test');
    setBanner(null);
    try {
      const res = await fetch('/api/connections/test', { method: 'POST' });
      const json = (await res.json()) as {
        error?: string;
        results?: {
          instagram: { ok: boolean; detail: string };
          youtube: { ok: boolean; detail: string };
        };
      };
      if (!res.ok || !json.results) {
        setBanner({ type: 'error', text: json.error ?? 'Connection test failed.' });
        return;
      }
      const { instagram, youtube } = json.results;
      setBanner({
        type: instagram.ok && youtube.ok ? 'success' : 'info',
        text: `Instagram: ${instagram.detail} • YouTube: ${youtube.detail}`,
      });
      await loadSnapshot();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunSyncNow() {
    setBusyAction('sync');
    setBanner(null);
    try {
      const res = await fetch('/api/sync/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bypassPause: true }),
      });
      const json = (await res.json()) as {
        error?: string;
        summary?: {
          status: string;
          reelsDetected: number;
          shortsPublished: number;
          duplicatesPrevented: number;
          failuresCount: number;
          notes: string[];
          errorMessage?: string;
        };
      };
      if (!res.ok || !json.summary) {
        setBanner({ type: 'error', text: json.error ?? 'Sync failed.' });
        return;
      }
      const s = json.summary;
      setBanner({
        type: s.status === 'failed' ? 'error' : 'success',
        text: `Sync ${s.status}: ${s.reelsDetected} new Reels detected, ${s.shortsPublished} Shorts published, ${s.duplicatesPrevented} duplicates prevented, ${s.failuresCount} failures.${s.notes.length ? ' ' + s.notes.join(' ') : ''}${s.errorMessage ? ' Error: ' + s.errorMessage : ''}`,
      });
      await loadSnapshot();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTogglePause(paused: boolean) {
    setBusyAction('pause');
    setBanner(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ automation_paused: paused }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBanner({ type: 'error', text: json.error ?? 'Failed to update status.' });
        return;
      }
      setBanner({
        type: 'info',
        text: paused
          ? 'Automation paused. Scheduled cloud runs will skip uploads until resumed.'
          : 'Automation resumed. Scheduled cloud runs are active.',
      });
      await loadSnapshot();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDisconnect(provider: 'instagram' | 'youtube') {
    setBusyAction(`disconnect-${provider}`);
    setBanner(null);
    try {
      const res = await fetch('/api/connections/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const json = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) {
        setBanner({ type: 'error', text: json.error ?? 'Failed to disconnect.' });
        return;
      }
      setBanner({
        type: 'info',
        text: json.note ?? `Disconnected ${provider}.`,
      });
      await loadSnapshot();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRetryUpload(igMediaId: string) {
    setBusyAction(`retry-${igMediaId}`);
    try {
      const res = await fetch('/api/uploads/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ igMediaId }),
      });
      if (res.ok) {
        setBanner({
          type: 'info',
          text: 'Upload queued for retry. Click Run Sync Now or wait for the next scheduled run.',
        });
        await loadSnapshot();
      }
    } finally {
      setBusyAction(null);
    }
  }

  const igAccount = data?.accounts.find((a) => a.provider === 'instagram');
  const ytAccount = data?.accounts.find((a) => a.provider === 'youtube');

  return (
    <AppShell
      automationPaused={data?.settings.automation_paused}
      autoPublishEnabled={data?.settings.auto_publish_enabled}
    >
      <div className="space-y-6">
        {/* Action Bar */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Automation Control Center
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Runs in the cloud via Vercel Schedules &amp; PostgreSQL — works even
              when your laptop is turned off.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => setAutoRefresh((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium transition ${
                  autoRefresh
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    autoRefresh ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span>Live Updates (15s): {autoRefresh ? 'ON' : 'OFF'}</span>
              </button>
              {lastUpdatedAt && (
                <span>Updated {formatRelativeOrDate(lastUpdatedAt)}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/api/oauth/instagram/start"
              onClick={(e) => {
                if (data && !data.configStatus.instagramAppConfigured) {
                  e.preventDefault();
                  setBanner({
                    type: 'info',
                    text: 'Instagram API keys are not added yet. Add them in Settings first, then click Connect Instagram.',
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110"
            >
              <InstagramIcon className="h-4 w-4" />
              <span>{igAccount ? 'Reconnect Instagram' : 'Connect Instagram'}</span>
            </a>

            <a
              href="/api/oauth/youtube/start"
              onClick={(e) => {
                if (data && !data.configStatus.youtubeAppConfigured) {
                  e.preventDefault();
                  setBanner({
                    type: 'info',
                    text: 'YouTube API keys are not added yet. Add them in Settings first, then click Connect YouTube.',
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-500"
            >
              <YoutubeIcon className="h-4 w-4" />
              <span>{ytAccount ? 'Reconnect YouTube' : 'Connect YouTube'}</span>
            </a>

            <button
              type="button"
              onClick={handleTestConnections}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
            >
              <Link2 className="h-4 w-4" />
              <span>
                {busyAction === 'test' ? 'Testing…' : 'Test Connections'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleRunSyncNow}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${busyAction === 'sync' ? 'animate-spin' : ''}`}
              />
              <span>{busyAction === 'sync' ? 'Syncing…' : 'Run Sync Now'}</span>
            </button>

            {data?.settings.automation_paused ? (
              <button
                type="button"
                onClick={() => handleTogglePause(false)}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>Resume Automation</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTogglePause(true)}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
              >
                <Pause className="h-4 w-4" />
                <span>Pause Automation</span>
              </button>
            )}
          </div>
        </section>

        {/* Banners */}
        {activeBanner && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              activeBanner.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : activeBanner.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
            }`}
          >
            {activeBanner.text}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {data && !data.settings.auto_publish_enabled && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
              <div>
                <span className="font-semibold">
                  Auto Publish is OFF (Safe Default):
                </span>{' '}
                New Instagram Reels are detected and stored, but will not be
                automatically uploaded to YouTube until you explicitly enable Auto
                Publish in Settings.
              </div>
            </div>
            <Link
              href="/settings"
              className="shrink-0 rounded-lg border border-sky-400/40 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/30"
            >
              Configure Settings
            </Link>
          </div>
        )}

        {loading && !data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50"
              />
            ))}
          </div>
        ) : data ? (
          <>
            {/* Connection Cards */}
            <section className="grid gap-4 md:grid-cols-2">
              {/* Instagram Connection */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-rose-500 text-white">
                      <InstagramIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Instagram Creator Account
                      </h2>
                      <p className="text-xs text-slate-400">
                        Instagram API with Instagram Login (`instagram_business_basic`)
                      </p>
                    </div>
                  </div>
                  <StatusBadge
                    status={igAccount ? igAccount.status : 'disconnected'}
                  />
                </div>

                {igAccount ? (
                  <div className="mt-4 space-y-2 text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Account</span>
                      <span className="font-medium text-white">
                        @{igAccount.username ?? igAccount.externalAccountId}{' '}
                        {igAccount.accountType ? `(${igAccount.accountType})` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Token Expires</span>
                      <span>{formatRelativeOrDate(igAccount.tokenExpiresAt)}</span>
                    </div>
                    {igAccount.lastError && (
                      <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300">
                        {igAccount.lastError}
                      </p>
                    )}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => handleDisconnect('instagram')}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        <Unplug className="h-3.5 w-3.5" />
                        <span>Disconnect Instagram</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-slate-400">
                    {data.configStatus.instagramAppConfigured ? (
                      'Not connected yet. Click "Connect Instagram" above to authorize Yashvi’s Creator account.'
                    ) : (
                      <>
                        API key missing.{' '}
                        <Link
                          href="/settings"
                          className="font-medium text-fuchsia-400 hover:underline"
                        >
                          Add Instagram API keys in Settings →
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* YouTube Connection */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white">
                      <YoutubeIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        YouTube Channel
                      </h2>
                      <p className="text-xs text-slate-400">
                        Google OAuth 2.0 + YouTube Data API v3
                      </p>
                    </div>
                  </div>
                  <StatusBadge
                    status={ytAccount ? ytAccount.status : 'disconnected'}
                  />
                </div>

                {ytAccount ? (
                  <div className="mt-4 space-y-2 text-xs text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Channel</span>
                      <span className="font-medium text-white">
                        {ytAccount.displayName}{' '}
                        {ytAccount.username ? `(${ytAccount.username})` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Channel ID</span>
                      <span className="font-mono text-slate-300">
                        {ytAccount.externalAccountId}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Access Token Expiry</span>
                      <span>{formatRelativeOrDate(ytAccount.tokenExpiresAt)}</span>
                    </div>
                    {ytAccount.lastError && (
                      <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300">
                        {ytAccount.lastError}
                      </p>
                    )}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => handleDisconnect('youtube')}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                      >
                        <Unplug className="h-3.5 w-3.5" />
                        <span>Disconnect &amp; Revoke Token</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-slate-400">
                    {data.configStatus.youtubeAppConfigured ? (
                      'Not connected yet. Click "Connect YouTube" above to authorize channel uploads.'
                    ) : (
                      <>
                        API key missing.{' '}
                        <Link
                          href="/settings"
                          className="font-medium text-red-400 hover:underline"
                        >
                          Add YouTube API keys in Settings →
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>
            </section>

            {/* KPI Grid */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Last Successful Sync</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-2 text-sm font-semibold text-white">
                  {formatRelativeOrDate(data.settings.last_successful_sync_at)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Next Scheduled Sync</span>
                  <Clock className="h-4 w-4 text-sky-400" />
                </div>
                <p className="mt-2 text-sm font-semibold text-white">
                  {data.settings.automation_paused
                    ? 'Paused'
                    : formatRelativeOrDate(data.settings.next_scheduled_sync_at)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Cadence: every {data.settings.sync_frequency_minutes} min
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Total Reels Detected</span>
                  <Activity className="h-4 w-4 text-fuchsia-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {data.metrics.totalReelsDetected}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Total Shorts Published</span>
                  <UploadCloud className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-emerald-300">
                  {data.metrics.totalShortsPublished}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Failed Uploads</span>
                  <XCircle className="h-4 w-4 text-rose-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-rose-300">
                  {data.metrics.failedUploads}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Pending Uploads</span>
                  <Clock className="h-4 w-4 text-amber-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-amber-300">
                  {data.metrics.pendingUploads + data.metrics.pendingMigrations}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Duplicate Videos Prevented</span>
                  <ShieldCheck className="h-4 w-4 text-sky-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-sky-300">
                  {data.metrics.duplicatesPrevented}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Unavailable Media URL</span>
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-200">
                  {data.metrics.unavailableMedia}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Copyrighted IG audio omitted by Meta API
                </p>
              </div>
            </section>

            {/* Recent Reels & YouTube Uploads */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Recent Instagram Reels &amp; YouTube Shorts
                  </h2>
                  <p className="text-xs text-slate-400">
                    Database-enforced uniqueness prevents duplicate uploads.
                  </p>
                </div>
                <Link
                  href="/migration"
                  className="text-xs font-medium text-rose-400 hover:text-rose-300"
                >
                  Open Historical Migration →
                </Link>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Reel</th>
                      <th className="px-5 py-3">IG Status</th>
                      <th className="px-5 py-3">YouTube Status</th>
                      <th className="px-5 py-3">YouTube Short</th>
                      <th className="px-5 py-3">Notes / Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.recentMedia.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-5 py-8 text-center text-sm text-slate-400"
                        >
                          No Reels detected yet. Connect Instagram and click{' '}
                          <span className="font-medium text-white">
                            Run Sync Now
                          </span>
                          .
                        </td>
                      </tr>
                    ) : (
                      data.recentMedia.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-800/30">
                          <td className="max-w-xs px-5 py-3">
                            <p className="truncate font-medium text-white">
                              {item.caption?.split('\n')[0] ||
                                `Reel ${item.ig_media_id}`}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                              <span>
                                {new Date(item.ig_timestamp).toLocaleDateString()}
                              </span>
                              <a
                                href={item.permalink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-fuchsia-400 hover:underline"
                              >
                                IG <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="px-5 py-3">
                            {item.upload_status ? (
                              <div className="space-y-1">
                                <StatusBadge status={item.upload_status} />
                                {item.upload_privacy && (
                                  <span className="ml-1.5 text-xs text-slate-400">
                                    ({item.upload_privacy})
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500">
                                Not queued
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            {item.youtube_video_id ? (
                              <a
                                href={`https://www.youtube.com/shorts/${item.youtube_video_id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-xs text-emerald-400 hover:underline"
                              >
                                {item.youtube_video_id}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-xs text-slate-500">—</span>
                            )}
                          </td>
                          <td className="max-w-sm px-5 py-3 text-xs text-slate-300">
                            {item.upload_error || item.failure_reason ? (
                              <div className="space-y-1.5">
                                <p className="text-rose-300">
                                  {item.upload_error || item.failure_reason}
                                </p>
                                {item.upload_status === 'failed' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRetryUpload(item.ig_media_id)
                                    }
                                    disabled={busyAction !== null}
                                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                                  >
                                    Queue Retry
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">OK</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Sync Execution Logs */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="border-b border-slate-800 px-5 py-4">
                <h2 className="text-base font-semibold text-white">
                  Recent Cloud Sync Execution Logs
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Started</th>
                      <th className="px-5 py-3">Trigger</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Detected</th>
                      <th className="px-5 py-3">Published</th>
                      <th className="px-5 py-3">Dupes</th>
                      <th className="px-5 py-3">Errors</th>
                      <th className="px-5 py-3">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.recentLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-5 py-6 text-center text-xs text-slate-400"
                        >
                          No sync runs recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.recentLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-800/30">
                          <td className="px-5 py-3 text-xs text-slate-300">
                            {new Date(log.started_at).toLocaleString()}
                          </td>
                          <td className="px-5 py-3 text-xs font-medium uppercase text-slate-400">
                            {log.run_type}
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge status={log.status} />
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-300">
                            {log.reels_detected}
                          </td>
                          <td className="px-5 py-3 text-xs text-emerald-300">
                            {log.shorts_published}
                          </td>
                          <td className="px-5 py-3 text-xs text-sky-300">
                            {log.duplicates_prevented}
                          </td>
                          <td className="px-5 py-3 text-xs text-rose-300">
                            {log.failures_count}
                            {log.error_message && (
                              <p className="mt-0.5 max-w-xs truncate text-[11px] text-rose-400">
                                {log.error_message}
                              </p>
                            )}
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-400">
                            {log.duration_ms !== null
                              ? `${(log.duration_ms / 1000).toFixed(1)}s`
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
