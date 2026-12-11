import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Channel,
  ChannelCategory,
  DownloadedVideoRecord,
  DownloadTask,
  ShortVideo,
} from '../types/reels';
import { getCachedVideosForChannel, saveVideosMetadata } from '../services/offlineDb';
import { CachedImage } from './CachedImage';

const CATEGORY_FILTERS: Array<'All' | ChannelCategory> = [
  'All',
  'My Channel',
  'Study & Science',
  'Entertainment & Cartoons',
  'Music & Songs',
  'Tech & Engineering',
  'Nature & Earth',
  'Food & Culture',
];

interface ChannelsViewProps {
  channels: Channel[];
  studioCatalog: Omit<Channel, 'addedAt' | 'updatedAt' | 'selectedQuantity' | 'selectedQuality'>[];
  selectedChannelId: string | null;
  onSelectChannel: (channelId: string | null) => void;
  downloadedRecords: DownloadedVideoRecord[];
  tasks: DownloadTask[];
  isOnline: boolean;
  offlineMode: boolean;
  onOpenAddChannel: () => void;
  onSubscribeStudioChannel: (
    base: Omit<Channel, 'addedAt' | 'updatedAt' | 'selectedQuantity' | 'selectedQuality'>
  ) => Promise<void>;
  onOpenDownloadModal: (channel: Channel) => void;
  onQuickDownloadFull: (channel: Channel) => void;
  onRemoveChannel: (channelId: string) => Promise<void>;
  onPlayChannelVideo: (videos: ShortVideo[], startIndex: number) => void;
}

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  channels,
  studioCatalog,
  selectedChannelId,
  onSelectChannel,
  downloadedRecords,
  tasks,
  isOnline,
  offlineMode,
  onOpenAddChannel,
  onSubscribeStudioChannel,
  onOpenDownloadModal,
  onQuickDownloadFull,
  onRemoveChannel,
  onPlayChannelVideo,
}) => {
  const [channelVideos, setChannelVideos] = useState<ShortVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'All' | ChannelCategory>('All');
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);

  const activeChannel = channels.find((c) => c.id === selectedChannelId) || null;
  const downloadedIds = new Set(downloadedRecords.map((r) => r.videoId));

  // Load paginated videos for selected channel (online fetch or offline/local fallback)
  useEffect(() => {
    if (!activeChannel) return;
    let cancelled = false;
    setChannelVideos([]);
    setPage(1);
    setHasMore(false);

    void (async () => {
      setLoadingPage(true);
      try {
        if (isOnline && !offlineMode && activeChannel.sourceType !== 'direct') {
          const res = await fetch(
            `/api/channels/${encodeURIComponent(activeChannel.id)}/videos?page=1&limit=24`
          );
          if (res.ok && !cancelled) {
            const data = (await res.json()) as { videos: ShortVideo[]; hasMore: boolean };
            setChannelVideos(data.videos);
            setHasMore(data.hasMore);
            await saveVideosMetadata(data.videos);
            return;
          }
        }
        const cached = await getCachedVideosForChannel(activeChannel.id);
        const downloadedForChannel: ShortVideo[] = downloadedRecords
          .filter((r) => r.channelId === activeChannel.id)
          .map((rec, idx) => ({
            id: rec.videoId,
            channelId: rec.channelId,
            channelName: rec.channelName,
            channelHandle: rec.channelHandle,
            channelAvatarUrl: rec.channelAvatarUrl,
            category: rec.category || activeChannel.category,
            indexInChannel: idx,
            title: rec.title,
            description: rec.description || 'Downloaded locally for offline playback.',
            durationSec: rec.durationSec,
            thumbnailUrl: rec.channelAvatarUrl,
            streamUrl: '',
            downloadUrls: {},
            availableQualities: [rec.quality],
            estimatedSizeMb: {
              '144p': rec.fileSizeBytes / (1024 * 1024),
              '240p': rec.fileSizeBytes / (1024 * 1024),
              '360p': rec.fileSizeBytes / (1024 * 1024),
              '480p': rec.fileSizeBytes / (1024 * 1024),
              original: rec.fileSizeBytes / (1024 * 1024),
            },
            createdAt: rec.downloadedAt,
            likesCount: rec.likesCount,
            commentsCount: rec.commentsCount,
            sourceType: rec.sourceType,
            supportsQualityTranscode: false,
          }));
        const merged =
          cached.length > 0
            ? [
                ...cached,
                ...downloadedForChannel.filter((d) => !cached.some((c) => c.id === d.id)),
              ]
            : downloadedForChannel;

        if (!cancelled) {
          setChannelVideos(merged);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeChannel?.id, activeChannel?.sourceType, isOnline, offlineMode, downloadedRecords.length]);

  const loadNextPage = async () => {
    if (!activeChannel || loadingPage || !hasMore || offlineMode || !isOnline) return;
    setLoadingPage(true);
    const nextPage = page + 1;
    try {
      const res = await fetch(
        `/api/channels/${encodeURIComponent(activeChannel.id)}/videos?page=${nextPage}&limit=24`
      );
      if (res.ok) {
        const data = (await res.json()) as { videos: ShortVideo[]; hasMore: boolean };
        setChannelVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          const unique = data.videos.filter((v) => !seen.has(v.id));
          return [...prev, ...unique];
        });
        setPage(nextPage);
        setHasMore(data.hasMore);
        await saveVideosMetadata(data.videos);
      }
    } finally {
      setLoadingPage(false);
    }
  };

  // Infinite scroll trigger inside Channel Library page
  useEffect(() => {
    const el = loadMoreTriggerRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextPage();
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, page, loadingPage, activeChannel?.id]);

  // Individual Channel Page
  if (activeChannel) {
    const chDownloaded = downloadedRecords.filter((r) => r.channelId === activeChannel.id);
    const chPending = tasks.filter(
      (t) =>
        t.channelId === activeChannel.id &&
        (t.status === 'queued' || t.status === 'downloading' || t.status === 'paused' || t.status === 'verifying')
    );
    const pct =
      activeChannel.totalAvailableCount > 0
        ? Math.min(100, Math.round((chDownloaded.length / activeChannel.totalAvailableCount) * 100))
        : 0;

    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-4 pb-24 md:px-8">
        <button
          type="button"
          onClick={() => onSelectChannel(null)}
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-zinc-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          All Channels
        </button>

        {/* Channel Header Card */}
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <CachedImage
                src={activeChannel.avatarUrl}
                alt={activeChannel.name}
                className="h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-zinc-700"
              />
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-bold text-white">
                  {activeChannel.name}
                </h1>
                <p className="text-sm text-zinc-400">
                  {activeChannel.handle}
                  {activeChannel.category && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="text-rose-400 font-medium">{activeChannel.category}</span>
                    </>
                  )}
                  <span aria-hidden="true"> · </span>
                  <span>{activeChannel.sourceType}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onOpenDownloadModal(activeChannel)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-600 transition-colors whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Download Selected ({activeChannel.selectedQuantity})
              </button>
              <button
                type="button"
                onClick={() => onQuickDownloadFull(activeChannel)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-semibold text-white hover:bg-zinc-700 transition-colors whitespace-nowrap"
              >
                Download Full ({activeChannel.totalAvailableCount.toLocaleString()})
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemoveId(activeChannel.id)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 text-xs font-semibold text-zinc-400 hover:text-rose-400 transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-4 w-4" />
                Remove Channel
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {activeChannel.featureHighlight && (
              <p className="text-xs font-semibold text-zinc-200">{activeChannel.featureHighlight}</p>
            )}
            <p className="text-sm text-zinc-300">{activeChannel.description}</p>
          </div>

          {/* Metrics Row */}
          <div className="grid grid-cols-2 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-4">
            <div>
              <p className="text-xs text-zinc-500">Total Available</p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-white">
                {activeChannel.totalAvailableCount.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Downloaded Offline</p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-emerald-400">
                {chDownloaded.length.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Pending Queue</p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-zinc-200">
                {chPending.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Download Progress</p>
              <p className="mt-0.5 font-mono-tabular text-lg font-bold text-rose-400">{pct}%</p>
            </div>
          </div>
        </div>

        {/* Shorts Grid with Lazy Infinite Pagination */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-300">
              Channel Shorts (Loaded {channelVideos.length.toLocaleString()} of{' '}
              {activeChannel.totalAvailableCount.toLocaleString()})
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {channelVideos.map((v, idx) => {
              const isLocal = downloadedIds.has(v.id);
              const isUnavailableOffline = (offlineMode || !isOnline) && !isLocal;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={isUnavailableOffline}
                  onClick={() => onPlayChannelVideo(channelVideos, idx)}
                  className="group relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 text-left disabled:opacity-40"
                >
                  <div className="relative aspect-[9/16] w-full">
                    <CachedImage
                      src={v.thumbnailUrl}
                      alt={v.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    {isLocal && (
                      <div className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/90 text-white">
                        <CheckCircle2 className="h-4 w-4" />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-2.5">
                      <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                        {v.title}
                      </p>
                      <p className="mt-1 font-mono-tabular text-[11px] text-zinc-300">
                        {v.durationSec}s
                        <span aria-hidden="true"> · </span>
                        {isLocal ? 'Offline' : `${v.estimatedSizeMb['360p']} MB`}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {hasMore && isOnline && !offlineMode && (
            <div ref={loadMoreTriggerRef} className="flex justify-center py-6">
              <button
                type="button"
                onClick={() => void loadNextPage()}
                disabled={loadingPage}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                {loadingPage && <Loader2 className="h-4 w-4 animate-spin" />}
                {loadingPage ? 'Loading more Shorts...' : 'Load More Shorts'}
              </button>
            </div>
          )}
        </div>

        {/* Confirm Remove Channel Modal */}
        {confirmRemoveId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-white">Remove Channel?</h3>
              <p className="text-sm text-zinc-400">
                This will remove <strong className="text-white">{activeChannel.name}</strong> and delete its{' '}
                <span className="font-mono-tabular">{chDownloaded.length}</span> downloaded offline videos
                from device storage.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveId(null)}
                  className="min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const id = confirmRemoveId;
                    setConfirmRemoveId(null);
                    onSelectChannel(null);
                    await onRemoveChannel(id);
                  }}
                  className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Delete Channel & Videos
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const subscribedIds = new Set(channels.map((c) => c.id));
  const filteredChannels =
    categoryFilter === 'All'
      ? channels
      : channels.filter((c) => (c.category || 'General') === categoryFilter);
  const discoverableStudio = studioCatalog.filter(
    (s) =>
      !subscribedIds.has(s.id) &&
      (categoryFilter === 'All' || (s.category || 'General') === categoryFilter)
  );

  // All Channels Directory
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-4 pb-24 md:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Categorized Channels</h1>
          <p className="text-sm text-zinc-400">
            Study lessons, animated cartoon shorts, songs, tech explainers, nature &amp; food channels
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddChannel}
          className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white hover:bg-rose-600 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Channel
        </button>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex gap-2 overflow-x-auto pb-1 reels-scroll">
        {CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[38px] shrink-0 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              categoryFilter === cat
                ? 'bg-rose-500 text-white'
                : 'border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filteredChannels.length === 0 ? (
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900/30 py-12 text-center">
          <p className="text-base font-semibold text-zinc-200">
            {channels.length === 0
              ? 'No channels added yet'
              : `No subscribed channels in ${categoryFilter}`}
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            Add a channel below or enter any authorized URL to browse unlimited Shorts offline.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredChannels.map((ch) => {
            const downloadedCount = downloadedRecords.filter((r) => r.channelId === ch.id).length;
            const pendingCount = tasks.filter(
              (t) =>
                t.channelId === ch.id &&
                (t.status === 'queued' || t.status === 'downloading' || t.status === 'paused')
            ).length;
            const pct =
              ch.totalAvailableCount > 0
                ? Math.min(100, Math.round((downloadedCount / ch.totalAvailableCount) * 100))
                : 0;

            return (
              <div
                key={ch.id}
                className="flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900/45 p-5 space-y-4 hover:border-zinc-700 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  className="flex items-start gap-3.5 text-left"
                >
                  <CachedImage
                    src={ch.avatarUrl}
                    alt={ch.name}
                    className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-zinc-700"
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-base font-bold text-white">
                      {ch.name}
                    </h2>
                    <p className="truncate text-xs text-zinc-400">
                      {ch.category && (
                        <>
                          <span className="font-medium text-rose-400">{ch.category}</span>
                          <span aria-hidden="true"> · </span>
                        </>
                      )}
                      <span className="font-mono-tabular">
                        {ch.totalAvailableCount.toLocaleString()} Shorts
                      </span>
                    </p>
                    {ch.featureHighlight && (
                      <p className="mt-1 truncate text-[11px] font-medium text-zinc-300">
                        {ch.featureHighlight}
                      </p>
                    )}
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {ch.description}
                    </p>
                  </div>
                </button>

                <div className="space-y-2 border-t border-zinc-800/80 pt-3">
                  <div className="flex items-center justify-between text-xs text-zinc-400 font-mono-tabular">
                    <span>
                      {downloadedCount} offline
                      {pendingCount > 0 ? ` · ${pendingCount} pending` : ''}
                    </span>
                    <span className="text-zinc-200 font-semibold">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(ch.id)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Browse Shorts
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDownloadModal(ch)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 text-xs font-semibold text-white hover:bg-rose-600 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Discover More Categorized Studio Channels */}
      {discoverableStudio.length > 0 && isOnline && (
        <div className="space-y-3 border-t border-zinc-800/80 pt-6">
          <h2 className="text-sm font-semibold text-zinc-300">
            More Categorized Channels Ready to Add
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {discoverableStudio.map((ch) => (
              <div
                key={ch.id}
                className="flex flex-col justify-between rounded-3xl border border-zinc-800/80 bg-zinc-900/25 p-5 space-y-3"
              >
                <div className="flex items-start gap-3.5">
                  <CachedImage
                    src={ch.avatarUrl}
                    alt={ch.name}
                    className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-zinc-700"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-base font-bold text-white">{ch.name}</h3>
                    <p className="truncate text-xs text-zinc-400">
                      <span className="font-medium text-rose-400">{ch.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{ch.totalAvailableCount.toLocaleString()} Shorts</span>
                    </p>
                    {ch.featureHighlight && (
                      <p className="mt-1 truncate text-[11px] font-medium text-zinc-300">
                        {ch.featureHighlight}
                      </p>
                    )}
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{ch.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onSubscribeStudioChannel(ch)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Add to Library &amp; Feed
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
