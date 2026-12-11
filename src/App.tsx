import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Download,
  FolderDown,
  Home,
  Plus,
  Search,
  Tv,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { auth, signInWithGoogle, signOutUser, testConnection } from './firebase';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { downloadEngine } from './services/downloadEngine';
import {
  fetchRecentInteractionsFromFirestore,
  fetchUserChannelsFromFirestore,
  fetchUserSettingsFromFirestore,
  removeChannelFromFirestore,
  syncChannelToFirestore,
  syncCommentToFirestore,
  syncInteractionToFirestore,
  syncSettingsToFirestore,
  syncUserProfileToFirestore,
} from './services/firebaseSync';
import {
  DEFAULT_SETTINGS,
  deleteChannelAndVideos,
  getAllChannels,
  getAllDownloadedRecords,
  getAllInteractions,
  getLastWatchedVideoId,
  getSettings,
  removeSilentDownloadedVideos,
  saveChannel,
  saveInteraction,
  saveLastWatchedVideoId,
  saveSettings,
  saveVideosMetadata,
} from './services/offlineDb';
import { getLanguageMeta } from './constants/languages';
import type {
  AudioLanguage,
  Channel,
  ChannelCategory,
  DownloadedVideoRecord,
  DownloadSettings,
  DownloadTask,
  ShortVideo,
  VideoComment,
  VideoInteraction,
} from './types/reels';
import { AddChannelModal } from './components/AddChannelModal';
import { ChannelsView } from './components/ChannelsView';
import { DownloadQuantityModal } from './components/DownloadQuantityModal';
import { DownloadsView } from './components/DownloadsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineLibraryView } from './components/OfflineLibraryView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { ReelPlayer } from './components/ReelPlayer';
import { SearchModal } from './components/SearchModal';

type NavTab = 'home' | 'channels' | 'downloads' | 'library' | 'profile';

type StudioChannelSummary = Omit<
  Channel,
  'addedAt' | 'updatedAt' | 'selectedQuantity' | 'selectedQuality'
>;

const HOME_CATEGORIES: Array<'All' | ChannelCategory> = [
  'All',
  'My Channel',
  'Study & Science',
  'Entertainment & Cartoons',
  'Music & Songs',
  'Tech & Engineering',
  'Nature & Earth',
  'Food & Culture',
];

function interleaveVideosAcrossChannels(videos: ShortVideo[]): ShortVideo[] {
  if (videos.length <= 1) return videos;
  const buckets = new Map<string, ShortVideo[]>();
  for (const v of videos) {
    const arr = buckets.get(v.channelId) || [];
    arr.push(v);
    buckets.set(v.channelId, arr);
  }
  const queues = Array.from(buckets.values());
  const result: ShortVideo[] = [];
  let round = 0;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (let q = 0; q < queues.length; q++) {
      const idx = (q + round) % queues.length;
      const item = queues[idx].shift();
      if (item) {
        result.push(item);
        remaining = true;
      }
    }
    round++;
  }
  return result;
}

function downloadedRecordToShort(
  rec: DownloadedVideoRecord,
  channelCategoryLookup?: Map<string, ChannelCategory | undefined>
): ShortVideo {
  const resolvedCategory: ChannelCategory =
    rec.category ||
    channelCategoryLookup?.get(rec.channelId) ||
    (rec.sourceType === 'direct' ? 'My Channel' : 'General');
  return {
    id: rec.videoId,
    channelId: rec.channelId,
    channelName: rec.channelName,
    channelHandle: rec.channelHandle,
    channelAvatarUrl: rec.channelAvatarUrl,
    category: resolvedCategory,
    indexInChannel: 0,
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
  };
}

