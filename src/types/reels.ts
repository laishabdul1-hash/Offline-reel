export type VideoQuality = '144p' | '240p' | '360p' | '480p' | 'original';

export type AudioLanguage = 'en' | 'hi' | 'es' | 'fr' | 'ja';

export type ChannelSourceType = 'studio' | 'peertube' | 'archive' | 'rss' | 'direct';

export type ChannelCategory =
  | 'Study & Science'
  | 'Entertainment & Cartoons'
  | 'Music & Songs'
  | 'Tech & Engineering'
  | 'Nature & Earth'
  | 'Food & Culture'
  | 'My Channel'
  | 'General';

export type QualityAvailability = {
  quality: VideoQuality;
  label: string;
  width: number;
  height: number;
  estimatedMb: number;
  available: boolean;
  note?: string;
};

export interface Channel {
  id: string;
  name: string;
  handle: string;
  sourceUrl: string;
  sourceType: ChannelSourceType;
  category?: ChannelCategory;
  featureHighlight?: string;
  avatarUrl: string;
  bannerUrl?: string;
  description: string;
  totalAvailableCount: number;
  selectedQuantity: number;
  selectedQuality: VideoQuality;
  addedAt: number;
  updatedAt: number;
  supportsTranscoding: boolean;
  availableQualities: VideoQuality[];
}

export interface ShortVideo {
  id: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelAvatarUrl: string;
  category?: ChannelCategory;
  indexInChannel: number;
  title: string;
  description: string;
  durationSec: number;
  thumbnailUrl: string;
  streamUrl: string;
  downloadUrls: Partial<Record<VideoQuality, string>>;
  availableQualities: VideoQuality[];
  estimatedSizeMb: Record<VideoQuality, number>;
  createdAt: number;
  likesCount: number;
  commentsCount: number;
  sourceType: ChannelSourceType;
  supportsQualityTranscode: boolean;
}

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'verifying'
  | 'cancelled';

export interface DownloadTask {
  id: string;
  videoId: string;
  channelId: string;
  channelName: string;
  title: string;
  thumbnailUrl: string;
  downloadUrl: string;
  quality: VideoQuality;
  actualQualityNote?: string;
  status: DownloadStatus;
  bytesReceived: number;
  totalBytes: number;
  estimatedMb: number;
  speedBytesPerSec: number;
  retries: number;
  errorMessage?: string;
  sha256?: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface DownloadedVideoRecord {
  videoId: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelAvatarUrl: string;
  category?: ChannelCategory;
  language?: AudioLanguage;
  title: string;
  description: string;
  durationSec: number;
  quality: VideoQuality;
  actualResolution: string;
  fileSizeBytes: number;
  sha256: string;
  mimeType: string;
  sourceType: ChannelSourceType;
  downloadedAt: number;
  hasThumbnailBlob: boolean;
  likesCount: number;
  commentsCount: number;
}

export interface DownloadSettings {
  autoDownload: boolean;
  downloadAllChannels: boolean;
  autoDownloadNewVideos: boolean;
  wifiOnly: boolean;
  allowMobileData: boolean;
  maxStorageMb: number;
  defaultQuality: VideoQuality;
  preferredLanguage: AudioLanguage;
  lowDataMode: boolean;
  maxSimultaneousDownloads: number;
  autoRetry: boolean;
  pauseOnLowBattery: boolean;
  pauseOnLowStorage: boolean;
  offlineMode: boolean;
}

export interface VideoInteraction {
  videoId: string;
  channelId: string;
  liked: boolean;
  favorited: boolean;
  watchProgressSec: number;
  lastWatchedAt: number;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface StorageBreakdown {
  totalAppBytes: number;
  videoBytes: number;
  thumbnailBytes: number;
  cacheBytes: number;
  deviceAvailableBytes: number | null;
  deviceQuotaBytes: number | null;
  byChannel: Array<{
    channelId: string;
    channelName: string;
    videoCount: number;
    bytes: number;
  }>;
}

export interface ChannelResolveResponse {
  channel: Omit<Channel, 'addedAt' | 'updatedAt' | 'selectedQuantity' | 'selectedQuality'>;
  previewVideos: ShortVideo[];
  hasMore: boolean;
}
