'use client';

import {
  AlertTriangle,
  CalendarClock,
  CheckSquare,
  DownloadCloud,
  ExternalLink,
  ListChecks,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from './AppShell';
import type {
  InstagramMediaRow,
  MigrationStatus,
  PrivacyStatus,
  ScheduledMigrationRow,
  UploadStatus,
} from '@/db/types';

interface MigrationReel extends InstagramMediaRow {
  youtube_video_id: string | null;
  upload_status: UploadStatus | null;
  migration_status: MigrationStatus | null;
  migration_scheduled_for: string | null;
}

interface MigrationQueueRow extends ScheduledMigrationRow {
  caption: string | null;
  permalink: string;
  thumbnail_url: string | null;
  ig_timestamp: string;
}

function defaultStartLocal(): string {
  const d = new Date(Date.now() + 15 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function isReelEligible(reel: MigrationReel): boolean {
  if (!reel.media_url || reel.status === 'media_unavailable') return false;
  if (
    reel.upload_status === 'published' ||
    reel.upload_status === 'scheduled' ||
    reel.upload_status === 'uploading'
  ) {
    return false;
  }
  if (
    reel.migration_status === 'pending' ||
    reel.migration_status === 'processing' ||
    reel.migration_status === 'completed'
  ) {
    return false;
  }
  return true;
}

export function MigrationView() {
  const [reels, setReels] = useState<MigrationReel[]>([]);
  const [queue, setQueue] = useState<MigrationQueueRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasNextPage, setHasNextPage] = useState(false);

  const [startAt, setStartAt] = useState(defaultStartLocal);
  const [intervalHours, setIntervalHours] = useState(24);
  const [privacy, setPrivacy] = useState<PrivacyStatus>('private');
  const [useNativeSchedule, setUseNativeSchedule] = useState(true);

  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [queuing, setQueuing] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const loadLocalState = useCallback(async () => {
    try {
      const [reelsRes, migRes] = await Promise.all([
        fetch('/api/instagram/reels?source=db', { cache: 'no-store' }),
        fetch('/api/migration', { cache: 'no-store' }),
      ]);
      if (reelsRes.ok) {
        const reelsJson = (await reelsRes.json()) as { reels: MigrationReel[] };
        setReels(reelsJson.reels);
      }
      if (migRes.ok) {
        const migJson = (await migRes.json()) as { queue: MigrationQueueRow[] };
        setQueue(migJson.queue);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocalState();
  }, [loadLocalState]);

  async function importFromInstagram(cursor?: string | null) {
    setImporting(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams({ source: 'live', limit: '25' });
      if (cursor) qs.set('after', cursor);

      const res = await fetch(`/api/instagram/reels?${qs.toString()}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        error?: string;
        reels?: MigrationReel[];
        importedCount?: number;
        nextCursor?: string | null;
        hasNextPage?: boolean;
      };

      if (!res.ok) {
        setBanner({
          type: 'error',
          text: json.error ?? 'Failed to import Reels from Instagram.',
        });
        return;
      }

      setNextCursor(json.nextCursor ?? null);
      setHasNextPage(Boolean(json.hasNextPage));
      await loadLocalState();

      setBanner({
        type: 'success',
        text: `Fetched ${json.reels?.length ?? 0} Reels from Instagram (${json.importedCount ?? 0} newly added to database). Nothing is published without your approval.`,
      });
    } finally {
      setImporting(false);
    }
  }

  const eligibleReels = useMemo(() => reels.filter(isReelEligible), [reels]);

  function toggleSelection(igMediaId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(igMediaId)) next.delete(igMediaId);
      else next.add(igMediaId);
      return next;
    });
  }

  function selectAllEligible() {
    if (selectedIds.size === eligibleReels.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligibleReels.map((r) => r.ig_media_id)));
    }
  }

  async function handleQueueSelected() {
    if (selectedIds.size === 0) return;
    setQueuing(true);
    setBanner(null);

    try {
      const res = await fetch('/api/migration/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          igMediaIds: Array.from(selectedIds),
          startAt: new Date(startAt).toISOString(),
          intervalHours,
          privacy,
          useYouTubeNativeSchedule: useNativeSchedule,
        }),
      });

      const json = (await res.json()) as {
        error?: string;
        queued?: number;
        skippedDuplicate?: number;
        skippedUnavailable?: number;
      };

      if (!res.ok) {
        setBanner({ type: 'error', text: json.error ?? 'Failed to queue Reels.' });
        return;
      }

      setSelectedIds(new Set());
      setBanner({
        type: 'success',
        text: `Queued ${json.queued ?? 0} Reels for historical migration (${json.skippedDuplicate ?? 0} duplicates skipped, ${json.skippedUnavailable ?? 0} unavailable media skipped).`,
      });
      await loadLocalState();
    } finally {
      setQueuing(false);
    }
  }

  async function handleCancelMigration(id: number) {
    const res = await fetch('/api/migration/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setBanner({ type: 'info', text: 'Cancelled scheduled migration item.' });
      await loadLocalState();
    }
  }

  const queueStats = useMemo(() => {
    return {
      pending: queue.filter((q) => q.status === 'pending').length,
      completed: queue.filter((q) => q.status === 'completed').length,
      failed: queue.filter((q) => q.status === 'failed').length,
    };
  }, [queue]);

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Historical Reels Migration
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Import past Instagram Reels with pagination, approve which ones to
              migrate, and schedule spaced YouTube Shorts uploads with duplicate
              protection.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => importFromInstagram(null)}
              disabled={importing}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <DownloadCloud className="h-4 w-4" />
              )}
              <span>Import Historical Reels</span>
            </button>

            {hasNextPage && nextCursor && (
              <button
                type="button"
                onClick={() => importFromInstagram(nextCursor)}
                disabled={importing}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                Load Next Page (Cursor)
              </button>
            )}
          </div>
        </section>

        {banner && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : banner.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-sky-500/30 bg-sky-500/10 text-sky-200'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Migration Queue Progress */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">Pending in Migration Queue</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">
              {queueStats.pending}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">Completed Migrations</p>
            <p className="mt-1 text-2xl font-bold text-emerald-300">
              {queueStats.completed}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">Failed Migrations</p>
            <p className="mt-1 text-2xl font-bold text-rose-300">
              {queueStats.failed}
            </p>
          </div>
        </section>

        {/* Bulk Queue Controls */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-rose-400" />
            <h2 className="text-base font-semibold text-white">
              Bulk Queue Settings ({selectedIds.size} selected)
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                First Publish Date/Time
              </label>
              <input
                type="datetime-local"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Publish Spacing (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={intervalHours}
                onChange={(e) => setIntervalHours(Number(e.target.value) || 24)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                YouTube Privacy
              </label>
              <select
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as PrivacyStatus)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-500 focus:outline-none"
              >
                <option value="private">Private (Safest)</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={useNativeSchedule}
                  onChange={(e) => setUseNativeSchedule(e.target.checked)}
                  className="rounded border-slate-600 text-rose-500"
                />
                <span>Use YouTube native `publishAt`</span>
              </label>
            </div>
          </div>

          {useNativeSchedule && (
            <p className="mt-3 text-xs text-slate-400">
              Note: YouTube Data API v3 requires videos with a future{' '}
              <code>publishAt</code> timestamp to be uploaded as{' '}
              <code>private</code> and automatically transition to public at the
              scheduled time.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={selectAllEligible}
              disabled={eligibleReels.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <CheckSquare className="h-4 w-4" />
              <span>
                {selectedIds.size === eligibleReels.length &&
                eligibleReels.length > 0
                  ? 'Deselect All'
                  : `Select All Eligible (${eligibleReels.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleQueueSelected}
              disabled={selectedIds.size === 0 || queuing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <ListChecks className="h-4 w-4" />
              <span>
                {queuing
                  ? 'Queueing…'
                  : `Approve & Queue ${selectedIds.size} Reel(s)`}
              </span>
            </button>
          </div>
        </section>

        {/* Available Reels Table */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="text-base font-semibold text-white">
              Imported Instagram Reels ({reels.length})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Select</th>
                  <th className="px-4 py-3">Reel Caption</th>
                  <th className="px-4 py-3">Posted On</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                      Loading Reels…
                    </td>
                  </tr>
                ) : reels.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                      No Reels imported yet. Click{' '}
                      <span className="font-medium text-white">
                        Import Historical Reels
                      </span>{' '}
                      above.
                    </td>
                  </tr>
                ) : (
                  reels.map((reel) => {
                    const eligible = isReelEligible(reel);
                    const checked = selectedIds.has(reel.ig_media_id);

                    return (
                      <tr key={reel.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            disabled={!eligible}
                            checked={checked}
                            onChange={() => toggleSelection(reel.ig_media_id)}
                            className="h-4 w-4 rounded border-slate-600 text-rose-500 disabled:opacity-30"
                          />
                        </td>
                        <td className="max-w-sm px-4 py-3">
                          <p className="truncate font-medium text-white">
                            {reel.caption?.split('\n')[0] ||
                              `Reel ${reel.ig_media_id}`}
                          </p>
                          <a
                            href={reel.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 inline-flex items-center gap-1 text-xs text-fuchsia-400 hover:underline"
                          >
                            View on Instagram <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {new Date(reel.ig_timestamp).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {reel.upload_status === 'published' ||
                          reel.upload_status === 'scheduled' ? (
                            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
                              Already {reel.upload_status}
                            </span>
                          ) : reel.migration_status === 'pending' ? (
                            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-sky-300">
                              Queued for Migration
                            </span>
                          ) : !reel.media_url ||
                            reel.status === 'media_unavailable' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-amber-300">
                              <AlertTriangle className="h-3 w-3" />
                              No media_url
                            </span>
                          ) : (
                            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-slate-300">
                              Eligible
                            </span>
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs text-slate-400">
                          {reel.youtube_video_id ? (
                            <a
                              href={`https://www.youtube.com/shorts/${reel.youtube_video_id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-emerald-400 hover:underline"
                            >
                              youtu.be/{reel.youtube_video_id}
                            </a>
                          ) : reel.failure_reason ? (
                            <span className="text-amber-300">
                              {reel.failure_reason}
                            </span>
                          ) : reel.migration_scheduled_for ? (
                            <span>
                              Scheduled:{' '}
                              {new Date(
                                reel.migration_scheduled_for
                              ).toLocaleString()}
                            </span>
                          ) : (
                            'Ready to queue'
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Scheduled Migration Queue */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="text-base font-semibold text-white">
              Scheduled Migration Queue ({queue.length})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Reel</th>
                  <th className="px-4 py-3">Scheduled For</th>
                  <th className="px-4 py-3">Privacy</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Result / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {queue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-400">
                      Migration queue is empty.
                    </td>
                  </tr>
                ) : (
                  queue.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-800/30">
                      <td className="max-w-xs px-4 py-3">
                        <p className="truncate font-medium text-white">
                          {item.caption?.split('\n')[0] ||
                            `Reel ${item.ig_media_id}`}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        {new Date(item.scheduled_for).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-300">
                        {item.youtube_privacy}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-200">
                        {item.status}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {item.youtube_video_id ? (
                          <a
                            href={`https://www.youtube.com/shorts/${item.youtube_video_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-emerald-400 hover:underline"
                          >
                            {item.youtube_video_id}
                          </a>
                        ) : item.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => handleCancelMigration(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        ) : item.error_message ? (
                          <span className="text-rose-300">
                            {item.error_message}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