function InfiniteReelsApp() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [studioCatalog, setStudioCatalog] = useState<StudioChannelSummary[]>([]);
  const [homeCategory, setHomeCategory] = useState<'All' | ChannelCategory>('All');
  const [settings, setSettings] = useState<DownloadSettings>(DEFAULT_SETTINGS);
  const [downloadedRecords, setDownloadedRecords] = useState<DownloadedVideoRecord[]>([]);
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [interactions, setInteractions] = useState<Record<string, VideoInteraction>>({});

  // Online paginated feed state
  const [onlineFeed, setOnlineFeed] = useState<ShortVideo[]>([]);
  const [customFeedOverride, setCustomFeedOverride] = useState<ShortVideo[] | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const channelPageMapRef = useRef<Record<string, number>>({});
  const channelHasMoreRef = useRef<Record<string, boolean>>({});

  // Modals & Navigation
  const [showAddChannel, setShowAddChannel] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [downloadModalChannel, setDownloadModalChannel] = useState<Channel | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const refreshLocalRecords = useCallback(async () => {
    const [ch, recs, ints] = await Promise.all([
      getAllChannels(),
      getAllDownloadedRecords(),
      getAllInteractions(),
    ]);
    setChannels(ch);
    setDownloadedRecords(recs);
    setInteractions(ints);
  }, []);

  // Load initial local offline DB & Studio starter channels
  useEffect(() => {
    let mounted = true;

    void (async () => {
      try {
        await removeSilentDownloadedVideos();
      } catch (err) {
        console.warn('Silent video cleanup skipped on boot:', err);
      }
      const [loadedSettings, loadedChannels, loadedRecs, loadedInts, lastWatched] =
        await Promise.all([
          getSettings(),
          getAllChannels(),
          getAllDownloadedRecords(),
          getAllInteractions(),
          getLastWatchedVideoId(),
        ]);

      if (!mounted) return;

      let initialChannels = loadedChannels;
      if (navigator.onLine) {
        try {
          const res = await fetch('/api/studio/channels');
          if (res.ok) {
            const data = (await res.json()) as { channels: StudioChannelSummary[] };
            setStudioCatalog(data.channels || []);
            const byId = new Map(data.channels.map((c) => [c.id, c]));

            // Enrich any matching Studio channels with latest categories, avatars, and features
            initialChannels = await Promise.all(
              initialChannels.map(async (ch) => {
                const fresh = byId.get(ch.id);
                if (fresh && (ch.category !== fresh.category || ch.avatarUrl !== fresh.avatarUrl)) {
                  const updated: Channel = {
                    ...ch,
                    name: fresh.name,
                    avatarUrl: fresh.avatarUrl,
                    bannerUrl: fresh.bannerUrl,
                    category: fresh.category,
                    featureHighlight: fresh.featureHighlight,
                    description: fresh.description,
                  };
                  await saveChannel(updated);
                  return updated;
                }
                return ch;
              })
            );

            // Seed flagship Study, Cartoon, and Music channels if library is empty or only has legacy uncategorized starters
            const legacyIds = new Set(['tokyo-drift-lens', 'alpine-flight-lab', 'modular-voltage']);
            const onlyLegacyDefaults =
              initialChannels.length > 0 &&
              initialChannels.every((c) => legacyIds.has(c.id)) &&
              loadedRecs.length === 0;

            if (initialChannels.length === 0 || onlyLegacyDefaults) {
              if (onlyLegacyDefaults) {
                for (const old of initialChannels) {
                  await deleteChannelAndVideos(old.id);
                }
              }
              const starters = data.channels.map((c, idx) => ({
                ...c,
                selectedQuantity: 10,
                selectedQuality: loadedSettings.defaultQuality,
                addedAt: Date.now() - idx * 1000,
                updatedAt: Date.now(),
              }));
              for (const c of starters) {
                await saveChannel(c);
              }
              initialChannels = starters;
            }
          }
        } catch {
          // offline on boot
        }
      }

      if (!mounted) return;
      setSettings(loadedSettings);
      setChannels(initialChannels);
      setDownloadedRecords(loadedRecs);
      setInteractions(loadedInts);

      await downloadEngine.init(loadedSettings);
      setTasks(downloadEngine.getTasks());

      if (lastWatched && loadedRecs.length > 0 && (loadedSettings.offlineMode || !navigator.onLine)) {
        const idx = loadedRecs.findIndex((r) => r.videoId === lastWatched);
        if (idx >= 0) setActiveIndex(idx);
      }
    })();

    const unsub = downloadEngine.subscribe((event) => {
      setTasks(downloadEngine.getTasks());
      if (event?.completedVideoId) {
        void getAllDownloadedRecords().then(setDownloadedRecords);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Firebase Auth listener & cloud sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && navigator.onLine) {
        void (async () => {
          try {
            await testConnection();
            if (u.emailVerified) {
              await syncUserProfileToFirestore(u);
            }
            const [cloudSettings, cloudChannels, cloudInteractions] = await Promise.all([
              fetchUserSettingsFromFirestore(u.uid),
              fetchUserChannelsFromFirestore(u.uid),
              fetchRecentInteractionsFromFirestore(u.uid),
            ]);
            if (cloudSettings) {
              const merged = { ...DEFAULT_SETTINGS, ...cloudSettings };
              setSettings(merged);
              await saveSettings(merged);
              downloadEngine.updateSettings(merged);
            }
            if (cloudChannels.length > 0) {
              const local = await getAllChannels();
              const localIds = new Set(local.map((c) => c.id));
              for (const cc of cloudChannels) {
                if (cc.id && !localIds.has(cc.id) && cc.name && cc.sourceUrl) {
                  await saveChannel({
                    id: cc.id,
                    name: cc.name,
                    handle: cc.handle || `@${cc.id}`,
                    sourceUrl: cc.sourceUrl,
                    sourceType: cc.sourceType || 'studio',
                    avatarUrl: cc.avatarUrl || '/icon.svg',
                    description: cc.description || '',
                    totalAvailableCount: cc.totalAvailableCount || 0,
                    selectedQuantity: cc.selectedQuantity || 10,
                    selectedQuality: cc.selectedQuality || '360p',
                    addedAt: Date.now(),
                    updatedAt: Date.now(),
                    supportsTranscoding: cc.sourceType === 'studio',
                    availableQualities:
                      cc.sourceType === 'studio'
                        ? ['144p', '240p', '360p', '480p', 'original']
                        : ['original'],
                  });
                }
              }
              setChannels(await getAllChannels());
            }
            if (cloudInteractions.length > 0) {
              const localInts = await getAllInteractions();
              for (const ci of cloudInteractions) {
                if (typeof ci.videoId === 'string' && !localInts[ci.videoId]) {
                  await saveInteraction({
                    videoId: ci.videoId,
                    channelId: String(ci.channelId || ''),
                    liked: Boolean(ci.liked),
                    favorited: Boolean(ci.favorited),
                    watchProgressSec: Number(ci.watchProgressSec || 0),
                    lastWatchedAt: Date.now(),
                  });
                }
              }
              setInteractions(await getAllInteractions());
            }
          } catch (err) {
            console.error('Cloud sync warning:', err);
          }
        })();
      }
    });
    return unsub;
  }, []);

  // Fetch paginated feed batches across all subscribed channels
  const fetchFeedBatch = useCallback(
    async (targetChannels: Channel[], reset = false) => {
      if (!isOnline || settings.offlineMode || targetChannels.length === 0) return;
      setIsLoadingMore(true);
      try {
        const batchLists: ShortVideo[][] = [];
        for (const ch of targetChannels) {
          if (ch.sourceType === 'direct') {
            channelHasMoreRef.current[ch.id] = false;
            continue;
          }
          const nextPage = reset ? 1 : (channelPageMapRef.current[ch.id] || 0) + 1;
          const canFetch = reset || channelHasMoreRef.current[ch.id] !== false;
          if (!canFetch) continue;

          const res = await fetch(
            `/api/channels/${encodeURIComponent(ch.id)}/videos?page=${nextPage}&limit=8`
          );
          if (!res.ok) continue;
          const data = (await res.json()) as { videos: ShortVideo[]; hasMore: boolean };
          channelPageMapRef.current[ch.id] = nextPage;
          channelHasMoreRef.current[ch.id] = data.hasMore;
          if (data.videos.length > 0) {
            batchLists.push(data.videos);
          }
        }

        // Also include user's locally uploaded channel videos in the online feed on reset
        if (reset) {
          const localUploaded = (await getAllDownloadedRecords())
            .filter((r) => r.sourceType === 'direct')
            .map((r) => downloadedRecordToShort(r));
          if (localUploaded.length > 0) {
            batchLists.unshift(localUploaded);
          }
        }

        const interleaved = interleaveVideosAcrossChannels(batchLists.flat());

        if (interleaved.length > 0) {
          downloadEngine.registerVideos(interleaved);
          await saveVideosMetadata(interleaved);
          setOnlineFeed((prev) => {
            if (reset) return interleaved;
            const seen = new Set(prev.map((v) => v.id));
            return [...prev, ...interleaved.filter((v) => !seen.has(v.id))];
          });
        }
      } finally {
        setIsLoadingMore(false);
      }
    },
    [isOnline, settings.offlineMode]
  );

  // Initial feed load when channels or online mode become ready
  useEffect(() => {
    if (channels.length > 0 && onlineFeed.length === 0 && isOnline && !settings.offlineMode) {
      void fetchFeedBatch(channels, true).then(async () => {
        const lastId = await getLastWatchedVideoId();
        if (lastId) {
          setOnlineFeed((curr) => {
            const idx = curr.findIndex((v) => v.id === lastId);
            if (idx >= 0) setActiveIndex(idx);
            return curr;
          });
        }
      });
    }
  }, [channels, onlineFeed.length, isOnline, settings.offlineMode, fetchFeedBatch]);

  const offlineOnly = settings.offlineMode || !isOnline;

  const channelCategoryMap = useMemo(() => {
    const map = new Map<string, ChannelCategory | undefined>();
    for (const c of channels) {
      map.set(c.id, c.category);
    }
    return map;
  }, [channels]);

  const displayedVideos: ShortVideo[] = useMemo(() => {
    const base = offlineOnly
      ? interleaveVideosAcrossChannels(
          downloadedRecords.map((r) => downloadedRecordToShort(r, channelCategoryMap))
        )
      : customFeedOverride
        ? customFeedOverride
        : onlineFeed;

    if (homeCategory === 'All' || customFeedOverride) {
      return base;
    }
    return base.filter((v) => v.category === homeCategory);
  }, [offlineOnly, downloadedRecords, channelCategoryMap, customFeedOverride, onlineFeed, homeCategory]);

  const handleSubscribeStudioChannel = async (base: StudioChannelSummary) => {
    const record: Channel = {
      ...base,
      selectedQuantity: Math.min(10, base.totalAvailableCount),
      selectedQuality: settings.defaultQuality,
      addedAt: Date.now(),
      updatedAt: Date.now(),
    };
    await handleAddChannel(record);
  };

  const handleSelectHomeCategory = async (cat: 'All' | ChannelCategory) => {
    setCustomFeedOverride(null);
    setHomeCategory(cat);
    setActiveIndex(0);
    if (cat === 'All' || offlineOnly) return;

    const hasVideosInCat = onlineFeed.some((v) => v.category === cat);
    if (!hasVideosInCat) {
      const studioMatch = studioCatalog.find((s) => s.category === cat);
      if (studioMatch) {
        const existing = channels.find((c) => c.id === studioMatch.id);
        if (existing) {
          await fetchFeedBatch([existing], false);
        } else {
          await handleSubscribeStudioChannel(studioMatch);
        }
      }
    }
  };

  const hasMoreOnline =
    !offlineOnly &&
    !customFeedOverride &&
    channels.some((c) => c.sourceType !== 'direct' && channelHasMoreRef.current[c.id] !== false);

  const downloadedIds = useMemo(
    () => new Set(downloadedRecords.map((r) => r.videoId)),
    [downloadedRecords]
  );

  const downloadedLanguages = useMemo(() => {
    const map = new Map<string, AudioLanguage | undefined>();
    for (const r of downloadedRecords) {
      map.set(r.videoId, r.language);
    }
    return map;
  }, [downloadedRecords]);

  const downloadedVersions = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of downloadedRecords) {
      map.set(r.videoId, r.downloadedAt);
    }
    return map;
  }, [downloadedRecords]);

  const downloadingIds = useMemo(
    () =>
      new Set(
        tasks
          .filter((t) => t.status === 'queued' || t.status === 'downloading' || t.status === 'verifying')
          .map((t) => t.videoId)
      ),
    [tasks]
  );

  const activeQueueCount = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'downloading' || t.status === 'verifying'
  ).length;

  const handleUpdateSettings = async (next: DownloadSettings) => {
    const turningOfflineOn = next.offlineMode && !settings.offlineMode;
    setSettings(next);
    await saveSettings(next);
    downloadEngine.updateSettings(next);
    if (user?.emailVerified) {
      void syncSettingsToFirestore(user.uid, next).catch((err) =>
        console.warn('Settings cloud sync deferred:', err)
      );
    }
    if (turningOfflineOn && navigator.onLine) {
      const activeVid = displayedVideos[activeIndex]?.id;
      const syncRes = await downloadEngine.syncOfflineRecordsToLanguage(
        downloadedRecords,
        next.preferredLanguage,
        true,
        activeVid
      );
      if (syncRes.queuedCount > 0) {
        const meta = getLanguageMeta(next.preferredLanguage);
        showToast(
          `Offline Mode enabled. Updating ${syncRes.queuedCount} offline video${
            syncRes.queuedCount > 1 ? 's' : ''
          } to ${meta.nativeLabel}...`
        );
      }
    }
  };

  const handleChangeGlobalLanguage = async (lang: AudioLanguage) => {
    setSettings((prev) => {
      const next = { ...prev, preferredLanguage: lang };
      void saveSettings(next);
      downloadEngine.updateSettings(next);
      if (user?.emailVerified) {
        void syncSettingsToFirestore(user.uid, next).catch((err) =>
          console.warn('Settings cloud sync deferred:', err)
        );
      }
      return next;
    });
    const meta = getLanguageMeta(lang);
    const mismatched = downloadedRecords.filter(
      (r) => r.sourceType === 'studio' && (r.language || 'en') !== lang
    );
    if (mismatched.length > 0 && navigator.onLine) {
      const activeVid = displayedVideos[activeIndex]?.id;
      const syncRes = await downloadEngine.syncOfflineRecordsToLanguage(
        downloadedRecords,
        lang,
        true,
        activeVid
      );
      if (syncRes.queuedCount > 0) {
        showToast(
          `Language set to ${meta.nativeLabel}. Updating ${syncRes.queuedCount} offline video${
            syncRes.queuedCount > 1 ? 's' : ''
          }...`
        );
        return;
      }
    }
    showToast(`Audio language set to ${meta.nativeLabel} (${meta.label}) for all videos.`);
  };

  const handleSyncVideoLanguage = async (video: ShortVideo, lang: AudioLanguage) => {
    const meta = getLanguageMeta(lang);
    if (!navigator.onLine) {
      showToast(`No internet connection. Reconnect to download ${meta.nativeLabel} audio.`);
      return;
    }
    const res = await downloadEngine.enqueueVideos([video], settings.defaultQuality, {
      targetLanguage: lang,
      allowWhileOfflineMode: true,
      priorityVideoId: video.id,
    });
    if (res.queuedCount > 0) {
      showToast(`Syncing "${video.title}" to ${meta.nativeLabel} for offline playback...`);
    } else if (res.message) {
      showToast(res.message);
    }
  };

  const handleSyncAllOfflineLanguage = async () => {
    const meta = getLanguageMeta(settings.preferredLanguage);
    if (!navigator.onLine) {
      showToast(`Connect to internet to update offline videos to ${meta.nativeLabel}.`);
      return;
    }
    const activeVid = displayedVideos[activeIndex]?.id;
    const res = await downloadEngine.syncOfflineRecordsToLanguage(
      downloadedRecords,
      settings.preferredLanguage,
      true,
      activeVid
    );
    if (res.queuedCount > 0) {
      showToast(`Updating ${res.queuedCount} offline videos to ${meta.nativeLabel}...`);
    } else {
      showToast(`All offline videos are already in ${meta.nativeLabel}.`);
    }
  };

  const handleLocalChannelUploaded = async (channel: Channel, newVideos: ShortVideo[]) => {
    await saveChannel(channel);
    channelHasMoreRef.current[channel.id] = false;
    await refreshLocalRecords();
    setOnlineFeed((prev) => {
      const seen = new Set(newVideos.map((v) => v.id));
      return interleaveVideosAcrossChannels([...newVideos, ...prev.filter((v) => !seen.has(v.id))]);
    });
    if (user?.emailVerified) {
      void syncChannelToFirestore(user.uid, channel).catch((err) =>
        console.warn('Channel cloud sync deferred:', err)
      );
    }
    showToast(`Uploaded ${newVideos.length} Shorts to "${channel.name}"!`);
  };

  const handleAddChannel = async (channel: Channel) => {
    await saveChannel(channel);
    const updated = await getAllChannels();
    setChannels(updated);
    channelPageMapRef.current[channel.id] = 0;
    channelHasMoreRef.current[channel.id] = channel.sourceType !== 'direct';
    await fetchFeedBatch([channel], false);
    if (user?.emailVerified) {
      void syncChannelToFirestore(user.uid, channel).catch((err) =>
        console.warn('Channel cloud sync deferred:', err)
      );
    }
    showToast(`Added ${channel.name} (${channel.totalAvailableCount.toLocaleString()} Shorts)`);

    if (settings.autoDownload) {
      const res = await downloadEngine.enqueueChannelQuantity(
        channel,
        channel.selectedQuantity,
        settings.defaultQuality
      );
      if (res.queuedCount > 0) {
        showToast(`Auto-queued ${res.queuedCount} Shorts from ${channel.name}`);
      }
    }
  };

  const handleConfirmBatchDownload = async (
    channel: Channel,
    quantity: number,
    quality: DownloadSettings['defaultQuality']
  ) => {
    const updatedChannel: Channel = {
      ...channel,
      selectedQuantity: quantity,
      selectedQuality: quality,
      updatedAt: Date.now(),
    };
    await saveChannel(updatedChannel);
    setChannels(await getAllChannels());
    if (user?.emailVerified) {
      void syncChannelToFirestore(user.uid, updatedChannel).catch((err) =>
        console.warn('Channel cloud sync deferred:', err)
      );
    }

    const res = await downloadEngine.enqueueChannelQuantity(updatedChannel, quantity, quality);
    if (res.queuedCount > 0) {
      showToast(`Queued ${res.queuedCount} Shorts from ${channel.name} at ${quality}`);
      setActiveTab('downloads');
    } else if (res.message) {
      showToast(res.message);
    }
  };

  const handleQuickDownloadSingle = async (video: ShortVideo) => {
    if (downloadedIds.has(video.id)) {
      showToast('Already downloaded locally for offline playback.');
      return;
    }
    if (offlineOnly) {
      showToast('Disable Offline Mode and connect to download new Shorts.');
      return;
    }
    const res = await downloadEngine.enqueueVideos([video], settings.defaultQuality);
    if (res.queuedCount > 0) {
      showToast(`Downloading "${video.title}" offline...`);
    }
  };

  const handleToggleLike = async (video: ShortVideo) => {
    const existing = interactions[video.id] || {
      videoId: video.id,
      channelId: video.channelId,
      liked: false,
      favorited: false,
      watchProgressSec: 0,
      lastWatchedAt: Date.now(),
    };
    const next: VideoInteraction = {
      ...existing,
      liked: !existing.liked,
      lastWatchedAt: Date.now(),
    };
    setInteractions((prev) => ({ ...prev, [video.id]: next }));
    await saveInteraction(next);
    if (user?.emailVerified) {
      void syncInteractionToFirestore(user.uid, next).catch((err) =>
        console.warn('Like cloud sync deferred:', err)
      );
    }
  };

  const handleToggleFavorite = async (video: ShortVideo) => {
    const existing = interactions[video.id] || {
      videoId: video.id,
      channelId: video.channelId,
      liked: false,
      favorited: false,
      watchProgressSec: 0,
      lastWatchedAt: Date.now(),
    };
    const next: VideoInteraction = {
      ...existing,
      favorited: !existing.favorited,
      lastWatchedAt: Date.now(),
    };
    setInteractions((prev) => ({ ...prev, [video.id]: next }));
    await saveInteraction(next);
    if (user?.emailVerified) {
      void syncInteractionToFirestore(user.uid, next).catch((err) =>
        console.warn('Favorite cloud sync deferred:', err)
      );
    }
  };

  const handleSaveProgress = useCallback(
    (video: ShortVideo, seconds: number) => {
      void saveLastWatchedVideoId(video.id);
      setInteractions((prev) => {
        const existing = prev[video.id] || {
          videoId: video.id,
          channelId: video.channelId,
          liked: false,
          favorited: false,
          watchProgressSec: 0,
          lastWatchedAt: Date.now(),
        };
        const next: VideoInteraction = {
          ...existing,
          watchProgressSec: seconds,
          lastWatchedAt: Date.now(),
        };
        void saveInteraction(next);
        return { ...prev, [video.id]: next };
      });
    },
    []
  );

  const handleRemoveChannel = async (channelId: string) => {
    downloadEngine.removeTasksForChannel(channelId);
    await deleteChannelAndVideos(channelId);
    await refreshLocalRecords();
    setOnlineFeed((prev) => prev.filter((v) => v.channelId !== channelId));
    if (user?.emailVerified) {
      void removeChannelFromFirestore(user.uid, channelId).catch((err) =>
        console.warn('Channel removal sync deferred:', err)
      );
    }
    showToast('Channel and its offline videos removed.');
  };

  const handleDownloadAllChannels = async () => {
    let totalQueued = 0;
    for (const ch of channels) {
      const qty = ch.selectedQuantity > 0 ? ch.selectedQuantity : Math.min(10, ch.totalAvailableCount);
      const q = ch.selectedQuality || settings.defaultQuality;
      const res = await downloadEngine.enqueueChannelQuantity(ch, qty, q);
      totalQueued += res.queuedCount;
    }
    if (totalQueued > 0) {
      showToast(`Queued ${totalQueued} Shorts across ${channels.length} channels.`);
      setActiveTab('downloads');
    } else {
      showToast('All eligible channel videos are already downloaded or queued.');
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Compact Top Bar (< 54px, obeying 15% mobile sticky cap) */}
      <header className="z-40 flex h-13 shrink-0 items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-950/90 px-4 backdrop-blur-md md:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setCustomFeedOverride(null);
              setHomeCategory('All');
              setActiveTab('home');
            }}
            className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            INFINITE REELS
          </button>
          {customFeedOverride && activeTab === 'home' && (
            <button
              type="button"
              onClick={() => {
                setCustomFeedOverride(null);
                setActiveIndex(0);
              }}
              className="text-xs font-medium text-rose-400 hover:text-rose-300 whitespace-nowrap"
            >
              Back to Main Feed
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {offlineOnly && (
            <button
              type="button"
              onClick={() => {
                if (isOnline && settings.offlineMode) {
                  void handleUpdateSettings({ ...settings, offlineMode: false });
                } else {
                  setActiveTab('library');
                }
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-300 whitespace-nowrap"
            >
              <WifiOff className="h-3.5 w-3.5" />
              Offline
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Search Shorts"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowAddChannel(true)}
            aria-label="Add Channel"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-500 px-3 text-xs font-semibold text-white hover:bg-rose-600 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Add Channel</span>
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      <main className="relative flex-1 overflow-y-auto bg-zinc-950">
        {activeTab === 'home' && (
          <div className="flex h-full flex-col">
            {!customFeedOverride && (
              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-zinc-900 bg-zinc-950/90 px-3 py-1.5 reels-scroll md:justify-center">
                {HOME_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => void handleSelectHomeCategory(cat)}
                    className={`min-h-[30px] shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      homeCategory === cat
                        ? 'bg-rose-500 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
            <div className="relative flex-1 min-h-0">
              <ReelPlayer
                videos={displayedVideos}
                activeIndex={Math.min(activeIndex, Math.max(0, displayedVideos.length - 1))}
                onActiveIndexChange={(idx) => {
                  setActiveIndex(idx);
                  if (displayedVideos[idx]) {
                    void saveLastWatchedVideoId(displayedVideos[idx].id);
                  }
                }}
                onLoadMore={() => void fetchFeedBatch(channels, false)}
                hasMore={hasMoreOnline}
                isLoadingMore={isLoadingMore}
                offlineOnly={offlineOnly}
                preferredLanguage={settings.preferredLanguage}
                onChangeLanguage={(lang) => void handleChangeGlobalLanguage(lang)}
                downloadedIds={downloadedIds}
                downloadedLanguages={downloadedLanguages}
                downloadedVersions={downloadedVersions}
                downloadingIds={downloadingIds}
                interactions={interactions}
                onToggleLike={(v) => void handleToggleLike(v)}
                onToggleFavorite={(v) => void handleToggleFavorite(v)}
                onSaveProgress={handleSaveProgress}
                onQuickDownload={(v) => void handleQuickDownloadSingle(v)}
                onSyncVideoLanguage={(v, lang) => void handleSyncVideoLanguage(v, lang)}
                onOpenChannel={(cid) => {
                  setSelectedChannelId(cid);
                  setActiveTab('channels');
                }}
                userDisplayName={user?.displayName || 'You'}
                onSyncComment={(comment: VideoComment) => {
                  if (user?.emailVerified) {
                    void syncCommentToFirestore(user.uid, comment).catch((err) =>
                      console.warn('Comment cloud sync deferred:', err)
                    );
                  }
                }}
              />
            </div>
          </div>
        )}

        {activeTab === 'channels' && (
          <ChannelsView
            channels={channels}
            studioCatalog={studioCatalog}
            selectedChannelId={selectedChannelId}
            onSelectChannel={setSelectedChannelId}
            downloadedRecords={downloadedRecords}
            tasks={tasks}
            isOnline={isOnline}
            offlineMode={settings.offlineMode}
            onOpenAddChannel={() => setShowAddChannel(true)}
            onSubscribeStudioChannel={handleSubscribeStudioChannel}
            onOpenDownloadModal={(ch) => setDownloadModalChannel(ch)}
            onQuickDownloadFull={(ch) =>
              void handleConfirmBatchDownload(ch, ch.totalAvailableCount, ch.selectedQuality || settings.defaultQuality)
            }
            onRemoveChannel={handleRemoveChannel}
            onPlayChannelVideo={(videos, startIndex) => {
              downloadEngine.registerVideos(videos);
              setCustomFeedOverride(videos);
              setActiveIndex(startIndex);
              setActiveTab('home');
            }}
          />
        )}

        {activeTab === 'downloads' && (
          <DownloadsView
            tasks={tasks}
            onPauseTask={(id) => void downloadEngine.pauseTask(id)}
            onResumeTask={(id) => void downloadEngine.resumeTask(id)}
            onCancelTask={(id) => void downloadEngine.cancelTask(id)}
            onPauseAll={() => void downloadEngine.pauseAll()}
            onResumeAll={() => void downloadEngine.resumeAll()}
            onCancelAll={() => void downloadEngine.cancelAll()}
            onClearCompleted={() => void downloadEngine.clearCompleted()}
          />
        )}

        {activeTab === 'library' && (
          <OfflineLibraryView
            downloadedRecords={downloadedRecords}
            interactions={interactions}
            maxStorageMb={settings.maxStorageMb}
            preferredLanguage={settings.preferredLanguage}
            onSyncAllToLanguage={handleSyncAllOfflineLanguage}
            onRefreshLibrary={refreshLocalRecords}
            onPlayOfflineVideo={(records, startIndex) => {
              setCustomFeedOverride(records.map((r) => downloadedRecordToShort(r, channelCategoryMap)));
              setActiveIndex(startIndex);
              setActiveTab('home');
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileSettingsView
            user={user}
            authReady={authReady}
            onSignIn={async () => {
              await signInWithGoogle();
            }}
            onSignOut={async () => {
              await signOutUser();
            }}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onChangeLanguage={handleChangeGlobalLanguage}
            channels={channels}
            tasks={tasks}
            onDownloadAllChannels={handleDownloadAllChannels}
          />
        )}
      </main>

      {/* Bottom Navigation Bar (5 Tabs: Home, Channels, Downloads, Library, Profile) */}
      <nav
        aria-label="Primary Navigation"
        className="z-40 grid h-15 shrink-0 grid-cols-5 items-center border-t border-zinc-800/80 bg-zinc-950/95 pb-safe backdrop-blur-md"
      >
        {(
          [
            { id: 'home', label: 'Home', Icon: Home },
            { id: 'channels', label: 'Channels', Icon: Tv },
            { id: 'downloads', label: 'Downloads', Icon: Download },
            { id: 'library', label: 'Library', Icon: FolderDown },
            { id: 'profile', label: 'Profile', Icon: UserIcon },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id !== 'channels') setSelectedChannelId(null);
                setActiveTab(id);
              }}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-rose-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="relative">
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                {id === 'downloads' && activeQueueCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono-tabular text-[10px] font-bold text-white">
                    {activeQueueCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <AddChannelModal
        isOpen={showAddChannel}
        onClose={() => setShowAddChannel(false)}
        existingChannelIds={new Set(channels.map((c) => c.id))}
        existingChannels={channels}
        defaultQuality={settings.defaultQuality}
        preferredLanguage={settings.preferredLanguage}
        onAddChannel={handleAddChannel}
        onOpenDownloadModal={(ch) => setDownloadModalChannel(ch)}
        onLocalChannelUploaded={handleLocalChannelUploaded}
      />

      <DownloadQuantityModal
        channel={downloadModalChannel}
        defaultQuality={settings.defaultQuality}
        preferredLanguage={settings.preferredLanguage}
        maxStorageMb={settings.maxStorageMb}
        onClose={() => setDownloadModalChannel(null)}
        onConfirm={handleConfirmBatchDownload}
      />

      <SearchModal
        isOpen={showSearch}
        onClose={() => setShowSearch(false)}
        videos={displayedVideos}
        downloadedIds={downloadedIds}
        onSelectVideo={(idx) => {
          setActiveIndex(idx);
          setActiveTab('home');
        }}
      />

      {toastMsg && (
        <div className="fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-zinc-700 bg-zinc-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InfiniteReelsApp />
    </ErrorBoundary>
  );
}
