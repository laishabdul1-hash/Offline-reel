import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Film,
  Link2,
  Loader2,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  AudioLanguage,
  Channel,
  ChannelCategory,
  ChannelResolveResponse,
  DownloadedVideoRecord,
  ShortVideo,
  VideoQuality,
} from '../types/reels';
import {
  getAllDownloadedRecords,
  hasContainerAudioTrack,
  saveDownloadedVideoBlob,
  saveVideosMetadata,
} from '../services/offlineDb';
import { CachedImage } from './CachedImage';

const LOCAL_UPLOAD_CATEGORIES: ChannelCategory[] = [
  'My Channel',
  'Entertainment & Cartoons',
  'Music & Songs',
  'Study & Science',
  'Tech & Engineering',
  'Nature & Earth',
  'Food & Culture',
];

interface AddChannelModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingChannelIds: Set<string>;
  existingChannels: Channel[];
  defaultQuality: VideoQuality;
  preferredLanguage: AudioLanguage;
  onAddChannel: (channel: Channel) => Promise<void>;
  onOpenDownloadModal: (channel: Channel) => void;
  onLocalChannelUploaded: (channel: Channel, newVideos: ShortVideo[]) => Promise<void>;
}

const SAMPLE_OPEN_FEEDS = [
  {
    label: 'Study · Earth & Science Academy',
    url: 'https://studio.infinitereels.app/@earthacademy',
  },
  {
    label: 'Cartoons · ToonVerse Shorts',
    url: 'https://studio.infinitereels.app/@toonverse',
  },
  {
    label: 'Music · PulseWave Songs',
    url: 'https://studio.infinitereels.app/@pulsewavemusic',
  },
  {
    label: 'Internet Archive · Prelinger',
    url: 'https://archive.org/details/prelinger',
  },
];

