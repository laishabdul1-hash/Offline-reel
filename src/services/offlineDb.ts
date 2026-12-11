import type {
  Channel,
  DownloadedVideoRecord,
  DownloadSettings,
  DownloadTask,
  ShortVideo,
  StorageBreakdown,
  VideoComment,
  VideoInteraction,
} from '../types/reels';

const DB_NAME = 'infinite_reels_offline_v1';
const DB_VERSION = 2;

const STORES = {
  CHANNELS: 'channels',
  VIDEO_META: 'video_meta',
  VIDEO_BLOBS: 'video_blobs',
  DOWNLOADED_RECORDS: 'downloaded_records',
  THUMB_BLOBS: 'thumb_blobs',
  DOWNLOAD_TASKS: 'download_tasks',
  INTERACTIONS: 'interactions',
  COMMENTS: 'comments',
  KV: 'kv',
} as const;

export const DEFAULT_SETTINGS: DownloadSettings = {
  autoDownload: false,
  downloadAllChannels: false,
  autoDownloadNewVideos: false,
  wifiOnly: true,
  allowMobileData: false,
  maxStorageMb: 4096,
  defaultQuality: '360p',
  preferredLanguage: 'en',
  lowDataMode: false,
  maxSimultaneousDownloads: 3,
  autoRetry: true,
  pauseOnLowBattery: true,
  pauseOnLowStorage: true,
  offlineMode: false,
};

interface StoredBlobEntry {
  videoId: string;
  record?: DownloadedVideoRecord;
  blob: Blob;
}

interface StoredThumbEntry {
  url: string;
  blob: Blob;
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.CHANNELS)) {
        db.createObjectStore(STORES.CHANNELS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.VIDEO_META)) {
        const store = db.createObjectStore(STORES.VIDEO_META, { keyPath: 'id' });
        store.createIndex('channelId', 'channelId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.VIDEO_BLOBS)) {
        db.createObjectStore(STORES.VIDEO_BLOBS, { keyPath: 'videoId' });
      }
      if (!db.objectStoreNames.contains(STORES.DOWNLOADED_RECORDS)) {
        const recStore = db.createObjectStore(STORES.DOWNLOADED_RECORDS, { keyPath: 'videoId' });
        recStore.createIndex('channelId', 'channelId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.THUMB_BLOBS)) {
        db.createObjectStore(STORES.THUMB_BLOBS, { keyPath: 'url' });
      }
      if (!db.objectStoreNames.contains(STORES.DOWNLOAD_TASKS)) {
        const store = db.createObjectStore(STORES.DOWNLOAD_TASKS, { keyPath: 'id' });
        store.createIndex('videoId', 'videoId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.INTERACTIONS)) {
        db.createObjectStore(STORES.INTERACTIONS, { keyPath: 'videoId' });
      }
      if (!db.objectStoreNames.contains(STORES.COMMENTS)) {
        const store = db.createObjectStore(STORES.COMMENTS, { keyPath: 'id' });
        store.createIndex('videoId', 'videoId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.KV)) {
        db.createObjectStore(STORES.KV, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      const database = req.result;
      database.onclose = () => {
        dbPromise = null;
      };
      database.onversionchange = () => {
        database.close();
        dbPromise = null;
      };
      resolve(database);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Channels
export async function getAllChannels(): Promise<Channel[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.CHANNELS, 'readonly');
  const rows = await idbReq<Channel[]>(tx.objectStore(STORES.CHANNELS).getAll());
  return rows.sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveChannel(channel: Channel): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.CHANNELS, 'readwrite');
  tx.objectStore(STORES.CHANNELS).put(channel);
  await idbTxDone(tx);
}

export async function deleteChannelRecord(channelId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.CHANNELS, 'readwrite');
  tx.objectStore(STORES.CHANNELS).delete(channelId);
  await idbTxDone(tx);
}

// Cached Video Metadata
export async function saveVideosMetadata(videos: ShortVideo[]): Promise<void> {
  if (videos.length === 0) return;
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.VIDEO_META, 'readwrite');
  const store = tx.objectStore(STORES.VIDEO_META);
  for (const v of videos) {
    store.put(v);
  }
  await idbTxDone(tx);
}

export async function getCachedVideosForChannel(channelId: string): Promise<ShortVideo[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.VIDEO_META, 'readonly');
  const idx = tx.objectStore(STORES.VIDEO_META).index('channelId');
  const rows = await idbReq<ShortVideo[]>(idx.getAll(channelId));
  return rows.sort((a, b) => a.indexInChannel - b.indexInChannel);
}

// Offline Video Blobs (Heavy Blobs isolated from lightweight metadata records!)
export async function saveDownloadedVideoBlob(
  record: DownloadedVideoRecord,
  blob: Blob
): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction([STORES.VIDEO_BLOBS, STORES.DOWNLOADED_RECORDS], 'readwrite');
  tx.objectStore(STORES.VIDEO_BLOBS).put({ videoId: record.videoId, blob } satisfies StoredBlobEntry);
  tx.objectStore(STORES.DOWNLOADED_RECORDS).put(record);
  await idbTxDone(tx);
}

