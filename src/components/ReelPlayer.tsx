import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Heart,
  Languages,
  Loader2,
  MessageCircle,
  MoreVertical,
  Pause,
  Play,
  RefreshCw,
  Share2,
  Sun,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type { AudioLanguage, ShortVideo, VideoComment, VideoInteraction } from '../types/reels';
import { AUDIO_LANGUAGES, getLanguageMeta, withLanguageQuery } from '../constants/languages';
import { getCommentsForVideo, getDownloadedVideoBlob, saveComment } from '../services/offlineDb';
import { CachedImage } from './CachedImage';

interface ReelPlayerProps {
  videos: ShortVideo[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onLoadMore: () => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  offlineOnly: boolean;
  preferredLanguage: AudioLanguage;
  onChangeLanguage: (lang: AudioLanguage) => void;
  downloadedIds: Set<string>;
  downloadedLanguages: Map<string, AudioLanguage | undefined>;
  downloadedVersions?: Map<string, number>;
  downloadingIds: Set<string>;
  interactions: Record<string, VideoInteraction>;
  onToggleLike: (video: ShortVideo) => void;
  onToggleFavorite: (video: ShortVideo) => void;
  onSaveProgress: (video: ShortVideo, seconds: number) => void;
  onQuickDownload: (video: ShortVideo) => void;
  onSyncVideoLanguage: (video: ShortVideo, lang: AudioLanguage) => void;
  onOpenChannel: (channelId: string) => void;
  userDisplayName: string;
  onSyncComment?: (comment: VideoComment) => void;
}

interface ReelSlideProps {
  video: ShortVideo;
  isActive: boolean;
  shouldPreload: boolean;
  offlineOnly: boolean;
  preferredLanguage: AudioLanguage;
  downloadedLanguage?: AudioLanguage;
  downloadedVersion?: number;
  isDownloaded: boolean;
  isDownloading: boolean;
  interaction?: VideoInteraction;
  muted: boolean;
  volume: number;
  brightness: number;
  onToggleMute: () => void;
  onAutoplayMuted: () => void;
  onVolumeChange: (val: number) => void;
  onBrightnessChange: (val: number) => void;
  onToggleLike: () => void;
  onToggleFavorite: () => void;
  onOpenComments: () => void;
  onShare: () => void;
  onQuickDownload: () => void;
  onSyncVideoLanguage: () => void;
  onOpenOptionsMenu: () => void;
  onOpenChannel: () => void;
  onSaveProgress: (sec: number) => void;
}

const ReelSlide: React.FC<ReelSlideProps> = ({
  video,
  isActive,
  shouldPreload,
  offlineOnly,
  preferredLanguage,
  downloadedLanguage,
  downloadedVersion,
  isDownloaded,
  isDownloading,
  interaction,
  muted,
  volume,
  brightness,
  onToggleMute,
  onAutoplayMuted,
  onVolumeChange,
  onBrightnessChange,
  onToggleLike,
  onToggleFavorite,
  onOpenComments,
  onShare,
  onQuickDownload,
  onSyncVideoLanguage,
  onOpenOptionsMenu,
  onOpenChannel,
  onSaveProgress,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [mediaSrc, setMediaSrc] = useState<string | null>(null);
  const [playingOfflineBlob, setPlayingOfflineBlob] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSec || 12);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [gestureHud, setGestureHud] = useState<{ type: 'volume' | 'brightness'; value: number } | null>(null);
  const lastTapRef = useRef(0);
  const lastSavedSecRef = useRef(-1);
  const dragStartRef = useRef<{ y: number; side: 'left' | 'right'; startVal: number } | null>(null);

  // Resolve offline Blob if matching language (or when strictly offline), else stream with preferredLanguage
  useEffect(() => {
    lastSavedSecRef.current = -1;
    if (!isActive && !shouldPreload) {
      setMediaSrc(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    void (async () => {
      setMediaError(null);
      const blobLang = downloadedLanguage || 'en';
      const canUseOfflineBlob =
        offlineOnly ||
        video.sourceType !== 'studio' ||
        (isDownloaded && blobLang === preferredLanguage);

      if (canUseOfflineBlob) {
        const blob = await getDownloadedVideoBlob(video.id);
        if (cancelled) return;
        if (blob) {
          objectUrl = URL.createObjectURL(blob);
          setPlayingOfflineBlob(true);
          setMediaSrc(objectUrl);
          return;
        }
      }
      setPlayingOfflineBlob(false);
      setMediaSrc(withLanguageQuery(video.streamUrl, preferredLanguage));
    })();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    video.id,
    video.streamUrl,
    video.sourceType,
    isActive,
    shouldPreload,
    isDownloaded,
    downloadedLanguage,
    downloadedVersion,
    preferredLanguage,
    offlineOnly,
  ]);

  // Auto-play active slide & pause inactive slides
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = muted;
    el.volume = volume;
    if (isActive && mediaSrc) {
      setIsBuffering(true);
      el.play()
        .then(() => {
          setIsPlaying(true);
          setIsBuffering(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          el.muted = true;
          onAutoplayMuted();
          el.play()
            .then(() => {
              setIsPlaying(true);
              setIsBuffering(false);
            })
            .catch(() => {
              setIsPlaying(false);
              setIsBuffering(false);
            });
        });
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [isActive, mediaSrc, muted, volume, onAutoplayMuted]);

  const handleVideoTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (!interaction?.liked) {
        onToggleLike();
      }
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 650);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    const target = e.currentTarget;
    setTimeout(() => {
      if (lastTapRef.current === now && target) {
        const el = videoRef.current;
        if (!el) return;
        if (el.paused) {
          el.play().then(() => setIsPlaying(true)).catch(() => {});
        } else {
          el.pause();
          setIsPlaying(false);
        }
      }
    }, 285);
  };

  // Touch Brightness (left) & Volume (right) vertical drag gestures
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const touch = e.touches[0];
    const relX = (touch.clientX - rect.left) / rect.width;
    if (relX < 0.25) {
      dragStartRef.current = { y: touch.clientY, side: 'left', startVal: brightness };
    } else if (relX > 0.75) {
      dragStartRef.current = { y: touch.clientY, side: 'right', startVal: volume };
    } else {
      dragStartRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || e.touches.length !== 1) return;
    const deltaY = drag.y - e.touches[0].clientY;
    const deltaNorm = deltaY / 220;
    if (drag.side === 'left') {
      const next = Math.min(1.3, Math.max(0.4, drag.startVal + deltaNorm));
      onBrightnessChange(next);
      setGestureHud({ type: 'brightness', value: Math.round(((next - 0.4) / 0.9) * 100) });
    } else {
      const next = Math.min(1, Math.max(0, drag.startVal + deltaNorm));
      onVolumeChange(next);
      setGestureHud({ type: 'volume', value: Math.round(next * 100) });
    }
  };

  const handleTouchEnd = () => {
    dragStartRef.current = null;
    if (gestureHud) {
      setTimeout(() => setGestureHud(null), 700);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (videoRef.current) {
      videoRef.current.currentTime = next;
    }
  };

  const retryLoad = () => {
    setMediaError(null);
    setIsBuffering(true);
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const effectiveOfflineLang = downloadedLanguage || 'en';
  const isOfflineLangMismatch =
    playingOfflineBlob &&
    video.sourceType === 'studio' &&
    effectiveOfflineLang !== preferredLanguage;
  const activeLangMeta = getLanguageMeta(
    playingOfflineBlob && video.sourceType === 'studio'
      ? effectiveOfflineLang
      : preferredLanguage
  );
  const targetLangMeta = getLanguageMeta(preferredLanguage);

  return (
    <div
      className="relative flex h-full w-full snap-start snap-always items-center justify-center bg-black select-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Centered 9:16 Stage on Desktop, Full Bleed on Mobile */}
      <div
        className="relative h-full w-full overflow-hidden bg-zinc-950 lg:my-2 lg:h-[calc(100%-16px)] lg:max-w-[440px] lg:rounded-3xl lg:border lg:border-zinc-800/80 lg:shadow-2xl"
        style={{ filter: `brightness(${brightness})` }}
        onClick={handleVideoTap}
      >
        <CachedImage
          src={video.thumbnailUrl}
          alt={video.title}
          className="absolute inset-0 h-full w-full object-cover opacity-40 blur-sm scale-105"
        />

        {mediaSrc && (
          <video
            key={mediaSrc}
            ref={videoRef}
            src={mediaSrc}
            poster={video.thumbnailUrl}
            loop
            playsInline
            preload={isActive ? 'auto' : 'metadata'}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              const whole = Math.floor(t);
              if (whole % 3 === 0 && whole !== lastSavedSecRef.current) {
                lastSavedSecRef.current = whole;
                onSaveProgress(t);
              }
            }}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => {
              setIsBuffering(false);
              setIsPlaying(true);
            }}
            onError={() => {
              setIsBuffering(false);
              setMediaError('Unable to load video stream. Check your connection or download for offline playback.');
            }}
            className="relative z-10 h-full w-full object-cover"
          />
        )}

        <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-black/85 via-black/15 to-black/45" />

        {/* Unmute prompt when browser blocks autoplay sound */}
        {(muted || volume === 0) && isActive && !mediaError && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMute();
              if (videoRef.current) {
                videoRef.current.muted = false;
                videoRef.current.volume = Math.max(0.7, volume);
                void videoRef.current.play().catch(() => {});
              }
            }}
            className="absolute top-3 left-3 z-30 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-black/70 px-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/85 transition-colors"
          >
            <VolumeX className="h-4 w-4 text-rose-400" />
            Tap for Voice &amp; Music
          </button>
        )}

        {/* Top-Right Quick 3-Dot Language & Options Trigger */}
        <div className="absolute top-3 right-3 z-30 flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenOptionsMenu();
            }}
            aria-label="Video language and options"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-black/55 px-2.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/75 transition-colors"
          >
            <Languages className="h-3.5 w-3.5 text-rose-400" />
            <span>{activeLangMeta.nativeLabel}</span>
            <MoreVertical className="h-4 w-4" />
          </button>

          {isOfflineLangMismatch && !isDownloading && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSyncVideoLanguage();
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/40 bg-black/70 px-2.5 text-[11px] font-medium text-rose-300 backdrop-blur-md hover:bg-black/90 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              {typeof navigator !== 'undefined' && navigator.onLine
                ? `Sync Offline → ${targetLangMeta.nativeLabel}`
                : `Offline copy is ${activeLangMeta.nativeLabel}`}
            </button>
          )}
        </div>

        {/* Buffering / Error States */}
        {isBuffering && !mediaError && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 backdrop-blur-md">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </div>
          </div>
        )}

        {!isPlaying && !isBuffering && !mediaError && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50 backdrop-blur-md">
              <Play className="ml-1 h-7 w-7 fill-white text-white" />
            </div>
          </div>
        )}

        {mediaError && (
          <div
            className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-zinc-950/85 px-6 text-center backdrop-blur-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-medium text-zinc-200">{mediaError}</p>
            <button
              onClick={retryLoad}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Playback
            </button>
          </div>
        )}

        {showHeartBurst && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
            <Heart className="h-24 w-24 animate-ping fill-rose-500 text-rose-500 opacity-90" />
          </div>
        )}

        {gestureHud && (
          <div className="pointer-events-none absolute top-1/2 left-1/2 z-40 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-black/75 px-5 py-3 backdrop-blur-md">
            <div className="flex items-center gap-2.5 text-sm font-medium text-white">
              {gestureHud.type === 'brightness' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-rose-400" />
              )}
              <span className="font-mono-tabular">{gestureHud.value}%</span>
            </div>
          </div>
        )}

        {/* Right Action Rail (Thumb-zone ergonomic >= 44px targets) */}
        <div
          className="absolute right-3 bottom-24 z-30 flex flex-col items-center gap-3.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onToggleLike}
            aria-label={interaction?.liked ? 'Unlike video' : 'Like video'}
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 text-white active:scale-90 transition-transform"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-md">
              <Heart
                className={`h-6 w-6 transition-colors ${
                  interaction?.liked ? 'fill-rose-500 text-rose-500' : 'text-white'
                }`}
              />
            </div>
            <span className="text-xs font-medium tabular-nums">
              {(video.likesCount + (interaction?.liked ? 1 : 0)).toLocaleString()}
            </span>
          </button>

          <button
            onClick={onOpenComments}
            aria-label="Comments"
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 text-white active:scale-90 transition-transform"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-md">
              <MessageCircle className="h-6 w-6" />
            </div>
            <span className="text-xs font-medium tabular-nums">{video.commentsCount}</span>
          </button>

          <button
            onClick={onToggleFavorite}
            aria-label={interaction?.favorited ? 'Remove favorite' : 'Save favorite'}
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 text-white active:scale-90 transition-transform"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-md">
              <Bookmark
                className={`h-6 w-6 ${
                  interaction?.favorited ? 'fill-amber-400 text-amber-400' : 'text-white'
                }`}
              />
            </div>
            <span className="text-xs font-medium">Save</span>
          </button>

          <button
            onClick={onQuickDownload}
            aria-label={isDownloaded ? 'Downloaded offline' : 'Download video offline'}
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 text-white active:scale-90 transition-transform"
          >
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md ${
                isDownloaded
                  ? 'bg-emerald-500/85 text-white'
                  : isDownloading
                    ? 'bg-rose-500/80 text-white'
                    : 'bg-black/45 text-white'
              }`}
            >
              {isDownloaded ? (
                <Check className="h-5 w-5" />
              ) : isDownloading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Download className="h-5 w-5" />
              )}
            </div>
            <span className="text-xs font-medium">
              {isDownloaded ? 'Saved' : isDownloading ? 'Syncing' : 'Offline'}
            </span>
          </button>

          <button
            onClick={onShare}
            aria-label="Share video"
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 text-white active:scale-90 transition-transform"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-md">
              <Share2 className="h-5 w-5" />
            </div>
            <span className="text-xs font-medium">Share</span>
          </button>

          <button
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:scale-90 transition-transform"
          >
            {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>

          <button
            onClick={onOpenOptionsMenu}
            aria-label="More options and audio language"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:scale-90 transition-transform"
          >
            <MoreVertical className="h-5 w-5" />
          </button>
        </div>

        {/* Bottom Creator & Title Overlay (Unboxed clean typography with · separators) */}
        <div
          className="absolute right-16 bottom-6 left-4 z-30 flex flex-col gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onOpenChannel}
            className="flex items-center gap-2.5 text-left group min-h-[44px]"
          >
            <CachedImage
              src={video.channelAvatarUrl}
              alt={video.channelName}
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-white/30"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white group-hover:underline">
                {video.channelName}
              </p>
              <p className="truncate text-xs text-zinc-300">
                {video.channelHandle}
                {video.category && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-rose-300">{video.category}</span>
                  </>
                )}
                <span aria-hidden="true"> · </span>
                {playingOfflineBlob ? 'Offline' : activeLangMeta.nativeLabel}
              </p>
            </div>
          </button>

          <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-white text-wrap-balance">
            {video.title}
          </h2>
          <p className="line-clamp-1 text-xs text-zinc-300/90">{video.description}</p>
        </div>

        {/* Bottom Playback Progress Scrubber */}
        <div
          className="absolute right-0 bottom-0 left-0 z-30 px-2 pb-1"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative flex h-4 items-center">
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full bg-rose-500 transition-[width] duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              aria-label="Seek video playback"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const ReelPlayer: React.FC<ReelPlayerProps> = ({
  videos,
  activeIndex,
  onActiveIndexChange,
  onLoadMore,
  hasMore,
  isLoadingMore,
  offlineOnly,
  preferredLanguage,
  onChangeLanguage,
  downloadedIds,
  downloadedLanguages,
  downloadedVersions,
  downloadingIds,
  interactions,
  onToggleLike,
  onToggleFavorite,
  onSaveProgress,
  onQuickDownload,
  onSyncVideoLanguage,
  onOpenChannel,
  userDisplayName,
  onSyncComment,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [brightness, setBrightness] = useState(1);
  const [commentsVideo, setCommentsVideo] = useState<ShortVideo | null>(null);
  const [optionsVideo, setOptionsVideo] = useState<ShortVideo | null>(null);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);

  const scrollToIndex = useCallback(
    (idx: number) => {
      const container = containerRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(videos.length - 1, idx));
      container.scrollTo({
        top: clamped * container.clientHeight,
        behavior: 'smooth',
      });
    },
    [videos.length]
  );

  // Sync scroll offset whenever activeIndex changes programmatically (e.g. category filter, channel jump, search jump)
  useEffect(() => {
    const container = containerRef.current;
    if (!container || container.clientHeight === 0) return;
    const expectedTop = activeIndex * container.clientHeight;
    if (Math.abs(container.scrollTop - expectedTop) > container.clientHeight * 0.4) {
      container.scrollTo({ top: expectedTop, behavior: 'auto' });
    }
  }, [activeIndex, videos.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (commentsVideo || optionsVideo) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, commentsVideo, optionsVideo, scrollToIndex]);

  useEffect(() => {
    if (hasMore && !isLoadingMore && activeIndex >= videos.length - 4) {
      onLoadMore();
    }
  }, [activeIndex, videos.length, hasMore, isLoadingMore, onLoadMore]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeIndex && idx >= 0 && idx < videos.length) {
      onActiveIndexChange(idx);
    }
  };

  const openCommentsDrawer = async (video: ShortVideo) => {
    setCommentsVideo(video);
    const list = await getCommentsForVideo(video.id);
    setComments(list);
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsVideo || !commentInput.trim()) return;
    const newComment: VideoComment = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      videoId: commentsVideo.id,
      authorName: userDisplayName || 'You',
      text: commentInput.trim().slice(0, 500),
      createdAt: Date.now(),
    };
    await saveComment(newComment);
    setComments((prev) => [newComment, ...prev]);
    setCommentInput('');
    onSyncComment?.(newComment);
  };

  const handleShare = async (video: ShortVideo) => {
    const shareText = `${video.title} — ${video.channelName}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, text: shareText, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(`${shareText}\n${window.location.href}`);
        setShareToast('Reel link copied to clipboard');
        setTimeout(() => setShareToast(null), 2200);
      }
    } catch {
      // user dismissed share sheet
    }
  };

  const handleAutoplayMuted = useCallback(() => {
    setMuted(true);
  }, []);

  if (videos.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400">
          {offlineOnly ? <WifiOff className="h-7 w-7" /> : <Pause className="h-7 w-7" />}
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-white">
          {offlineOnly ? 'No Downloaded Videos Offline' : 'Your Reels Feed Is Empty'}
        </h2>
        <p className="mt-2 max-w-sm text-sm text-zinc-400">
          {offlineOnly
            ? 'Offline Mode only shows videos saved locally on your device. Turn off Offline Mode or download Shorts from your channels first.'
            : 'Tap the + button above to add an authorized channel and start watching or downloading Shorts.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="reels-scroll h-full w-full snap-y snap-mandatory overflow-y-scroll"
      >
        {videos.map((video, idx) => {
          const isWindowed = Math.abs(idx - activeIndex) <= 1;
          return (
            <div key={video.id} className="h-full w-full snap-start snap-always">
              {isWindowed ? (
                <ReelSlide
                  video={video}
                  isActive={idx === activeIndex}
                  shouldPreload={idx === activeIndex + 1}
                  offlineOnly={offlineOnly}
                  preferredLanguage={preferredLanguage}
                  downloadedLanguage={downloadedLanguages.get(video.id)}
                  downloadedVersion={downloadedVersions?.get(video.id)}
                  isDownloaded={downloadedIds.has(video.id)}
                  isDownloading={downloadingIds.has(video.id)}
                  interaction={interactions[video.id]}
                  muted={muted}
                  volume={volume}
                  brightness={brightness}
                  onToggleMute={() => setMuted((m) => !m)}
                  onAutoplayMuted={handleAutoplayMuted}
                  onVolumeChange={(v) => {
                    setVolume(v);
                    if (v > 0 && muted) setMuted(false);
                  }}
                  onBrightnessChange={setBrightness}
                  onToggleLike={() => onToggleLike(video)}
                  onToggleFavorite={() => onToggleFavorite(video)}
                  onOpenComments={() => void openCommentsDrawer(video)}
                  onShare={() => void handleShare(video)}
                  onQuickDownload={() => onQuickDownload(video)}
                  onSyncVideoLanguage={() => onSyncVideoLanguage(video, preferredLanguage)}
                  onOpenOptionsMenu={() => setOptionsVideo(video)}
                  onOpenChannel={() => onOpenChannel(video.channelId)}
                  onSaveProgress={(sec) => onSaveProgress(video, sec)}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-black">
                  <div className="h-full w-full lg:max-w-[440px] lg:rounded-3xl bg-zinc-950" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Prev/Next Quick Navigation Controls */}
      <div className="pointer-events-none fixed right-8 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 lg:flex">
        <button
          onClick={() => scrollToIndex(activeIndex - 1)}
          disabled={activeIndex <= 0}
          aria-label="Previous video"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/90 text-zinc-200 backdrop-blur-md hover:bg-zinc-800 disabled:opacity-30 transition-colors"
        >
          <ChevronUp className="h-5 w-5" />
        </button>
        <div className="text-center font-mono-tabular text-xs text-zinc-400">
          {activeIndex + 1}/{videos.length}
        </div>
        <button
          onClick={() => scrollToIndex(activeIndex + 1)}
          disabled={activeIndex >= videos.length - 1}
          aria-label="Next video"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900/90 text-zinc-200 backdrop-blur-md hover:bg-zinc-800 disabled:opacity-30 transition-colors"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
      </div>

      {shareToast && (
        <div className="fixed top-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-zinc-700 bg-zinc-900/95 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-md">
          {shareToast}
        </div>
      )}

      {/* Three-Dot Options & Global 5-Language Audio Selector Sheet */}
      {optionsVideo && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm md:items-center"
          onClick={() => setOptionsVideo(null)}
        >
          <div
            className="flex w-full max-w-md flex-col rounded-t-3xl border border-zinc-800 bg-zinc-950 p-5 pb-safe md:rounded-3xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-zinc-700 md:hidden" />

            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Languages className="h-4 w-4 text-rose-400" />
                  Audio Language (All Videos)
                </h3>
                <p className="text-xs text-zinc-400">
                  Selecting a language updates voiceover for every video in the app
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOptionsVideo(null)}
                aria-label="Close menu"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {AUDIO_LANGUAGES.map((lang) => {
                const selected = preferredLanguage === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      onChangeLanguage(lang.code);
                      setOptionsVideo(null);
                    }}
                    className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-rose-500 bg-rose-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{lang.nativeLabel}</p>
                      <p className="text-xs text-zinc-400">{lang.label}</p>
                    </div>
                    {selected && <Check className="h-5 w-5 text-rose-400" />}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-zinc-800/80 pt-3">
              <button
                type="button"
                onClick={() => {
                  const target = optionsVideo;
                  setOptionsVideo(null);
                  const savedLang = downloadedLanguages.get(target.id) || 'en';
                  if (
                    downloadedIds.has(target.id) &&
                    target.sourceType === 'studio' &&
                    savedLang !== preferredLanguage
                  ) {
                    onSyncVideoLanguage(target, preferredLanguage);
                  } else {
                    onQuickDownload(target);
                  }
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-4 w-4" />
                {downloadedIds.has(optionsVideo.id) &&
                optionsVideo.sourceType === 'studio' &&
                (downloadedLanguages.get(optionsVideo.id) || 'en') !== preferredLanguage
                  ? `Sync ${getLanguageMeta(preferredLanguage).nativeLabel}`
                  : 'Save Offline'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const cid = optionsVideo.channelId;
                  setOptionsVideo(null);
                  onOpenChannel(cid);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                Open Channel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Comments Bottom Sheet / Drawer */}
      {commentsVideo && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm md:items-center"
          onClick={() => setCommentsVideo(null)}
        >
          <div
            className="flex max-h-[75vh] w-full max-w-md flex-col rounded-t-3xl border border-zinc-800 bg-zinc-950 md:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-zinc-700 md:hidden" />
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-white">Comments</h3>
                <p className="truncate text-xs text-zinc-400 max-w-[260px]">{commentsVideo.title}</p>
              </div>
              <button
                onClick={() => setCommentsVideo(null)}
                aria-label="Close comments"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {comments.length === 0 ? (
                <p className="py-8 text-center text-sm text-zinc-500">
                  No comments yet. Add a note stored offline and synced with your profile.
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="space-y-1 border-b border-zinc-900 pb-3">
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <span className="font-semibold text-zinc-200">{c.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p className="text-sm text-zinc-200">{c.text}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => void handlePostComment(e)}
              className="flex items-center gap-2 border-t border-zinc-800/80 p-3 pb-safe"
            >
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add a comment..."
                maxLength={500}
                className="h-11 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-rose-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="min-h-[44px] rounded-xl bg-rose-500 px-4 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40 transition-colors"
              >
                Post
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
