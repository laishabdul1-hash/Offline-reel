import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { DownloadTask } from '../types/reels';
import { CachedImage } from './CachedImage';

interface DownloadsViewProps {
  tasks: DownloadTask[];
  onPauseTask: (id: string) => void;
  onResumeTask: (id: string) => void;
  onCancelTask: (id: string) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onCancelAll: () => void;
  onClearCompleted: () => void;
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function formatEta(remainingBytes: number, bytesPerSec: number): string {
  if (bytesPerSec <= 1024 || remainingBytes <= 0) return '—';
  const sec = Math.ceil(remainingBytes / bytesPerSec);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `${min}m ${remSec}s`;
}

export const DownloadsView: React.FC<DownloadsViewProps> = ({
  tasks,
  onPauseTask,
  onResumeTask,
  onCancelTask,
  onPauseAll,
  onResumeAll,
  onCancelAll,
  onClearCompleted,
}) => {
  const totalCount = tasks.length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const activeDownloading = tasks.filter((t) => t.status === 'downloading');
  const pendingCount = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'downloading' || t.status === 'verifying' || t.status === 'paused'
  ).length;

  const totalEstimatedBytes = tasks.reduce((sum, t) => sum + Math.max(t.totalBytes, t.bytesReceived), 0);
  const downloadedBytes = tasks.reduce((sum, t) => sum + t.bytesReceived, 0);
  const remainingBytes = Math.max(0, totalEstimatedBytes - downloadedBytes);
  const overallPct =
    totalEstimatedBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalEstimatedBytes) * 100)) : 0;

  const totalSpeedBytesPerSec = activeDownloading.reduce((sum, t) => sum + t.speedBytesPerSec, 0);
  const speedMbPerSec = (totalSpeedBytesPerSec / (1024 * 1024)).toFixed(2);
  const etaText = formatEta(remainingBytes, totalSpeedBytesPerSec);

  // Per-channel grouped summary
  const byChannelMap = new Map<
    string,
    {
      channelId: string;
      channelName: string;
      totalBytes: number;
      downloadedBytes: number;
      completed: number;
      total: number;
      speedBytesPerSec: number;
    }
  >();

  for (const t of tasks) {
    const prev = byChannelMap.get(t.channelId) || {
      channelId: t.channelId,
      channelName: t.channelName,
      totalBytes: 0,
      downloadedBytes: 0,
      completed: 0,
      total: 0,
      speedBytesPerSec: 0,
    };
    prev.totalBytes += Math.max(t.totalBytes, t.bytesReceived);
    prev.downloadedBytes += t.bytesReceived;
    prev.total += 1;
    if (t.status === 'completed') prev.completed += 1;
    if (t.status === 'downloading') prev.speedBytesPerSec += t.speedBytesPerSec;
    byChannelMap.set(t.channelId, prev);
  }

  const channelSummaries = Array.from(byChannelMap.values());

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-4 pb-24 md:px-8">
      {/* Header & Global Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Download Engine</h1>
          <p className="text-sm text-zinc-400">
            Parallel resumable queue with SHA-256 verification and live byte throughput
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onPauseAll}
            disabled={activeDownloading.length === 0 && tasks.every((t) => t.status !== 'queued')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Pause className="h-4 w-4" />
            Pause All
          </button>
          <button
            type="button"
            onClick={onResumeAll}
            disabled={!tasks.some((t) => t.status === 'paused' || t.status === 'failed')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-3.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            Resume All
          </button>
          <button
            type="button"
            onClick={onCancelAll}
            disabled={pendingCount === 0}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <X className="h-4 w-4" />
            Cancel All
          </button>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Clear Done
            </button>
          )}
        </div>
      </div>

      {/* Master Telemetry Summary */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-zinc-400">Overall Queue Progress</p>
            <p className="mt-1 font-mono-tabular text-3xl font-bold text-white">{overallPct}%</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-zinc-400">Live Speed</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-rose-400">
              {speedMbPerSec} MB/s
            </p>
          </div>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className="h-full rounded-full bg-rose-500 transition-[width] duration-200"
            style={{ width: `${overallPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-6">
          <div>
            <p className="text-xs text-zinc-500">Downloaded</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-zinc-100">
              {formatMb(downloadedBytes)} MB
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Total Estimated</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-zinc-100">
              {formatMb(totalEstimatedBytes)} MB
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Remaining</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-zinc-100">
              {formatMb(remainingBytes)} MB
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Completed</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-emerald-400">
              {completedCount}/{totalCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Pending</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-zinc-100">
              {pendingCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">Est. Time Left</p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-zinc-100">{etaText}</p>
          </div>
        </div>
      </div>

      {/* Per-Channel Progress Breakdown */}
      {channelSummaries.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300">Active Channel Batches</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {channelSummaries.map((ch) => {
              const pct =
                ch.totalBytes > 0
                  ? Math.min(100, Math.round((ch.downloadedBytes / ch.totalBytes) * 100))
                  : 0;
              const chRemaining = Math.max(0, ch.totalBytes - ch.downloadedBytes);
              const chSpeed = (ch.speedBytesPerSec / (1024 * 1024)).toFixed(2);
              return (
                <div
                  key={ch.channelId}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold text-white">{ch.channelName}</p>
                    <p className="font-mono-tabular text-sm font-bold text-rose-400">{pct}%</p>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full bg-rose-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 font-mono-tabular">
                    <span>
                      {formatMb(ch.downloadedBytes)} / {formatMb(ch.totalBytes)} MB
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{chSpeed} MB/s</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {ch.completed}/{ch.total} done
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatMb(chRemaining)} MB left</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Individual Video Queue */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-300">
          Video Tasks ({tasks.length})
        </h2>

        {tasks.length === 0 ? (
          <div className="rounded-3xl border border-zinc-800/80 bg-zinc-900/30 py-14 text-center">
            <p className="text-base font-semibold text-zinc-200">No active or queued downloads</p>
            <p className="mt-1 text-sm text-zinc-400">
              Open any Channel and choose Download 10, 15, Full, or a Custom quantity.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/30">
            {tasks.map((task) => {
              const pct =
                task.totalBytes > 0
                  ? Math.min(100, Math.round((task.bytesReceived / task.totalBytes) * 100))
                  : 0;
              const itemSpeed = (task.speedBytesPerSec / (1024 * 1024)).toFixed(2);
              return (
                <div key={task.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <CachedImage
                    src={task.thumbnailUrl}
                    alt={task.title}
                    className="h-16 w-12 shrink-0 rounded-lg object-cover bg-zinc-900"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-white">{task.title}</p>
                      <span className="shrink-0 font-mono-tabular text-xs font-semibold text-zinc-200">
                        {pct}%
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className={`h-full transition-[width] duration-150 ${
                          task.status === 'completed'
                            ? 'bg-emerald-500'
                            : task.status === 'failed'
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
                      <span>{task.channelName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{task.quality}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {formatMb(task.bytesReceived)} / {formatMb(task.totalBytes)} MB
                      </span>
                      {task.status === 'downloading' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-rose-400">{itemSpeed} MB/s</span>
                        </>
                      )}
                      {task.status === 'completed' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verified offline
                          </span>
                        </>
                      )}
                      {task.status === 'verifying' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-200">Verifying SHA-256...</span>
                        </>
                      )}
                      {task.status === 'paused' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">Paused</span>
                        </>
                      )}
                      {task.status === 'queued' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-zinc-400">Queued</span>
                        </>
                      )}
                      {task.status === 'failed' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {task.errorMessage || 'Failed'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    {(task.status === 'downloading' || task.status === 'queued') && (
                      <button
                        type="button"
                        onClick={() => onPauseTask(task.id)}
                        aria-label={`Pause ${task.title}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                      >
                        <Pause className="h-4 w-4" />
                      </button>
                    )}
                    {(task.status === 'paused' || task.status === 'failed') && (
                      <button
                        type="button"
                        onClick={() => onResumeTask(task.id)}
                        aria-label={`Resume ${task.title}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-rose-400 hover:bg-zinc-800"
                      >
                        {task.status === 'failed' ? (
                          <RotateCcw className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    {task.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onCancelTask(task.id)}
                        aria-label={`Cancel ${task.title}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-rose-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