export async function getDownloadedVideoBlob(videoId: string): Promise<Blob | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.VIDEO_BLOBS, 'readonly');
  const entry = await idbReq<StoredBlobEntry | undefined>(
    tx.objectStore(STORES.VIDEO_BLOBS).get(videoId)
  );
  return entry?.blob ?? null;
}

export async function getAllDownloadedRecords(): Promise<DownloadedVideoRecord[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.DOWNLOADED_RECORDS, 'readonly');
  const records = await idbReq<DownloadedVideoRecord[]>(
    tx.objectStore(STORES.DOWNLOADED_RECORDS).getAll()
  );

  if (records.length > 0) {
    return records.sort((a, b) => b.downloadedAt - a.downloadedAt);
  }

  // One-time seamless backfill if upgraded from v1 where record lived inside VIDEO_BLOBS
  const v1Tx = db.transaction([STORES.VIDEO_BLOBS, STORES.DOWNLOADED_RECORDS], 'readwrite');
  const v1Entries = await idbReq<StoredBlobEntry[]>(v1Tx.objectStore(STORES.VIDEO_BLOBS).getAll());
  const migrated: DownloadedVideoRecord[] = [];
  for (const entry of v1Entries) {
    if (entry.record) {
      v1Tx.objectStore(STORES.DOWNLOADED_RECORDS).put(entry.record);
      migrated.push(entry.record);
    }
  }
  await idbTxDone(v1Tx);
  return migrated.sort((a, b) => b.downloadedAt - a.downloadedAt);
}

export async function deleteDownloadedVideo(videoId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(
    [STORES.VIDEO_BLOBS, STORES.DOWNLOADED_RECORDS, STORES.DOWNLOAD_TASKS],
    'readwrite'
  );
  tx.objectStore(STORES.VIDEO_BLOBS).delete(videoId);
  tx.objectStore(STORES.DOWNLOADED_RECORDS).delete(videoId);
  const taskStore = tx.objectStore(STORES.DOWNLOAD_TASKS);
  const tasks = await idbReq<DownloadTask[]>(taskStore.getAll());
  for (const t of tasks) {
    if (t.videoId === videoId) {
      taskStore.delete(t.id);
    }
  }
  await idbTxDone(tx);
}

export async function deleteChannelAndVideos(channelId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(
    [
      STORES.CHANNELS,
      STORES.VIDEO_META,
      STORES.VIDEO_BLOBS,
      STORES.DOWNLOADED_RECORDS,
      STORES.DOWNLOAD_TASKS,
    ],
    'readwrite'
  );
  tx.objectStore(STORES.CHANNELS).delete(channelId);

  const metaStore = tx.objectStore(STORES.VIDEO_META);
  const recStore = tx.objectStore(STORES.DOWNLOADED_RECORDS);
  const blobStore = tx.objectStore(STORES.VIDEO_BLOBS);
  const taskStore = tx.objectStore(STORES.DOWNLOAD_TASKS);

  const [allMeta, allRecs, allTasks] = await Promise.all([
    idbReq<ShortVideo[]>(metaStore.getAll()),
    idbReq<DownloadedVideoRecord[]>(recStore.getAll()),
    idbReq<DownloadTask[]>(taskStore.getAll()),
  ]);

  for (const m of allMeta) {
    if (m.channelId === channelId) metaStore.delete(m.id);
  }
  for (const r of allRecs) {
    if (r.channelId === channelId) {
      recStore.delete(r.videoId);
      blobStore.delete(r.videoId);
    }
  }
  for (const t of allTasks) {
    if (t.channelId === channelId) taskStore.delete(t.id);
  }

  await idbTxDone(tx);
}

