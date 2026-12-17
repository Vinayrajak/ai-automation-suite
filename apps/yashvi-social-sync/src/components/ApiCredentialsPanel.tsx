'use client';

import { Check, Copy, Database, ExternalLink, KeyRound, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

interface CredentialsState {
  databaseConfigured: boolean;
  localFallbackActive: boolean;
  canSaveCredentials: boolean;
  isVercelRuntime: boolean;
  appUrl: string;
  callbacks: {
    instagram: string;
    youtube: string;
  };
  envConfigured: {
    instagram: boolean;
    youtube: boolean;
  };
  effectiveConfigured: {
    instagram: boolean;
    youtube: boolean;
  };
  saved: Array<{
    provider: 'instagram' | 'youtube';
    clientId: string;
    hasSecret: boolean;
    redirectUri: string | null;
    updatedAt: string;
  }>;
}

interface ApiCredentialsPanelProps {
  onUpdated?: () => void;
}

export function ApiCredentialsPanel({ onUpdated }: ApiCredentialsPanelProps) {
  const [state, setState] = useState<CredentialsState | null>(null);
  const [igAppId, setIgAppId] = useState('');
  const [igAppSecret, setIgAppSecret] = useState('');
  const [ytClientId, setYtClientId] = useState('');
  const [ytClientSecret, setYtClientSecret] = useState('');
  const [databaseUrl, setDatabaseUrl] = useState('');
  const [saving, setSaving] = useState<'instagram' | 'youtube' | 'database' | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCredentials = useCallback(async () => {
    try {
      const res = await fetch('/api/credentials', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as CredentialsState;
      setState(json);
      const savedIg = json.saved.find((s) => s.provider === 'instagram');
      const savedYt = json.saved.find((s) => s.provider === 'youtube');
      if (savedIg) setIgAppId(savedIg.clientId);
      if (savedYt) setYtClientId(savedYt.clientId);
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch('/api/credentials', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as CredentialsState;
        if (cancelled) return;
        setState(json);
        const savedIg = json.saved.find((s) => s.provider === 'instagram');
        const savedYt = json.saved.find((s) => s.provider === 'youtube');
        if (savedIg) setIgAppId(savedIg.clientId);
        if (savedYt) setYtClientId(savedYt.clientId);
      } catch {
        // ignore
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCopy(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  }

  async function handleSaveDatabase(e: React.FormEvent) {
    e.preventDefault();
    setSaving('database');
    setMessage(null);
    try {
      const res = await fetch('/api/database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ databaseUrl }),
      });
      const json = (await res.json()) as {
        error?: string;
        migratedLocal?: { credentialsMigrated: number; accountsMigrated: number };
      };
      if (!res.ok) {
        setMessage({
          type: 'error',
          text: json.error ?? 'Failed to connect PostgreSQL database.',
        });
        return;
      }
      setDatabaseUrl('');
      const migratedNote =
        json.migratedLocal &&
        (json.migratedLocal.credentialsMigrated > 0 ||
          json.migratedLocal.accountsMigrated > 0)
          ? ` Synced ${json.migratedLocal.credentialsMigrated} API credential(s) & ${json.migratedLocal.accountsMigrated} connected account(s) into PostgreSQL.`
          : '';
      setMessage({
        type: 'success',
        text: `PostgreSQL connected and migrations applied.${migratedNote}`,
      });
      await loadCredentials();
      onUpdated?.();
    } finally {
      setSaving(null);
    }
  }

  async function handleSaveProvider(
    provider: 'instagram' | 'youtube',
    e: React.FormEvent
  ) {
    e.preventDefault();
    setSaving(provider);
    setMessage(null);

    const clientId = provider === 'instagram' ? igAppId : ytClientId;
    const clientSecret = provider === 'instagram' ? igAppSecret : ytClientSecret;

    try {
      const res = await fetch('/api/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, clientId, clientSecret }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage({
          type: 'error',
          text: json.error ?? `Failed to save ${provider} API credentials.`,
        });
        return;
      }

      if (provider === 'instagram') setIgAppSecret('');
      else setYtClientSecret('');

      setMessage({
        type: 'success',
        text: `${provider === 'instagram' ? 'Instagram' : 'YouTube'} API credentials encrypted and saved. Now click Connect ${provider === 'instagram' ? 'Instagram' : 'YouTube'}.`,
      });
      await loadCredentials();
      onUpdated?.();
    } finally {
      setSaving(null);
    }
  }

  async function handleDeleteProvider(provider: 'instagram' | 'youtube') {
    setSaving(provider);
    setMessage(null);
    try {
      const res = await fetch(`/api/credentials?provider=${provider}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (provider === 'instagram') setIgAppId('');
        else setYtClientId('');
        setMessage({
          type: 'success',
          text: `Removed stored ${provider} credentials.`,
        });
        await loadCredentials();
        onUpdated?.();
      }
    } finally {
      setSaving(null);
    }
  }

  if (!state) return null;

  const savedIg = state.saved.find((s) => s.provider === 'instagram');
  const savedYt = state.saved.find((s) => s.provider === 'youtube');

  return (
    <section
      id="api-credentials-panel"
      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-5"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-amber-400" />
          <div>
            <h2 className="text-base font-semibold text-white">
              API Credentials &amp; Cloud Setup
            </h2>
            <p className="text-xs text-slate-400">
              Add Meta (Instagram Login) and Google (YouTube Data API v3) app
              keys. Secrets are encrypted with AES-256-GCM at rest.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span
            className={`rounded-full border px-2.5 py-0.5 font-medium ${
              state.databaseConfigured
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : state.localFallbackActive
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            {state.databaseConfigured
              ? 'DB: PostgreSQL Connected'
              : state.localFallbackActive
                ? 'Storage: Local Encrypted Mode'
                : 'DB: Needs DATABASE_URL'}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-medium ${
              state.effectiveConfigured.instagram
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            IG API: {state.effectiveConfigured.instagram ? 'Ready' : 'Missing'}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-medium ${
              state.effectiveConfigured.youtube
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            YT API: {state.effectiveConfigured.youtube ? 'Ready' : 'Missing'}
          </span>
        </div>
      </div>

      {!state.databaseConfigured && state.localFallbackActive && (
        <form
          onSubmit={handleSaveDatabase}
          className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-100 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <div className="space-y-1">
              <p className="font-semibold">
                Local Encrypted Mode Active — Save API Keys &amp; Connect Now
              </p>
              <p className="text-sky-200/80">
                You can save your Instagram &amp; YouTube API keys and test OAuth
                right now locally. For 24/7 cloud automation on Vercel (when your
                laptop is OFF), paste a free <strong>Neon</strong> or{' '}
                <strong>Supabase</strong> PostgreSQL URL below anytime:
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={databaseUrl}
              onChange={(e) => setDatabaseUrl(e.target.value)}
              placeholder="Optional for local, required for Vercel 24/7: postgresql://user:pass@host/db?sslmode=require"
              className="flex-1 rounded-lg border border-sky-500/30 bg-slate-950/90 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={saving !== null || !databaseUrl.trim()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              <Database className="h-3.5 w-3.5" />
              <span>
                {saving === 'database' ? 'Connecting…' : 'Connect PostgreSQL'}
              </span>
            </button>
          </div>
        </form>
      )}

      {!state.databaseConfigured && !state.localFallbackActive && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">
              PostgreSQL `DATABASE_URL` is not configured on Vercel yet
            </p>
            <p>
              Add your free <strong>Neon</strong> or <strong>Supabase</strong>{' '}
              Postgres connection string as <code>DATABASE_URL</code> in Vercel
              Project Settings → Environment Variables and redeploy.
            </p>
          </div>
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            message.type === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Callback URLs reference */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
          <p className="font-medium text-slate-400">
            Meta App Redirect URI (copy into Meta Developer Console)
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="truncate text-fuchsia-300">
              {state.callbacks.instagram}
            </code>
            <button
              type="button"
              onClick={() => handleCopy('ig', state.callbacks.instagram)}
              className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              {copied === 'ig' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
          <p className="font-medium text-slate-400">
            Google Cloud Redirect URI (copy into Google OAuth Client)
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="truncate text-red-300">
              {state.callbacks.youtube}
            </code>
            <button
              type="button"
              onClick={() => handleCopy('yt', state.callbacks.youtube)}
              className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              {copied === 'yt' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Forms */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Instagram App Form */}
        <form
          onSubmit={(e) => handleSaveProvider('instagram', e)}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Instagram App (Meta)
            </h3>
            {savedIg && (
              <button
                type="button"
                onClick={() => handleDeleteProvider('instagram')}
                disabled={saving !== null}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Instagram App ID (`INSTAGRAM_APP_ID`)
            </label>
            <input
              type="text"
              required
              value={igAppId}
              onChange={(e) => setIgAppId(e.target.value)}
              placeholder="e.g. 123456789012345"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Instagram App Secret (`INSTAGRAM_APP_SECRET`)
            </label>
            <input
              type="password"
              required={!savedIg}
              value={igAppSecret}
              onChange={(e) => setIgAppSecret(e.target.value)}
              placeholder={
                savedIg ? 'Saved (leave blank to keep existing secret)' : 'Paste secret'
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={!state.canSaveCredentials || saving !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {saving === 'instagram' ? 'Saving…' : 'Save Instagram API Keys'}
              </span>
            </button>

            {state.effectiveConfigured.instagram && (
              <a
                href="/api/oauth/instagram/start"
                className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
              >
                <span>Connect Instagram</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </form>

        {/* YouTube App Form */}
        <form
          onSubmit={(e) => handleSaveProvider('youtube', e)}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              YouTube OAuth (Google Cloud)
            </h3>
            {savedYt && (
              <button
                type="button"
                onClick={() => handleDeleteProvider('youtube')}
                disabled={saving !== null}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Google Client ID (`GOOGLE_CLIENT_ID`)
            </label>
            <input
              type="text"
              required
              value={ytClientId}
              onChange={(e) => setYtClientId(e.target.value)}
              placeholder="e.g. 12345-abc.apps.googleusercontent.com"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:border-red-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Google Client Secret (`GOOGLE_CLIENT_SECRET`)
            </label>
            <input
              type="password"
              required={!savedYt}
              value={ytClientSecret}
              onChange={(e) => setYtClientSecret(e.target.value)}
              placeholder={
                savedYt ? 'Saved (leave blank to keep existing secret)' : 'Paste secret'
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:border-red-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={!state.canSaveCredentials || saving !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {saving === 'youtube' ? 'Saving…' : 'Save YouTube API Keys'}
              </span>
            </button>

            {state.effectiveConfigured.youtube && (
              <a
                href="/api/oauth/youtube/start"
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/25"
              >
                <span>Connect YouTube</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
