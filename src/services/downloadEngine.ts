import type {
  AudioLanguage,
  Channel,
  DownloadedVideoRecord,
  DownloadSettings,
  DownloadTask,
  ShortVideo,
  VideoQuality,
} from '../types/reels';
import { getLanguageMeta, isValidAudioLanguage, withLanguageQuery } from '../constants/languages';
import {
  cacheThumbnailFromUrl,
  deleteDownloadTask,
  getAllDownloadedRecords,
  getAllDownloadTasks,
  getStorageBreakdown,
  hasContainerAudioTrack,
  saveDownloadTask,
  saveDownloadTasksBatch,
  saveDownloadedVideoBlob,
  saveVideosMetadata,
} from './offlineDb';

function getUrlLanguage(url: string): AudioLanguage {
  const match = /[?&]lang=([a-z]{2})\b/i.exec(url);
  if (match && isValidAudioLanguage(match[1].toLowerCase())) {
    return match[1].toLowerCase() as AudioLanguage;
  }
  return 'en';
}

type Listener = (event?: { completedVideoId?: string }) => void;

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `len-${buffer.byteLength}`;
}

function isValidVideoContainerHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // MP4 / MOV 'ftyp' at offset 4
  const isFtyp = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  // WebM / Matroska EBML header 0x1A 0x45 0xDF 0xA3
  const isWebm = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  return isFtyp || isWebm;
}

class HighSpeedDownloadEngine {
  private tasks: Map<string, DownloadTask> = new Map();
  private partialChunks: Map<string, Uint8Array[]> = new Map();
  private controllers: Map<string, AbortController> = new Map();
  private listeners: Set<Listener> = new Set();
  private settings: DownloadSettings | null = null;
  private videoMetaById: Map<string, ShortVideo> = new Map();
  private initialized = false;
  private runningCount = 0;
  private bypassOfflineModeOnce = false;

  async init(settings: DownloadSettings): Promise<void> {
    this.settings = settings;
    if (this.initialized) return;
    this.initialized = true;
    const saved = await getAllDownloadTasks();
    const toPause: DownloadTask[] = [];
    for (const task of saved) {
      // Any task that was 'downloading' or 'verifying' when tab closed resets cleanly to 'paused' so user can resume
      if (task.status === 'downloading' || task.status === 'verifying') {
        task.status = 'paused';
        task.speedBytesPerSec = 0;
        toPause.push(task);
      }
      this.tasks.set(task.id, task);
    }
    if (toPause.length > 0) {
      await saveDownloadTasksBatch(toPause);
    }
    this.notify();
    void this.pumpQueue();
  }