// Thumbnail Caching
export async function cacheThumbnailFromUrl(url: string): Promise<void> {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return;
  try {
    const existing = await getCachedThumbnailBlob(url);
    if (existing) return;
    const res = await fetch(url);
    if (!res.ok) return;
    const blob = await res.blob();
    const db = await openOfflineDb();
    const tx = db.transaction(STORES.THUMB_BLOBS, 'readwrite');
    tx.objectStore(STORES.THUMB_BLOBS).put({ url, blob, cachedAt: Date.now() } satisfies StoredThumbEntry);
    await idbTxDone(tx);
  } catch {
    // ignore offline thumbnail fetch failures
  }
}

export async function getCachedThumbnailBlob(url: string): Promise<Blob | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.THUMB_BLOBS, 'readonly');
  const entry = await idbReq<StoredThumbEntry | undefined>(
    tx.objectStore(STORES.THUMB_BLOBS).get(url)
  );
  return entry?.blob ?? null;
}

export async function clearThumbnailCache(): Promise<number> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.THUMB_BLOBS, 'readwrite');
  const entries = await idbReq<StoredThumbEntry[]>(tx.objectStore(STORES.THUMB_BLOBS).getAll());
  const freed = entries.reduce((sum, e) => sum + e.blob.size, 0);
  tx.objectStore(STORES.THUMB_BLOBS).clear();
  await idbTxDone(tx);
  return freed;
}

export async function removeDuplicateVideoBlobs(): Promise<{ removedCount: number; freedBytes: number }> {
  const db = await openOfflineDb();
  const tx = db.transaction([STORES.DOWNLOADED_RECORDS, STORES.VIDEO_BLOBS], 'readwrite');
  const recStore = tx.objectStore(STORES.DOWNLOADED_RECORDS);
  const blobStore = tx.objectStore(STORES.VIDEO_BLOBS);
  const records = await idbReq<DownloadedVideoRecord[]>(recStore.getAll());
  const seenHashes = new Set<string>();
  let removedCount = 0;
  let freedBytes = 0;
  for (const r of records) {
    const key = `${r.channelId}::${r.title}::${r.sha256}`;
    if (seenHashes.has(key)) {
      recStore.delete(r.videoId);
      blobStore.delete(r.videoId);
      removedCount++;
      freedBytes += r.fileSizeBytes;
    } else {
      seenHashes.add(key);
    }
  }
  await idbTxDone(tx);
  return { removedCount, freedBytes };
}

export async function hasContainerAudioTrack(blob: Blob): Promise<boolean> {
  if (blob.size < 2048) return false;
  try {
    const sliceLen = 262144;
    const headBuf = await blob.slice(0, Math.min(blob.size, sliceLen)).arrayBuffer();
    const tailStart = Math.max(sliceLen, blob.size - sliceLen);
    const tailBuf =
      tailStart < blob.size
        ? await blob.slice(tailStart, blob.size).arrayBuffer()
        : new ArrayBuffer(0);
    const decoder = new TextDecoder('latin1');
    const text = decoder.decode(headBuf) + decoder.decode(tailBuf);

    // WebM / Matroska audio codec IDs
    if (text.includes('A_OPUS') || text.includes('A_VORBIS') || text.includes('A_AAC')) {
      return true;
    }
    // MP4 / MOV 'moov' present -> require audio handler/codec marker ('soun' or 'mp4a' / 'Opus' / 'ac-3' / 'mp3 ')
    if (text.includes('moov')) {
      if (
        text.includes('soun') ||
        text.includes('mp4a') ||
        text.includes('Opus') ||
        text.includes('ac-3') ||
        text.includes('ec-3') ||
        text.includes('.mp3')
      ) {
        return true;
      }
      if (text.includes('vide')) {
        return false;
      }
    }
    // If moov couldn't be inspected within head+tail on a large/unusual file, preserve it safely
    return true;
  } catch {
    return true;
  }
}

