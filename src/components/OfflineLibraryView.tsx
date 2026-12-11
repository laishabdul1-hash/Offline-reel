import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Play,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AudioLanguage,
  DownloadedVideoRecord,
  StorageBreakdown,
  VideoInteraction,
} from '../types/reels';
import { getLanguageMeta } from '../constants/languages';
import {
  clearThumbnailCache,
  deleteChannelAndVideos,
  deleteDownloadedVideo,
  getStorageBreakdown,
  removeDuplicateVideoBlobs,
  removeSilentDownloadedVideos,
} from '../services/offlineDb';
import { downloadEngine } from '../services/downloadEngine';
import { CachedImage } from './CachedImage';

interface OfflineLibraryViewProps {
  downloadedRecords: DownloadedVideoRecord[];
  interactions: Record<string, VideoInteraction>;
  maxStorageMb: number;
  preferredLanguage: AudioLanguage;
  onSyncAllToLanguage: () => Promise<void>;
  onRefreshLibrary: () => Promise<void>;
  onPlayOfflineVideo: (records: DownloadedVideoRecord[], startIndex: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export const OfflineLibraryView: React.FC<OfflineLibraryViewProps> = ({
  downloadedRecords,
  interactions,
  maxStorageMb,
  preferredLanguage,
  onSyncAllToLanguage,
  onRefreshLibrary,
  onPlayOfflineVideo,
}) => {
  const [subTab, setSubTab] = useState<'videos' | 'storage'>('videos');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'history'>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [storage, setStorage] = useState<StorageBreakdown | null>(null);
  const [pendingDeleteVideo, setPendingDeleteVideo] = useState<DownloadedVideoRecord | null>(null);
  const [pendingDeleteChannel, setPendingDeleteChannel] = useState<{
    channelId: string;
    channelName: string;
  } | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadStorage = async () => {
    const s = await getStorageBreakdown();
    setStorage(s);
  };

  useEffect(() => {
    void loadStorage();
  }, [downloadedRecords.length, subTab]);

  const uniqueChannels = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of downloadedRecords) {
      map.set(r.channelId, r.channelName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [downloadedRecords]);

  const filteredVideos = useMemo(() => {
    let list = [...downloadedRecords];
    if (channelFilter !== 'all') {
      list = list.filter((r) => r.channelId === channelFilter);
    }
    if (filterMode === 'favorites') {
      list = list.filter((r) => interactions[r.videoId]?.favorited || interactions[r.videoId]?.liked);
    } else if (filterMode === 'history') {
      list = list
        .filter((r) => (interactions[r.videoId]?.lastWatchedAt || 0) > 0)
        .sort(
          (a, b) =>
            (interactions[b.videoId]?.lastWatchedAt || 0) -
            (interactions[a.videoId]?.lastWatchedAt || 0)
        );
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.channelName.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)
      );
    }
    return list;
  }, [downloadedRecords, channelFilter, filterMode, searchQuery, interactions]);

  const maxAllowedBytes = maxStorageMb * 1024 * 1024;
  const usedRatio = storage ? storage.totalAppBytes / maxAllowedBytes : 0;
  const nearStorageLimit = usedRatio >= 0.85;