  updateSettings(settings: DownloadSettings): void {
    this.settings = settings;
    void this.pumpQueue();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(event?: { completedVideoId?: string }): void {
    for (const fn of this.listeners) fn(event);
  }

  getTasks(): DownloadTask[] {
    return Array.from(this.tasks.values()).sort((a, b) => a.createdAt - b.createdAt);
  }

  registerVideos(videos: ShortVideo[]): void {
    for (const v of videos) {
      this.videoMetaById.set(v.id, v);
    }
  }

  private resolveEffectiveQuality(video: ShortVideo, requested: VideoQuality): {
    quality: VideoQuality;
    url: string;
    note?: string;
  } {
    const lowDataTarget: VideoQuality = this.settings?.lowDataMode
      ? video.availableQualities.includes('240p')
        ? '240p'
        : video.availableQualities.includes('144p')
          ? '144p'
          : requested
      : requested;

    if (video.downloadUrls[lowDataTarget]) {
      return { quality: lowDataTarget, url: video.downloadUrls[lowDataTarget]! };
    }

    // Never claim an external source was converted if transcoding is unavailable
    const fallbackOrder: VideoQuality[] = ['360p', '480p', '240p', '144p', 'original'];
    for (const q of fallbackOrder) {
      if (video.downloadUrls[q]) {
        return {
          quality: q,
          url: video.downloadUrls[q]!,
          note: `Source provides ${q} only (no client transcode)`,
        };
      }
    }
    return { quality: 'original', url: video.streamUrl, note: 'Original source stream' };
  }

  async enqueueChannelQuantity(
    channel: Channel,
    quantity: number,
    requestedQuality: VideoQuality,
    onProgressFetch?: (fetched: number, total: number) => void
  ): Promise<{ queuedCount: number; skippedDuplicates: number; message?: string }> {
    const targetCount = Math.min(quantity, channel.totalAvailableCount);
    if (targetCount <= 0) {
      return { queuedCount: 0, skippedDuplicates: 0, message: 'No videos available to queue.' };
    }

    // Fetch paginated shorts from backend in pages of 50 until we have targetCount
    const collected: ShortVideo[] = [];
    let page = 1;
    while (collected.length < targetCount) {
      const res = await fetch(
        `/api/channels/${encodeURIComponent(channel.id)}/videos?page=${page}&limit=50`
      );
      if (!res.ok) break;
      const data = (await res.json()) as { videos: ShortVideo[]; hasMore: boolean };
      if (!data.videos || data.videos.length === 0) break;
      collected.push(...data.videos);
      onProgressFetch?.(Math.min(collected.length, targetCount), targetCount);
      if (!data.hasMore) break;
      page++;
    }

    const slice = collected.slice(0, targetCount);
    await saveVideosMetadata(slice);
    this.registerVideos(slice);

    return this.enqueueVideos(slice, requestedQuality);
  }

  async enqueueVideos(
    videos: ShortVideo[],
    requestedQuality: VideoQuality,
    options?: {
      targetLanguage?: AudioLanguage;
      allowWhileOfflineMode?: boolean;
      priorityVideoId?: string;
    }
  ): Promise<{ queuedCount: number; skippedDuplicates: number; message?: string }> {
    const activeLang: AudioLanguage =
      options?.targetLanguage || this.settings?.preferredLanguage || 'en';
    if (options?.allowWhileOfflineMode) {
      this.bypassOfflineModeOnce = true;
    }

    const orderedVideos = options?.priorityVideoId
      ? [
          ...videos.filter((v) => v.id === options.priorityVideoId),
          ...videos.filter((v) => v.id !== options.priorityVideoId),
        ]
      : videos;

    const existingDownloaded = await getAllDownloadedRecords();
    const downloadedLangById = new Map(
      existingDownloaded.map((r) => [r.videoId, r.language || 'en'])
    );
    const activeVideoLangSet = new Set(
      this.getTasks()
        .filter((t) => t.status === 'queued' || t.status === 'downloading' || t.status === 'verifying')
        .map((t) => `${t.videoId}::${getUrlLanguage(t.downloadUrl)}`)
    );

    let queuedCount = 0;
    let skippedDuplicates = 0;
    const newTasks: DownloadTask[] = [];
    const baseTime = Date.now();

    for (const video of orderedVideos) {
      const existingLang = downloadedLangById.get(video.id);
      const sameLangAlreadySaved =
        existingLang !== undefined &&
        (video.sourceType !== 'studio' || existingLang === activeLang);

      if (sameLangAlreadySaved || activeVideoLangSet.has(`${video.id}::${activeLang}`)) {
        skippedDuplicates++;
        continue;
      }

      // Cancel stale queued/paused tasks for the same video in another language so they cannot overwrite the target language
      for (const existingTask of Array.from(this.tasks.values())) {
        if (
          existingTask.videoId === video.id &&
          getUrlLanguage(existingTask.downloadUrl) !== activeLang &&
          (existingTask.status === 'queued' || existingTask.status === 'paused')
        ) {
          existingTask.status = 'cancelled';
          this.controllers.get(existingTask.id)?.abort();
          this.partialChunks.delete(existingTask.id);
          this.tasks.delete(existingTask.id);
          void deleteDownloadTask(existingTask.id);
        }
      }

      const resolved = this.resolveEffectiveQuality(video, requestedQuality);
      const downloadUrl = withLanguageQuery(resolved.url, activeLang);
      const estMb = video.estimatedSizeMb[resolved.quality] || 0.82;
      const task: DownloadTask = {
        id: `dl_${video.id}_${activeLang}_${baseTime}_${Math.random().toString(36).slice(2, 6)}`,
        videoId: video.id,
        channelId: video.channelId,
        channelName: video.channelName,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        downloadUrl,
        quality: resolved.quality,
        actualQualityNote: resolved.note,
        status: 'queued',
        bytesReceived: 0,
        totalBytes: Math.round(estMb * 1024 * 1024),
        estimatedMb: estMb,
        speedBytesPerSec: 0,
        retries: 0,
        createdAt: baseTime + queuedCount,
        updatedAt: baseTime,
      };
      this.tasks.set(task.id, task);
      newTasks.push(task);
      activeVideoLangSet.add(`${video.id}::${activeLang}`);
      queuedCount++;
    }

    if (newTasks.length > 0) {
      await saveDownloadTasksBatch(newTasks);
    }

    this.notify();
    void this.pumpQueue();

    return {
      queuedCount,
      skippedDuplicates,
      message:
        queuedCount === 0 && skippedDuplicates > 0
          ? `All selected videos are already saved in ${getLanguageMeta(activeLang).nativeLabel}.`
          : undefined,
    };
  }

  async syncOfflineRecordsToLanguage(
    records: DownloadedVideoRecord[],
    targetLang: AudioLanguage,
    allowWhileOfflineMode = false,
    priorityVideoId?: string
  ): Promise<{ queuedCount: number }> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { queuedCount: 0 };
    }
    const mismatched = records.filter(
      (r) => r.sourceType === 'studio' && (r.language || 'en') !== targetLang
    );
    if (mismatched.length === 0) {
      return { queuedCount: 0 };
    }