export async function removeSilentDownloadedVideos(): Promise<{
  removedCount: number;
  freedBytes: number;
}> {
  const db = await openOfflineDb();
  const recordsTx = db.transaction(STORES.DOWNLOADED_RECORDS, 'readonly');
  const records = await idbReq<DownloadedVideoRecord[]>(
    recordsTx.objectStore(STORES.DOWNLOADED_RECORDS).getAll()
  );
  await idbTxDone(recordsTx);

  if (records.length === 0) {
    return { removedCount: 0, freedBytes: 0 };
  }

  const toDelete: Array<{ videoId: string; bytes: number }> = [];
  const CHUNK_SIZE = 20;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    // Read all blobs for this chunk inside one IDB transaction WITHOUT awaiting non-IDB work
    const blobTx = db.transaction(STORES.VIDEO_BLOBS, 'readonly');
    const blobStore = blobTx.objectStore(STORES.VIDEO_BLOBS);
    const entries = await Promise.all(
      chunk.map((r) => idbReq<StoredBlobEntry | undefined>(blobStore.get(r.videoId)))
    );
    await idbTxDone(blobTx);

    // Inspect each blob outside the IDB transaction
    for (let j = 0; j < chunk.length; j++) {
      const r = chunk[j];
      const entry = entries[j];
      if (!entry?.blob) {
        toDelete.push({ videoId: r.videoId, bytes: r.fileSizeBytes || 0 });
        continue;
      }
      const hasAudio = await hasContainerAudioTrack(entry.blob);
      if (!hasAudio) {
        toDelete.push({ videoId: r.videoId, bytes: entry.blob.size || r.fileSizeBytes || 0 });
      }
    }
  }

  if (toDelete.length === 0) {
    return { removedCount: 0, freedBytes: 0 };
  }

  const writeTx = db.transaction(
    [STORES.DOWNLOADED_RECORDS, STORES.VIDEO_BLOBS, STORES.DOWNLOAD_TASKS],
    'readwrite'
  );
  const recStore = writeTx.objectStore(STORES.DOWNLOADED_RECORDS);
  const blobStore = writeTx.objectStore(STORES.VIDEO_BLOBS);
  const taskStore = writeTx.objectStore(STORES.DOWNLOAD_TASKS);
  const tasks = await idbReq<DownloadTask[]>(taskStore.getAll());
  const delSet = new Set(toDelete.map((d) => d.videoId));
  let freedBytes = 0;
  for (const d of toDelete) {
    recStore.delete(d.videoId);
    blobStore.delete(d.videoId);
    freedBytes += d.bytes;
  }
  for (const t of tasks) {
    if (delSet.has(t.videoId)) {
      taskStore.delete(t.id);
    }
  }
  await idbTxDone(writeTx);
  return { removedCount: toDelete.length, freedBytes };
}

// Download Tasks Queue
export async function getAllDownloadTasks(): Promise<DownloadTask[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.DOWNLOAD_TASKS, 'readonly');
  const rows = await idbReq<DownloadTask[]>(tx.objectStore(STORES.DOWNLOAD_TASKS).getAll());
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveDownloadTask(task: DownloadTask): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.DOWNLOAD_TASKS, 'readwrite');
  tx.objectStore(STORES.DOWNLOAD_TASKS).put(task);
  await idbTxDone(tx);
}

export async function saveDownloadTasksBatch(tasks: DownloadTask[]): Promise<void> {
  if (tasks.length === 0) return;
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.DOWNLOAD_TASKS, 'readwrite');
  const store = tx.objectStore(STORES.DOWNLOAD_TASKS);
  for (const task of tasks) {
    store.put(task);
  }
  await idbTxDone(tx);
}

export async function deleteDownloadTask(taskId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.DOWNLOAD_TASKS, 'readwrite');
  tx.objectStore(STORES.DOWNLOAD_TASKS).delete(taskId);
  await idbTxDone(tx);
}