  const showToast = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 3000);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-4 pb-24 md:px-8">
      {/* Header & Sub-Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Offline Library</h1>
          <p className="text-sm text-zinc-400">
            Play locally saved MP4s with zero internet, search downloads, and manage device storage
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-900 p-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('videos')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'videos' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Downloaded ({downloadedRecords.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('storage')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'storage' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Storage Manager
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {actionNotice}
        </div>
      )}

      {nearStorageLimit && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            App storage is at <strong className="font-mono-tabular">{Math.round(usedRatio * 100)}%</strong>{' '}
            of your {maxStorageMb} MB allocation. Delete watched videos or raise your cap in Profile &
            Settings.
          </p>
        </div>
      )}

      {(() => {
        const mismatchedCount = downloadedRecords.filter(
          (r) => r.sourceType === 'studio' && (r.language || 'en') !== preferredLanguage
        ).length;
        if (mismatchedCount === 0) return null;
        const langMeta = getLanguageMeta(preferredLanguage);
        return (
          <div className="flex flex-col gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-100 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <strong>{mismatchedCount}</strong> offline video{mismatchedCount > 1 ? 's are' : ' is'} saved in
              another language instead of <strong>{langMeta.nativeLabel}</strong>.
            </p>
            <button
              type="button"
              onClick={() => void onSyncAllToLanguage()}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-600 transition-colors"
            >
              Update Offline Copy → {langMeta.nativeLabel}
            </button>
          </div>
        );
      })()}

      {subTab === 'videos' ? (
        <>
          {/* Search + Channel Filter + Mode Filter */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search downloaded videos or channels..."
                className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 pr-3 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              aria-label="Filter by channel"
              className="h-11 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 focus:border-rose-500 focus:outline-none"
            >
              <option value="all">All Channels</option>
              {uniqueChannels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="flex gap-1 rounded-xl bg-zinc-900 p-1">
              {(['all', 'favorites', 'history'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    filterMode === m ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m === 'all' ? 'All' : m === 'favorites' ? 'Liked & Saved' : 'History'}
                </button>
              ))}
            </div>
          </div>

          {filteredVideos.length === 0 ? (
            <div className="rounded-3xl border border-zinc-800/80 bg-zinc-900/30 py-16 text-center">
              <p className="text-base font-semibold text-zinc-200">No offline videos match</p>
              <p className="mt-1 text-sm text-zinc-400">
                Download Shorts from any channel to watch them without Wi-Fi or mobile data.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredVideos.map((rec, idx) => (
                <div
                  key={rec.videoId}
                  className="flex gap-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/45 p-3 hover:border-zinc-700 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onPlayOfflineVideo(filteredVideos, idx)}
                    className="group relative h-28 w-20 shrink-0 overflow-hidden rounded-xl bg-zinc-950"
                  >
                    <CachedImage
                      src={rec.channelAvatarUrl}
                      alt={rec.title}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover:bg-black/50 transition-colors">
                      <Play className="h-6 w-6 fill-white text-white" />
                    </div>
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <button
                        type="button"
                        onClick={() => onPlayOfflineVideo(filteredVideos, idx)}
                        className="text-left"
                      >
                        <h3 className="line-clamp-2 text-sm font-semibold text-white hover:underline">
                          {rec.title}
                        </h3>
                      </button>
                      <p className="mt-1 truncate text-xs text-zinc-400">{rec.channelName}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <span className="font-mono-tabular text-[11px] text-zinc-400">
                        {rec.quality} · {formatBytes(rec.fileSizeBytes)} ·{' '}
                        {getLanguageMeta(rec.language || 'en').nativeLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteVideo(rec)}
                        aria-label={`Delete ${rec.title}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Storage Manager */
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <p className="text-xs text-zinc-400">Total App Storage</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-white">
                {storage ? formatBytes(storage.totalAppBytes) : '—'}
              </p>
              <p className="mt-1 text-xs text-zinc-500">Cap: {maxStorageMb} MB</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <p className="text-xs text-zinc-400">Downloaded Video Storage</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-rose-400">
                {storage ? formatBytes(storage.videoBytes) : '—'}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {downloadedRecords.length} verified files
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <p className="text-xs text-zinc-400">Thumbnail & Metadata Cache</p>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-zinc-100">
                {storage ? formatBytes(storage.thumbnailBytes + storage.cacheBytes) : '—'}
              </p>
              <p className="mt-1 text-xs text-zinc-500">Offline poster cache</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <HardDrive className="h-3.5 w-3.5" />
                <span>Available Device Storage</span>
              </div>
              <p className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-400">
                {storage?.deviceAvailableBytes != null
                  ? formatBytes(storage.deviceAvailableBytes)
                  : 'Browser managed'}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {storage?.deviceQuotaBytes != null
                  ? `Quota: ${formatBytes(storage.deviceQuotaBytes)}`
                  : 'IndexedDB persistent'}
              </p>
            </div>
          </div>

          {/* Maintenance Buttons */}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={async () => {
                const freed = await clearThumbnailCache();
                await loadStorage();
                showToast(`Cleared thumbnail cache (${formatBytes(freed)} freed).`);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <Trash2 className="h-4 w-4" />
              Clear Thumbnail Cache
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await removeDuplicateVideoBlobs();
                await onRefreshLibrary();
                await loadStorage();
                showToast(
                  res.removedCount > 0
                    ? `Removed ${res.removedCount} duplicate files (${formatBytes(res.freedBytes)} freed).`
                    : 'No duplicate video files found.'
                );
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <Sparkles className="h-4 w-4" />
              Remove Duplicate Files
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await removeSilentDownloadedVideos();
                await onRefreshLibrary();
                await loadStorage();
                showToast(
                  res.removedCount > 0
                    ? `Removed ${res.removedCount} silent/no-audio video${res.removedCount > 1 ? 's' : ''} (${formatBytes(res.freedBytes)} freed).`
                    : 'All downloaded videos have verified audio tracks.'
                );
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <Trash2 className="h-4 w-4" />
              Remove No-Audio Videos
            </button>
          </div>

          {/* Per-Channel Storage Table */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-300">Storage Used by Channel</h2>
            {!storage || storage.byChannel.length === 0 ? (
              <p className="rounded-2xl border border-zinc-800 bg-zinc-900/30 p-6 text-sm text-zinc-400">
                No channel video files stored yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/30">
                {storage.byChannel.map((ch) => (
                  <div
                    key={ch.channelId}
                    className="flex items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{ch.channelName}</p>
                      <p className="font-mono-tabular text-xs text-zinc-400">
                        {ch.videoCount} videos · {formatBytes(ch.bytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDeleteChannel({
                          channelId: ch.channelId,
                          channelName: ch.channelName,
                        })
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-semibold text-zinc-300 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Channel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialogs (Never delete user videos without confirmation) */}
      {pendingDeleteVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Delete Offline Video?</h3>
            <p className="text-sm text-zinc-400">
              Delete <strong className="text-white">{pendingDeleteVideo.title}</strong> (
              <span className="font-mono-tabular">{formatBytes(pendingDeleteVideo.fileSizeBytes)}</span>
              ) from local device storage?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteVideo(null)}
                className="min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const vid = pendingDeleteVideo.videoId;
                  setPendingDeleteVideo(null);
                  downloadEngine.removeTaskForVideo(vid);
                  await deleteDownloadedVideo(vid);
                  await onRefreshLibrary();
                  await loadStorage();
                  showToast('Video deleted from offline storage.');
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Delete Video
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDeleteChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white">Delete Channel Storage?</h3>
            <p className="text-sm text-zinc-400">
              Remove <strong className="text-white">{pendingDeleteChannel.channelName}</strong> and all of
              its locally downloaded videos?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteChannel(null)}
                className="min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const cid = pendingDeleteChannel.channelId;
                  setPendingDeleteChannel(null);
                  downloadEngine.removeTasksForChannel(cid);
                  await deleteChannelAndVideos(cid);
                  await onRefreshLibrary();
                  await loadStorage();
                  showToast('Channel and all its offline videos removed.');
                }}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