    const videosToSync: ShortVideo[] = mismatched.map((r) => {
      const cachedMeta = this.videoMetaById.get(r.videoId);
      if (cachedMeta) return cachedMeta;
      const q = r.quality || this.settings?.defaultQuality || '360p';
      const url = `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=${q}`;
      const mb = Number((r.fileSizeBytes / (1024 * 1024)).toFixed(2)) || 0.82;
      return {
        id: r.videoId,
        channelId: r.channelId,
        channelName: r.channelName,
        channelHandle: r.channelHandle,
        channelAvatarUrl: r.channelAvatarUrl,
        category: r.category,
        indexInChannel: 0,
        title: r.title,
        description: r.description,
        durationSec: r.durationSec,
        thumbnailUrl: r.channelAvatarUrl,
        streamUrl: url,
        downloadUrls: {
          '144p': `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=144p`,
          '240p': `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=240p`,
          '360p': `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=360p`,
          '480p': `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=480p`,
          original: `/api/media/video/${encodeURIComponent(r.channelId)}/${encodeURIComponent(r.videoId)}?quality=original`,
        },
        availableQualities: ['144p', '240p', '360p', '480p', 'original'],
        estimatedSizeMb: { '144p': mb, '240p': mb, '360p': mb, '480p': mb, original: mb },
        createdAt: r.downloadedAt,
        likesCount: r.likesCount,
        commentsCount: r.commentsCount,
        sourceType: 'studio',
        supportsQualityTranscode: true,
      };
    });

