'use client';

import { Info, Save, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiCredentialsPanel } from './ApiCredentialsPanel';
import { AppShell } from './AppShell';
import type { AutomationSettingsRow, PrivacyStatus } from '@/db/types';

export function SettingsView() {
  const [settings, setSettings] = useState<AutomationSettingsRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings', { cache: 'no-store' });
      const json = (await res.json()) as {
        settings?: AutomationSettingsRow;
        error?: string;
      };
      if (res.ok && json.settings) {
        setSettings(json.settings);
      } else {
        setBanner({
          type: 'error',
          text: json.error ?? 'Failed to load settings.',
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const preview = useMemo(() => {
    if (!settings) return { title: '', description: '' };
    const sampleCaption =
      'Morning GRWM for studio shoot ✨\nTrying a new skincare routine today!\n#grwm #skincare';
    const firstLine = sampleCaption.split('\n')[0];
    const replaceTokens = (tpl: string) =>
      tpl
        .replaceAll('{caption_line}', firstLine)
        .replaceAll('{caption}', sampleCaption)
        .replaceAll('{permalink}', 'https://www.instagram.com/reel/EXAMPLE/')
        .replaceAll('{username}', 'yashvi')
        .replaceAll('{date}', '2026-12-05');

    return {
      title: replaceTokens(settings.title_template).slice(0, 100),
      description: replaceTokens(settings.description_template),
    };
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setBanner(null);

    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auto_publish_enabled: settings.auto_publish_enabled,
          automation_paused: settings.automation_paused,
          sync_frequency_minutes: settings.sync_frequency_minutes,
          default_youtube_privacy: settings.default_youtube_privacy,
          title_template: settings.title_template,
          description_template: settings.description_template,
          max_daily_uploads: settings.max_daily_uploads,
          retry_failed_uploads: settings.retry_failed_uploads,
          max_retry_attempts: settings.max_retry_attempts,
          migration_interval_hours: settings.migration_interval_hours,
          migration_batch_size: settings.migration_batch_size,
          failure_webhook_url: settings.failure_webhook_url ?? '',
          notification_email: settings.notification_email ?? '',
        }),
      });

      const json = (await res.json()) as {
        settings?: AutomationSettingsRow;
        error?: string;
      };
      if (!res.ok || !json.settings) {
        setBanner({
          type: 'error',
          text: json.error ?? 'Failed to save settings.',
        });
        return;
      }

      setSettings(json.settings);
      setBanner({
        type: 'success',
        text: 'Automation settings saved to PostgreSQL.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      automationPaused={settings?.automation_paused}
      autoPublishEnabled={settings?.auto_publish_enabled}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h1 className="text-xl font-semibold text-white">
            Automation &amp; Publishing Settings
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure API credentials, safe publishing defaults, YouTube
            metadata templates, rate limits, and failure notifications.
          </p>
        </div>

        <ApiCredentialsPanel onUpdated={() => void loadSettings()} />

        {banner && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {banner.text}
          </div>
        )}

        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/50" />
        ) : !settings ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
            Automation settings will appear here as soon as PostgreSQL (`DATABASE_URL`) is connected.
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* Auto Publish Gate */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Auto Publish New Reels
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    When OFF, the cloud sync still detects new Reels and saves
                    them to the database without uploading to YouTube. Turn ON
                    only after verifying your Instagram &amp; YouTube connections.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settings.auto_publish_enabled}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        auto_publish_enabled: e.target.checked,
                      })
                    }
                    className="h-5 w-5 rounded border-slate-600 text-emerald-500"
                  />
                  <span className="text-sm font-semibold text-white">
                    {settings.auto_publish_enabled ? 'ON' : 'OFF'}
                  </span>
                </label>
              </div>

              {settings.auto_publish_enabled && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Auto Publish is enabled. Newly uploaded Instagram Reels will
                    be automatically uploaded to YouTube as{' '}
                    <strong>{settings.default_youtube_privacy}</strong>.
                  </span>
                </div>
              )}
            </section>

            {/* Scheduling & Limits */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Cloud Schedule &amp; Quotas
              </h2>

              <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Vercel Hobby Plan Limits:</strong> Legacy Vercel Cron
                  Jobs on Hobby only support once per day. This project uses{' '}
                  <strong>Vercel Schedules</strong> in <code>vercel.json</code>,
                  which supports running every <strong>15 minutes</strong> on
                  Hobby (with a 15-minute jitter window and a 5,000 runs/month
                  cap). A free GitHub Actions workflow is also included as an
                  alternative.
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Sync Frequency
                  </label>
                  <select
                    value={settings.sync_frequency_minutes}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        sync_frequency_minutes: Number(e.target.value) as
                          | 15
                          | 30
                          | 60
                          | 1440,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value={15}>Every 15 minutes (Vercel Schedules)</option>
                    <option value={30}>Every 30 minutes</option>
                    <option value={60}>Every 60 minutes</option>
                    <option value={1440}>Once daily</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Default YouTube Privacy
                  </label>
                  <select
                    value={settings.default_youtube_privacy}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_youtube_privacy: e.target.value as PrivacyStatus,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="private">Private (Recommended Safe Default)</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="public">Public</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Maximum Daily Uploads (24h Safety Cap)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={settings.max_daily_uploads}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        max_daily_uploads: Number(e.target.value) || 5,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Max Retry Attempts
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={settings.max_retry_attempts}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        max_retry_attempts: Number(e.target.value) || 3,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Historical Migration Default Interval (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={settings.migration_interval_hours}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        migration_interval_hours: Number(e.target.value) || 24,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Migration Batch Size Per Sync Run
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={settings.migration_batch_size}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        migration_batch_size: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.retry_failed_uploads}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      retry_failed_uploads: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-600 text-rose-500"
                />
                <span>
                  Automatically retry eligible failed uploads with exponential
                  backoff
                </span>
              </label>
            </section>

            {/* Title & Description Formatting */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  YouTube Shorts Formatting
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Available placeholders: <code>{'{caption_line}'}</code>,{' '}
                  <code>{'{caption}'}</code>, <code>{'{permalink}'}</code>,{' '}
                  <code>{'{username}'}</code>, <code>{'{date}'}</code>
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Title Template (max 100 chars on YouTube)
                </label>
                <input
                  type="text"
                  value={settings.title_template}
                  onChange={(e) =>
                    setSettings({ ...settings, title_template: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Description Template
                </label>
                <textarea
                  rows={4}
                  value={settings.description_template}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      description_template: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs">
                <p className="font-semibold text-slate-400">Live Preview</p>
                <p className="mt-1.5 font-medium text-white">{preview.title}</p>
                <pre className="mt-1.5 whitespace-pre-wrap font-sans text-slate-400">
                  {preview.description}
                </pre>
              </div>
            </section>

            {/* Failure Notifications */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Failure Notifications
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Webhook URL (Discord / Slack / n8n HTTPS)
                  </label>
                  <input
                    type="url"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={settings.failure_webhook_url ?? ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        failure_webhook_url: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-400">
                    Notification Email (Reference)
                  </label>
                  <input
                    type="email"
                    placeholder="yashvi@example.com"
                    value={settings.notification_email ?? ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        notification_email: e.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600"
                  />
                </div>
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-500/20 hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving…' : 'Save Settings'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