// Interactions & Watch History
export async function getAllInteractions(): Promise<Record<string, VideoInteraction>> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.INTERACTIONS, 'readonly');
  const rows = await idbReq<VideoInteraction[]>(tx.objectStore(STORES.INTERACTIONS).getAll());
  const map: Record<string, VideoInteraction> = {};
  for (const r of rows) {
    map[r.videoId] = r;
  }
  return map;
}

export async function saveInteraction(interaction: VideoInteraction): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.INTERACTIONS, 'readwrite');
  tx.objectStore(STORES.INTERACTIONS).put(interaction);
  await idbTxDone(tx);
}

// Comments
export async function getCommentsForVideo(videoId: string): Promise<VideoComment[]> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.COMMENTS, 'readonly');
  const idx = tx.objectStore(STORES.COMMENTS).index('videoId');
  const rows = await idbReq<VideoComment[]>(idx.getAll(videoId));
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveComment(comment: VideoComment): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.COMMENTS, 'readwrite');
  tx.objectStore(STORES.COMMENTS).put(comment);
  await idbTxDone(tx);
}

// Settings & KV
export async function getSettings(): Promise<DownloadSettings> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.KV, 'readonly');
  const row = await idbReq<{ key: string; value: DownloadSettings } | undefined>(
    tx.objectStore(STORES.KV).get('settings')
  );
  return { ...DEFAULT_SETTINGS, ...(row?.value || {}) };
}

export async function saveSettings(settings: DownloadSettings): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.KV, 'readwrite');
  tx.objectStore(STORES.KV).put({ key: 'settings', value: settings });
  await idbTxDone(tx);
}

export async function getLastWatchedVideoId(): Promise<string | null> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.KV, 'readonly');
  const row = await idbReq<{ key: string; value: string } | undefined>(
    tx.objectStore(STORES.KV).get('last_watched_video_id')
  );
  return row?.value ?? null;
}

export async function saveLastWatchedVideoId(videoId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(STORES.KV, 'readwrite');
  tx.objectStore(STORES.KV).put({ key: 'last_watched_video_id', value: videoId });
  await idbTxDone(tx);
}

// Storage Telemetry (reads lightweight records instead of heavy Blobs!)
export async function getStorageBreakdown(): Promise<StorageBreakdown> {
  const db = await openOfflineDb();
  const tx = db.transaction(
    [STORES.DOWNLOADED_RECORDS, STORES.THUMB_BLOBS, STORES.VIDEO_META],
    'readonly'
  );
  const [records, thumbs, metas] = await Promise.all([
    idbReq<DownloadedVideoRecord[]>(tx.objectStore(STORES.DOWNLOADED_RECORDS).getAll()),
    idbReq<StoredThumbEntry[]>(tx.objectStore(STORES.THUMB_BLOBS).getAll()),
    idbReq<ShortVideo[]>(tx.objectStore(STORES.VIDEO_META).getAll()),
  ]);
  await idbTxDone(tx);

  let videoBytes = 0;
  const channelMap = new Map<
    string,
    { channelId: string; channelName: string; videoCount: number; bytes: number }
  >();

  for (const r of records) {
    const size = r.fileSizeBytes || 0;
    videoBytes += size;
    const prev = channelMap.get(r.channelId) || {
      channelId: r.channelId,
      channelName: r.channelName,
      videoCount: 0,
      bytes: 0,
    };
    prev.videoCount += 1;
    prev.bytes += size;
    channelMap.set(r.channelId, prev);
  }

  const thumbnailBytes = thumbs.reduce((s, t) => s + t.blob.size, 0);
  const cacheBytes = metas.length * 1024;

  let deviceAvailableBytes: number | null = null;
  let deviceQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && typeof est.usage === 'number') {
        deviceQuotaBytes = est.quota;
        deviceAvailableBytes = Math.max(0, est.quota - est.usage);
      }
    } catch {
      // ignore
    }
  }

  return {
    totalAppBytes: videoBytes + thumbnailBytes + cacheBytes,
    videoBytes,
    thumbnailBytes,
    cacheBytes,
    deviceAvailableBytes,
    deviceQuotaBytes,
    byChannel: Array.from(channelMap.values()).sort((a, b) => b.bytes - a.bytes),
  };
}