    const preferredQuality = this.settings?.defaultQuality || '360p';
    const res = await this.enqueueVideos(videosToSync, preferredQuality, {
      targetLanguage: targetLang,
      allowWhileOfflineMode,
      priorityVideoId,
    });
    return { queuedCount: res.queuedCount };
  }

  private async checkEnvironmentGuards(): Promise<string | null> {
    if (this.settings?.offlineMode && !this.bypassOfflineModeOnce) {
      return 'Offline Mode is enabled. Disable Offline Mode to resume downloads.';
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'No internet connection detected. Waiting to resume.';
    }
    if (this.settings?.wifiOnly && !this.settings?.allowMobileData) {
      const conn = (navigator as unknown as { connection?: { type?: string } }).connection;
      if (conn?.type === 'cellular') {
        return 'Paused: Wi-Fi Only download setting is active.';
      }
    }
    if (this.settings?.pauseOnLowBattery && 'getBattery' in navigator) {
      try {
        const battery = await (
          navigator as unknown as { getBattery: () => Promise<{ level: number; charging: boolean }> }
        ).getBattery();
        if (!battery.charging && battery.level < 0.15) {
          return 'Paused: Device battery is below 15%.';
        }
      } catch {
        // ignore unsupported Battery API
      }
    }
    if (this.settings?.pauseOnLowStorage) {
      const storage = await getStorageBreakdown();
      const maxAllowedBytes = (this.settings.maxStorageMb || 4096) * 1024 * 1024;
      if (storage.totalAppBytes >= maxAllowedBytes) {
        return `Paused: App storage limit (${this.settings.maxStorageMb} MB) reached.`;
      }
      if (storage.deviceAvailableBytes !== null && storage.deviceAvailableBytes < 50 * 1024 * 1024) {
        return 'Paused: Insufficient device storage available.';
      }
    }
    return null;
  }

  private async pumpQueue(): Promise<void> {
    const maxConcurrency = Math.min(6, Math.max(1, this.settings?.maxSimultaneousDownloads ?? 3));
    if (this.runningCount >= maxConcurrency) return;

    const queued = this.getTasks().filter((t) => t.status === 'queued');
    if (queued.length === 0) {
      this.bypassOfflineModeOnce = false;
      return;
    }

    const guardReason = await this.checkEnvironmentGuards();
    if (guardReason) {
      // Do not destroy queue; leave tasks queued/paused with informational status if needed
      return;
    }

    while (this.runningCount < maxConcurrency) {
      const next = this.getTasks().find((t) => t.status === 'queued');
      if (!next) break;
      this.runningCount++;
      void this.runTask(next.id).finally(() => {
        this.runningCount = Math.max(0, this.runningCount - 1);
        void this.pumpQueue();
      });
    }
  }

  private async runTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task || task.status !== 'queued') return;

    const controller = new AbortController();
    this.controllers.set(taskId, controller);

    task.status = 'downloading';
    task.errorMessage = undefined;
    task.updatedAt = Date.now();
    await saveDownloadTask(task);
    this.notify();

    try {
      const existingChunks = this.partialChunks.get(taskId) || [];
      const resumeOffset = existingChunks.reduce((sum, c) => sum + c.byteLength, 0);

      const headers: Record<string, string> = {};
      if (resumeOffset > 0) {
        headers.Range = `bytes=${resumeOffset}-`;
      }

      const response = await fetch(task.downloadUrl, {
        headers,
        signal: controller.signal,
      });

      if (!response.ok && response.status !== 206) {
        throw new Error(`HTTP ${response.status} while downloading video`);
      }

      const serverSha256 = response.headers.get('X-Media-Sha256') || '';
      const serverResolution = response.headers.get('X-Video-Resolution') || task.quality;
      const contentLength = Number(response.headers.get('Content-Length') || 0);

      let chunks = existingChunks;
      let bytesReceived = resumeOffset;
      let totalBytes = task.totalBytes;

      if (response.status === 200) {
        // Server ignored Range or starting fresh
        chunks = [];
        bytesReceived = 0;
        if (contentLength > 0) totalBytes = contentLength;
      } else if (response.status === 206) {
        const cr = response.headers.get('Content-Range');
        const totalMatch = cr ? /\/(\d+)$/.exec(cr) : null;
        if (totalMatch) {
          totalBytes = Number(totalMatch[1]);
        } else if (contentLength > 0) {
          totalBytes = resumeOffset + contentLength;
        }
      }

      task.totalBytes = totalBytes;
      this.partialChunks.set(taskId, chunks);

      const reader = response.body?.getReader();
      if (!reader) {
        const buf = await response.arrayBuffer();
        chunks.push(new Uint8Array(buf));
        bytesReceived = buf.byteLength;
        task.bytesReceived = bytesReceived;
        task.totalBytes = bytesReceived;
      } else {
        let windowStart = performance.now();
        let windowBytes = 0;
        let lastNotify = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            bytesReceived += value.byteLength;
            windowBytes += value.byteLength;

            const now = performance.now();
            const elapsedSec = (now - windowStart) / 1000;
            if (elapsedSec >= 0.25) {
              task.speedBytesPerSec = windowBytes / elapsedSec;
              windowStart = now;
              windowBytes = 0;
            }
            task.bytesReceived = bytesReceived;
            if (bytesReceived > task.totalBytes) {
              task.totalBytes = bytesReceived;
            }
            task.updatedAt = Date.now();
            if (now - lastNotify > 150) {
              lastNotify = now;
              this.notify();
            }
          }
        }
      }

      // Combine chunks into complete Blob and verify integrity
      task.status = 'verifying';
      task.speedBytesPerSec = 0;
      this.notify();

      const totalLen = chunks.reduce((s, c) => s + c.byteLength, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }

      if (!isValidVideoContainerHeader(merged)) {
        throw new Error('Corrupted file detected: invalid MP4/WebM container signature.');
      }

      const computedSha = await sha256Hex(merged.buffer);
      if (serverSha256 && computedSha !== serverSha256) {
        throw new Error('Integrity verification failed (checksum mismatch).');
      }

      const blob = new Blob([merged], { type: 'video/mp4' });
      const hasAudio = await hasContainerAudioTrack(blob);
      if (!hasAudio) {
        throw new Error('Video skipped: no audio track found.');
      }
      const meta = this.videoMetaById.get(task.videoId);
      const headerLang = response.headers.get('X-Audio-Language');
      const recordedLang: AudioLanguage = isValidAudioLanguage(headerLang)
        ? headerLang
        : getUrlLanguage(task.downloadUrl);

      // Cache thumbnail offline as well
      await cacheThumbnailFromUrl(task.thumbnailUrl);

      const record: DownloadedVideoRecord = {
        videoId: task.videoId,
        channelId: task.channelId,
        channelName: task.channelName,
        channelHandle: meta?.channelHandle || `@${task.channelId}`,
        channelAvatarUrl: meta?.channelAvatarUrl || task.thumbnailUrl,
        category: meta?.category,
        language: recordedLang,
        title: task.title,
        description: meta?.description || '',
        durationSec: meta?.durationSec || 12,
        quality: task.quality,
        actualResolution: serverResolution,
        fileSizeBytes: blob.size,
        sha256: computedSha,
        mimeType: 'video/mp4',
        sourceType: meta?.sourceType || 'studio',
        downloadedAt: Date.now(),
        hasThumbnailBlob: true,
        likesCount: meta?.likesCount || 0,
        commentsCount: meta?.commentsCount || 0,
      };

      await saveDownloadedVideoBlob(record, blob);

      this.partialChunks.delete(taskId);
      task.status = 'completed';
      task.bytesReceived = blob.size;
      task.totalBytes = blob.size;
      task.sha256 = computedSha;
      task.completedAt = Date.now();
      task.updatedAt = Date.now();
      await saveDownloadTask(task);
      this.notify({ completedVideoId: task.videoId });
    } catch (err) {
      const current = this.tasks.get(taskId);
      if (!current) return;

      if (err instanceof DOMException && err.name === 'AbortError') {
        // Status was already updated to paused or cancelled
        current.speedBytesPerSec = 0;
        await saveDownloadTask(current);
        this.notify();
        return;
      }

      const msg = err instanceof Error ? err.message : 'Download interrupted';
      if (this.settings?.autoRetry && current.retries < 3) {
        current.retries += 1;
        current.status = 'queued';
        current.speedBytesPerSec = 0;
        current.errorMessage = `Retrying (${current.retries}/3): ${msg}`;
        await saveDownloadTask(current);
        this.notify();
        setTimeout(() => void this.pumpQueue(), 1500 * current.retries);
      } else {
        current.status = 'failed';
        current.speedBytesPerSec = 0;
        current.errorMessage = msg;
        await saveDownloadTask(current);
        this.notify();
      }
    } finally {
      this.controllers.delete(taskId);
    }
  }

  async pauseTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) return;
    if (task.status === 'downloading' || task.status === 'queued') {
      task.status = 'paused';
      task.speedBytesPerSec = 0;
      task.updatedAt = Date.now();
      this.controllers.get(taskId)?.abort();
      await saveDownloadTask(task);
      this.notify();
    }
  }

  async resumeTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) return;
    if (task.status === 'paused' || task.status === 'failed') {
      task.status = 'queued';
      task.errorMessage = undefined;
      task.updatedAt = Date.now();
      await saveDownloadTask(task);
      this.notify();
      void this.pumpQueue();
    }
  }

  async cancelTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.status = 'cancelled';
    this.controllers.get(taskId)?.abort();
    this.partialChunks.delete(taskId);
    this.tasks.delete(taskId);
    await deleteDownloadTask(taskId);
    this.notify();
  }

  async pauseAll(): Promise<void> {
    const updated: DownloadTask[] = [];
    for (const task of this.tasks.values()) {
      if (task.status === 'downloading' || task.status === 'queued') {
        task.status = 'paused';
        task.speedBytesPerSec = 0;
        this.controllers.get(task.id)?.abort();
        updated.push(task);
      }
    }
    if (updated.length > 0) {
      await saveDownloadTasksBatch(updated);
    }
    this.notify();
  }

  async resumeAll(): Promise<void> {
    const updated: DownloadTask[] = [];
    for (const task of this.tasks.values()) {
      if (task.status === 'paused' || task.status === 'failed') {
        task.status = 'queued';
        task.errorMessage = undefined;
        updated.push(task);
      }
    }
    if (updated.length > 0) {
      await saveDownloadTasksBatch(updated);
    }
    this.notify();
    void this.pumpQueue();
  }

  async cancelAll(): Promise<void> {
    const active = Array.from(this.tasks.values()).filter((t) => t.status !== 'completed');
    for (const task of active) {
      task.status = 'cancelled';
      this.controllers.get(task.id)?.abort();
      this.partialChunks.delete(task.id);
      this.tasks.delete(task.id);
      await deleteDownloadTask(task.id);
    }
    this.notify();
  }

  async clearCompleted(): Promise<void> {
    for (const task of Array.from(this.tasks.values())) {
      if (task.status === 'completed') {
        this.tasks.delete(task.id);
        await deleteDownloadTask(task.id);
      }
    }
    this.notify();
  }

  removeTasksForChannel(channelId: string): void {
    for (const task of Array.from(this.tasks.values())) {
      if (task.channelId === channelId) {
        this.controllers.get(task.id)?.abort();
        this.partialChunks.delete(task.id);
        this.tasks.delete(task.id);
      }
    }
    this.notify();
  }

  removeTaskForVideo(videoId: string): void {
    for (const task of Array.from(this.tasks.values())) {
      if (task.videoId === videoId) {
        this.controllers.get(task.id)?.abort();
        this.partialChunks.delete(task.id);
        this.tasks.delete(task.id);
      }
    }
    this.notify();
  }
}

export const downloadEngine = new HighSpeedDownloadEngine();