export const AddChannelModal: React.FC<AddChannelModalProps> = ({
  isOpen,
  onClose,
  existingChannelIds,
  existingChannels,
  defaultQuality,
  preferredLanguage,
  onAddChannel,
  onOpenDownloadModal,
  onLocalChannelUploaded,
}) => {
  const [mode, setMode] = useState<'channel' | 'video' | 'local'>('channel');
  const [urlInput, setUrlInput] = useState('');
  const [localChannelName, setLocalChannelName] = useState('My Channel');
  const [localCategory, setLocalCategory] = useState<ChannelCategory>('My Channel');
  const [isFetching, setIsFetching] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ code?: string; message: string } | null>(null);
  const [resolved, setResolved] = useState<ChannelResolveResponse | null>(null);
  const [studioDirectory, setStudioDirectory] = useState<ChannelResolveResponse['channel'][]>([]);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [importingFiles, setImportingFiles] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorInfo(null);
    setAddedSuccess(false);
    setImportNotice(null);
    void (async () => {
      try {
        const res = await fetch('/api/studio/channels');
        if (res.ok) {
          const data = (await res.json()) as { channels: ChannelResolveResponse['channel'][] };
          setStudioDirectory(data.channels || []);
        }
      } catch {
        // offline fallback
      }
    })();
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePaste = async () => {
    setErrorInfo(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text.trim());
      } else {
        setErrorInfo({ message: 'Clipboard is empty. Type or paste a channel URL manually.' });
      }
    } catch {
      setErrorInfo({
        message: 'Clipboard access was blocked by your browser. Paste directly into the URL field.',
      });
    }
  };

  const fetchChannel = async (targetUrl?: string) => {
    const query = (targetUrl ?? urlInput).trim();
    if (!query) {
      setErrorInfo({ message: 'Enter a channel URL, @handle, or direct MP4/WebM link.' });
      return;
    }
    setIsFetching(true);
    setErrorInfo(null);
    setResolved(null);
    setAddedSuccess(false);

    try {
      const res = await fetch('/api/channels/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: query }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorInfo({
          code: data.errorCode,
          message: data.message || 'Unable to inspect this URL.',
        });
        return;
      }
      setResolved(data as ChannelResolveResponse);
    } catch {
      setErrorInfo({
        message: 'Cannot reach source resolver while offline. Switch to Local Video File to import device MP4s offline.',
      });
    } finally {
      setIsFetching(false);
    }
  };

  const handleLocalFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingFiles(true);
    setErrorInfo(null);
    setImportNotice(null);

    try {
      const cleanName = (localChannelName || 'My Channel').trim().slice(0, 80) || 'My Channel';
      const slug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
      const channelId = slug ? `my-channel-${slug}` : 'my-channel-uploads';
      const handleSlug = slug.replace(/-/g, '') || 'mychannel';
      const existingCh = existingChannels.find((c) => c.id === channelId);
      const existingRecs = (await getAllDownloadedRecords()).filter((r) => r.channelId === channelId);

      const newRecords: DownloadedVideoRecord[] = [];
      const newShorts: ShortVideo[] = [];
      let skippedSilent = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
          continue;
        }
        const hasAudio = await hasContainerAudioTrack(file);
        if (!hasAudio) {
          skippedSilent++;
          continue;
        }
        const now = Date.now() + i;
        const videoId = `local-${channelId}-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const title = file.name.replace(/\.(mp4|webm|mov|m4v)$/i, '').replace(/[_-]+/g, ' ').trim() || 'My Short';
        const sizeMb = Number((file.size / (1024 * 1024)).toFixed(2));
        const description = `${cleanName} (${localCategory}) · Local upload (${sizeMb} MB)`;

        const record: DownloadedVideoRecord = {
          videoId,
          channelId,
          channelName: cleanName,
          channelHandle: `@${handleSlug}`,
          channelAvatarUrl: '/icon.svg',
          category: localCategory,
          language: preferredLanguage,
          title,
          description,
          durationSec: 15,
          quality: 'original',
          actualResolution: 'original',
          fileSizeBytes: file.size,
          sha256: `local-${file.size}-${now}`,
          mimeType: file.type || 'video/mp4',
          sourceType: 'direct',
          downloadedAt: now,
          hasThumbnailBlob: false,
          likesCount: 0,
          commentsCount: 0,
        };
        await saveDownloadedVideoBlob(record, file);
        newRecords.push(record);

        newShorts.push({
          id: videoId,
          channelId,
          channelName: cleanName,
          channelHandle: `@${handleSlug}`,
          channelAvatarUrl: '/icon.svg',
          category: localCategory,
          indexInChannel: existingRecs.length + i,
          title,
          description,
          durationSec: 15,
          thumbnailUrl: '/icon.svg',
          streamUrl: '',
          downloadUrls: {},
          availableQualities: ['original'],
          estimatedSizeMb: {
            '144p': sizeMb,
            '240p': sizeMb,
            '360p': sizeMb,
            '480p': sizeMb,
            original: sizeMb,
          },
          createdAt: now,
          likesCount: 0,
          commentsCount: 0,
          sourceType: 'direct',
          supportsQualityTranscode: false,
        });
      }

      if (newRecords.length === 0) {
        setErrorInfo({
          message:
            skippedSilent > 0
              ? 'Selected videos had no audio track and were skipped.'
              : 'No valid MP4 or WebM video files were selected.',
        });
        return;
      }

      await saveVideosMetadata(newShorts);

      const totalCount = existingRecs.length + newRecords.length;
      const channelRecord: Channel = {
        id: channelId,
        name: cleanName,
        handle: `@${handleSlug}`,
        sourceUrl: `local://${channelId}`,
        sourceType: 'direct',
        category: localCategory,
        featureHighlight: 'Creator-uploaded channel · Available online & offline',
        avatarUrl: '/icon.svg',
        description: `Your custom "${cleanName}" channel with ${totalCount} uploaded Shorts.`,
        totalAvailableCount: totalCount,
        selectedQuantity: totalCount,
        selectedQuality: 'original',
        addedAt: existingCh?.addedAt || Date.now(),
        updatedAt: Date.now(),
        supportsTranscoding: false,
        availableQualities: ['original'],
      };

      await onLocalChannelUploaded(channelRecord, newShorts);
      setImportNotice(
        `Added ${newRecords.length} video${newRecords.length > 1 ? 's' : ''} to your "${cleanName}" channel!${
          skippedSilent > 0 ? ` (${skippedSilent} silent file skipped.)` : ''
        }`
      );
    } finally {
      setImportingFiles(false);
    }
  };

  const buildChannelRecord = (base: ChannelResolveResponse['channel']): Channel => ({
    ...base,
    selectedQuantity: Math.min(10, base.totalAvailableCount),
    selectedQuality: base.availableQualities.includes(defaultQuality)
      ? defaultQuality
      : base.availableQualities[0] || 'original',
    addedAt: Date.now(),
    updatedAt: Date.now(),
  });

  const handleConfirmAdd = async () => {
    if (!resolved) return;
    const record = buildChannelRecord(resolved.channel);
    await onAddChannel(record);
    setAddedSuccess(true);
  };

  const handleAddAndDownload = async () => {
    if (!resolved) return;
    const record = buildChannelRecord(resolved.channel);
    if (!existingChannelIds.has(record.id)) {
      await onAddChannel(record);
    }
    onClose();
    onOpenDownloadModal(record);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-zinc-700 md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Add Authorized Source</h2>
            <p className="text-xs text-zinc-400">
              Studio channels, PeerTube, Internet Archive, video RSS/JSON feeds, direct MP4s, or local files
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Segmented Mode Selector */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('channel');
                setErrorInfo(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'channel' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Add Channel URL
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('video');
                setErrorInfo(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'video' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Import Video URL
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('local');
                setErrorInfo(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'local' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Local Video File
            </button>
          </div>

          {mode === 'local' ? (
            <div className="space-y-4 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/40 p-6">
              <div className="flex flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800 text-rose-400">
                  <Upload className="h-6 w-6" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-white">
                  Create Your Channel &amp; Upload Local Videos
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  Your channel and uploaded Shorts appear right in Home Feed, Channels, and Offline Library.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-left">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Your Channel Name
                  </label>
                  <input
                    type="text"
                    value={localChannelName}
                    onChange={(e) => setLocalChannelName(e.target.value)}
                    placeholder="My Channel"
                    maxLength={80}
                    className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-400">
                    Channel Category
                  </label>
                  <select
                    value={localCategory}
                    onChange={(e) => setLocalCategory(e.target.value as ChannelCategory)}
                    aria-label="Channel Category"
                    className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-white focus:border-rose-500 focus:outline-none"
                  >
                    {LOCAL_UPLOAD_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-center">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-rose-500 px-5 text-xs font-semibold text-white hover:bg-rose-600 transition-colors">
                  {importingFiles ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span>{importingFiles ? 'Uploading to Channel...' : 'Choose Video Files'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleLocalFileUpload(e.target.files)}
                  />
                </label>
              </div>

              {importNotice && (
                <div className="flex items-center justify-center gap-2 text-xs font-medium text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{importNotice}</span>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* URL Input + Paste + Fetch */}
              <div className="space-y-3">
                <label className="block text-xs font-medium text-zinc-400">
                  {mode === 'channel'
                    ? 'Channel URL or @handle (Studio, PeerTube, Archive.org, RSS/JSON)'
                    : 'Direct MP4 / WebM video file URL'}
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void fetchChannel();
                      }}
                      placeholder={
                        mode === 'channel'
                          ? 'https://studio.infinitereels.app/@earthacademy'
                          : 'https://example.com/creator-clip.mp4'
                      }
                      className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900 pr-3 pl-10 text-sm text-white placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePaste()}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                    >
                      <ClipboardPaste className="h-4 w-4" />
                      Paste URL
                    </button>
                    <button
                      type="button"
                      onClick={() => void fetchChannel()}
                      disabled={isFetching}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {isFetching ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4" />
                      )}
                      Fetch Channel
                    </button>
                  </div>
                </div>

                {/* Quick sample authorized URLs */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] text-zinc-500">Try supported source:</span>
                  {SAMPLE_OPEN_FEEDS.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      onClick={() => {
                        setUrlInput(sample.url);
                        void fetchChannel(sample.url);
                      }}
                      className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-white transition-colors"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Error / Guided Platform Restriction Resolution Card */}
          {errorInfo && (
            <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-rose-100">
                    {errorInfo.code === 'PLATFORM_DOWNLOAD_RESTRICTED'
                      ? 'Platform Download Restricted'
                      : 'Source Unavailable'}
                  </p>
                  <p className="text-xs leading-relaxed text-rose-200/90">{errorInfo.message}</p>
                </div>
              </div>

              {errorInfo.code === 'PLATFORM_DOWNLOAD_RESTRICTED' && (
                <div className="flex flex-wrap gap-2 pl-8">
                  <button
                    type="button"
                    onClick={() => {
                      const fallbackUrl = 'https://studio.infinitereels.app/@earthacademy';
                      setUrlInput(fallbackUrl);
                      void fetchChannel(fallbackUrl);
                    }}
                    className="min-h-[38px] rounded-xl bg-rose-500 px-3 text-xs font-semibold text-white hover:bg-rose-600 transition-colors"
                  >
                    Try Studio Channel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const archiveUrl = 'https://archive.org/details/prelinger';
                      setUrlInput(archiveUrl);
                      void fetchChannel(archiveUrl);
                    }}
                    className="min-h-[38px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    Try Internet Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('local');
                      setErrorInfo(null);
                    }}
                    className="min-h-[38px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    Import Local MP4
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Resolved Channel Preview */}
          {resolved && (
            <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  <CachedImage
                    src={resolved.channel.avatarUrl}
                    alt={resolved.channel.name}
                    className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-zinc-700"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-base font-bold text-white">
                      {resolved.channel.name}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {resolved.channel.handle}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums font-medium text-zinc-200">
                        {resolved.channel.totalAvailableCount.toLocaleString()} Shorts available
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{resolved.channel.sourceType}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {existingChannelIds.has(resolved.channel.id) || addedSuccess ? (
                    <span className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      In Library
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleConfirmAdd()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-xs font-semibold text-white hover:bg-zinc-700 transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      Add to Library
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAddAndDownload()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-600 transition-colors whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    Add & Download
                  </button>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-zinc-400">{resolved.channel.description}</p>

              {/* Preview Shorts Grid */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-400">
                  Previewing first {resolved.previewVideos.length} of{' '}
                  <span className="tabular-nums">{resolved.channel.totalAvailableCount.toLocaleString()}</span>
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {resolved.previewVideos.slice(0, 8).map((v) => (
                    <div
                      key={v.id}
                      className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
                    >
                      <div className="relative aspect-[9/16] w-full bg-zinc-900">
                        <CachedImage
                          src={v.thumbnailUrl}
                          alt={v.title}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2">
                          <p className="line-clamp-2 text-[11px] font-medium leading-tight text-white">
                            {v.title}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Quick-Select Authorized Studio Channels */}
          {studioDirectory.length > 0 && (
            <div className="space-y-3 border-t border-zinc-800/80 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-300">
                  Authorized Creator Channels Ready to Fetch
                </h3>
                <span className="text-xs text-zinc-500">Multi-quality MP4</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {studioDirectory.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setMode('channel');
                      setUrlInput(ch.sourceUrl);
                      void fetchChannel(ch.sourceUrl);
                    }}
                    className="flex min-h-[56px] items-center gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-2.5 text-left hover:border-zinc-700 hover:bg-zinc-900 transition-colors"
                  >
                    <CachedImage
                      src={ch.avatarUrl}
                      alt={ch.name}
                      className="h-10 w-10 shrink-0 rounded-full object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-zinc-100">{ch.name}</p>
                      <p className="truncate text-xs text-zinc-400">
                        {ch.category && (
                          <>
                            <span className="font-medium text-rose-400">{ch.category}</span>
                            <span aria-hidden="true"> · </span>
                          </>
                        )}
                        <span className="tabular-nums">{ch.totalAvailableCount.toLocaleString()} Shorts</span>
                      </p>
                    </div>
                    <Film className="h-4 w-4 shrink-0 text-zinc-500" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
