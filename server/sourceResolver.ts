import dns from 'node:dns/promises';
import net from 'node:net';
import type {
  ChannelResolveResponse,
  ChannelSourceType,
  ShortVideo,
  VideoQuality,
} from '../src/types/reels.js';
import {
  getStudioShortsPage,
  QUALITY_SIZE_MULTIPLIER,
  STUDIO_CHANNELS,
  toChannelModel,
} from './studioCatalog.js';

const RESTRICTED_PLATFORMS: Array<{ hostPattern: RegExp; name: string }> = [
  { hostPattern: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, name: 'YouTube' },
  { hostPattern: /(^|\.)instagram\.com$/i, name: 'Instagram' },
  { hostPattern: /(^|\.)tiktok\.com$/i, name: 'TikTok' },
  { hostPattern: /(^|\.)netflix\.com$/i, name: 'Netflix' },
  { hostPattern: /(^|\.)disneyplus\.com$/i, name: 'Disney+' },
  { hostPattern: /(^|\.)hulu\.com$/i, name: 'Hulu' },
  { hostPattern: /(^|\.)primevideo\.com$/i, name: 'Prime Video' },
  { hostPattern: /(^|\.)max\.com$|(^|\.)hbomax\.com$/i, name: 'Max' },
  { hostPattern: /(^|\.)spotify\.com$/i, name: 'Spotify' },
  { hostPattern: /(^|\.)facebook\.com$|(^|\.)fb\.watch$/i, name: 'Facebook' },
  { hostPattern: /(^|\.)x\.com$|(^|\.)twitter\.com$/i, name: 'X / Twitter' },
];

export class SourceResolutionError extends Error {
  statusCode: number;
  errorCode: string;
  platformName?: string;

  constructor(message: string, errorCode: string, statusCode = 400, platformName?: string) {
    super(message);
    this.errorCode = errorCode;
    this.statusCode = statusCode;
    this.platformName = platformName;
  }
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    );
  }
  return true;
}

function normalizeUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Auto-prepend https:// if user entered domain/path like "archive.org/details/prelinger"
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeUrlInput(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new SourceResolutionError(
      'Please enter a valid http:// or https:// URL (or a Studio @handle such as @earthacademy).',
      'INVALID_URL',
      400
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SourceResolutionError('Only HTTP and HTTPS media URLs are supported.', 'INVALID_PROTOCOL', 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new SourceResolutionError('Local and internal network addresses cannot be accessed.', 'UNSAFE_HOST', 403);
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    throw new SourceResolutionError('Private network IP addresses are not permitted.', 'UNSAFE_HOST', 403);
  }

  try {
    const lookup = await dns.lookup(host, { all: true });
    for (const entry of lookup) {
      if (isPrivateIp(entry.address)) {
        throw new SourceResolutionError('Resolved host points to a restricted network address.', 'UNSAFE_HOST', 403);
      }
    }
  } catch (err) {
    if (err instanceof SourceResolutionError) throw err;
    throw new SourceResolutionError(
      `Unable to reach host "${host}". Check the URL and your internet connection.`,
      'HOST_UNREACHABLE',
      502
    );
  }

  return parsed;
}

function makeSlug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'channel';
}

function checkRestrictedPlatform(hostname: string): void {
  for (const platform of RESTRICTED_PLATFORMS) {
    if (platform.hostPattern.test(hostname)) {
      throw new SourceResolutionError(
        `${platform.name} restricts unauthorized bulk video downloading and enforces platform access controls. ` +
          `INFINITE REELS never bypasses DRM or platform restrictions. Choose an authorized Studio Creator channel, ` +
          `an open PeerTube channel, an Internet Archive collection, a video RSS feed, or import your own MP4/WebM files.`,
        'PLATFORM_DOWNLOAD_RESTRICTED',
        422,
        platform.name
      );
    }
  }
}

function matchStudioChannel(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  const legacyHandles: Record<string, string> = {
    'tokyo-drift-lens': 'charcoal-kitchen',
    '@tokyodriftlens': 'charcoal-kitchen',
    tokyodriftlens: 'charcoal-kitchen',
    'alpine-flight-lab': 'abyssal-frame',
    '@alpineflight': 'abyssal-frame',
    alpineflight: 'abyssal-frame',
    'modular-voltage': 'pulsewave-music',
    '@modularvoltage': 'pulsewave-music',
    modularvoltage: 'pulsewave-music',
  };
  for (const [k, targetId] of Object.entries(legacyHandles)) {
    if (trimmed === k || trimmed.includes(`/${k}`)) {
      return targetId;
    }
  }
  for (const seed of STUDIO_CHANNELS) {
    const bareHandle = seed.handle.replace(/^@/, '').toLowerCase();
    if (
      trimmed === seed.id ||
      trimmed === seed.handle.toLowerCase() ||
      trimmed === bareHandle ||
      trimmed === seed.name.toLowerCase() ||
      trimmed === seed.sourceUrl.toLowerCase() ||
      trimmed.includes(`/${seed.id}`) ||
      trimmed.includes(`/${seed.handle.toLowerCase()}`)
    ) {
      return seed.id;
    }
  }
  return null;
}

const externalChannelCache = new Map<
  string,
  {
    channel: ChannelResolveResponse['channel'];
    videos: ShortVideo[];
    fetchedAt: number;
  }
>();

export function getCachedExternalChannelVideos(
  channelId: string,
  page: number,
  limit: number
): { videos: ShortVideo[]; total: number; hasMore: boolean } | null {
  const cached = externalChannelCache.get(channelId);
  if (!cached) return null;
  const start = (Math.max(1, page) - 1) * limit;
  const end = start + limit;
  return {
    videos: cached.videos.slice(start, end),
    total: cached.videos.length,
    hasMore: end < cached.videos.length,
  };
}

function mapPeerTubeHeightToQuality(height: number): VideoQuality | null {
  if (height <= 160) return '144p';
  if (height <= 260) return '240p';
  if (height <= 380) return '360p';
  if (height <= 520) return '480p';
  return 'original';
}

async function resolvePeerTube(parsed: URL): Promise<ChannelResolveResponse | null> {
  const channelMatch = /^\/(?:c|video-channels)\/([^/]+)/i.exec(parsed.pathname);
  const accountMatch = /^\/(?:a|accounts)\/([^/]+)/i.exec(parsed.pathname);
  const atHandleMatch = /^\/@([^/]+)/i.exec(parsed.pathname);
  const handle = channelMatch?.[1] || accountMatch?.[1] || atHandleMatch?.[1];
  if (!handle) return null;

  // Try video-channels first for /c/, or accounts for /a/ and /@handle
  const candidates = channelMatch
    ? [`${parsed.origin}/api/v1/video-channels/${encodeURIComponent(handle)}`]
    : [
        `${parsed.origin}/api/v1/accounts/${encodeURIComponent(handle)}`,
        `${parsed.origin}/api/v1/video-channels/${encodeURIComponent(handle)}`,
      ];

  let endpointBase = '';
  let metaRes: Response | null = null;
  for (const candidate of candidates) {
    const r = await fetch(candidate, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (r && r.ok) {
      endpointBase = candidate;
      metaRes = r;
      break;
    }
  }

  if (!metaRes || !endpointBase) return null;

  const videosRes = await fetch(`${endpointBase}/videos?count=100&sort=-publishedAt`, {
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);

  if (!videosRes || !videosRes.ok) {
    return null;
  }

  const meta = (await metaRes.json()) as {
    displayName?: string;
    name?: string;
    description?: string;
    avatars?: Array<{ path: string }>;
    avatar?: { path: string };
  };
  const videosData = (await videosRes.json()) as {
    total?: number;
    data?: Array<{
      uuid: string;
      name: string;
      description?: string;
      duration: number;
      thumbnailPath?: string;
      previewPath?: string;
      publishedAt?: string;
      likes?: number;
      views?: number;
    }>;
  };

  if (!Array.isArray(videosData.data) || videosData.data.length === 0) {
    throw new SourceResolutionError('This PeerTube channel currently has no downloadable videos.', 'EMPTY_CHANNEL', 404);
  }

  const channelId = makeSlug(`pt-${parsed.hostname}-${handle}`);
  const avatarPath = meta.avatars?.[0]?.path || meta.avatar?.path;
  const avatarUrl = avatarPath ? `${parsed.origin}${avatarPath}` : '/icon.svg';
  const channelName = meta.displayName || meta.name || handle;

  const detailSlice = videosData.data.slice(0, 24);
  const detailedList = await Promise.all(
    detailSlice.map(async (item) => {
      try {
        const res = await fetch(`${parsed.origin}/api/v1/videos/${item.uuid}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return null;
        return (await res.json()) as {
          files?: Array<{
            resolution?: { id: number; label: string };
            size: number;
            fileDownloadUrl?: string;
            fileUrl?: string;
          }>;
        };
      } catch {
        return null;
      }
    })
  );

  const videos: ShortVideo[] = [];
  const allQualitiesSet = new Set<VideoQuality>();

  detailSlice.forEach((item, idx) => {
    const detail = detailedList[idx];
    const files = detail?.files || [];
    const downloadUrls: Partial<Record<VideoQuality, string>> = {};
    const estimatedSizeMb: Record<VideoQuality, number> = {
      '144p': 0,
      '240p': 0,
      '360p': 0,
      '480p': 0,
      original: 0,
    };
    const availableQualities: VideoQuality[] = [];

    for (const f of files) {
      const rawFileUrl = f.fileDownloadUrl || f.fileUrl;
      if (!rawFileUrl) continue;
      const q = mapPeerTubeHeightToQuality(f.resolution?.id || 720);
      if (!q) continue;
      const proxied = `/api/media/proxy?url=${encodeURIComponent(rawFileUrl)}`;
      if (!downloadUrls[q]) {
        downloadUrls[q] = proxied;
        availableQualities.push(q);
        allQualitiesSet.add(q);
        estimatedSizeMb[q] = Number(((f.size || 2_000_000) / (1024 * 1024)).toFixed(2));
      }
    }

    if (availableQualities.length === 0) return;
    const defaultStream = downloadUrls['360p'] || downloadUrls[availableQualities[0]]!;

    videos.push({
      id: makeSlug(`${channelId}-${item.uuid}`),
      channelId,
      channelName,
      channelHandle: `@${handle}`,
      channelAvatarUrl: avatarUrl,
      indexInChannel: videos.length,
      title: item.name || 'Untitled PeerTube Video',
      description: item.description || `Authorized PeerTube release from ${channelName}`,
      durationSec: Math.max(1, item.duration || 15),
      thumbnailUrl: item.previewPath
        ? `${parsed.origin}${item.previewPath}`
        : item.thumbnailPath
          ? `${parsed.origin}${item.thumbnailPath}`
          : avatarUrl,
      streamUrl: defaultStream,
      downloadUrls,
      availableQualities,
      estimatedSizeMb,
      createdAt: item.publishedAt ? Date.parse(item.publishedAt) : Date.now(),
      likesCount: item.likes || 0,
      commentsCount: 0,
      sourceType: 'peertube',
      supportsQualityTranscode: false,
    });
  });

  if (videos.length === 0) {
    throw new SourceResolutionError(
      'This PeerTube channel uses streaming-only playlists without direct downloadable MP4 files.',
      'NO_DIRECT_DOWNLOADS',
      422
    );
  }

  const channel: ChannelResolveResponse['channel'] = {
    id: channelId,
    name: channelName,
    handle: `@${handle}`,
    sourceUrl: parsed.toString(),
    sourceType: 'peertube',
    avatarUrl,
    description: meta.description || `PeerTube channel on ${parsed.hostname}`,
    totalAvailableCount: videos.length,
    supportsTranscoding: false,
    availableQualities: Array.from(allQualitiesSet),
  };

  externalChannelCache.set(channelId, { channel, videos, fetchedAt: Date.now() });
  return { channel, previewVideos: videos.slice(0, 20), hasMore: videos.length > 20 };
}

async function resolveArchiveOrg(parsed: URL): Promise<ChannelResolveResponse | null> {
  if (!parsed.hostname.endsWith('archive.org')) return null;
  const detailsMatch = /^\/details\/([^/]+)/i.exec(parsed.pathname);
  const identifier = detailsMatch?.[1];
  if (!identifier) {
    throw new SourceResolutionError(
      'Enter an Internet Archive collection or item URL such as https://archive.org/details/prelinger',
      'INVALID_ARCHIVE_URL',
      400
    );
  }

  const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!metaRes.ok) {
    throw new SourceResolutionError('Could not load Internet Archive item metadata.', 'ARCHIVE_FETCH_FAILED', 502);
  }

  const meta = (await metaRes.json()) as {
    metadata?: { title?: string; description?: string; mediatype?: string; creator?: string };
    files?: Array<{ name: string; format?: string; size?: string; length?: string }>;
  };

  const videos: ShortVideo[] = [];
  const channelId = makeSlug(`ia-${identifier}`);
  const title = meta.metadata?.title || identifier;
  const avatarUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;

  if (meta.metadata?.mediatype === 'collection') {
    const searchUrl =
      `https://archive.org/advancedsearch.php?q=collection:${encodeURIComponent(identifier)}+AND+mediatype:movies` +
      `&fl[]=identifier,title,description,publicdate&rows=50&output=json`;
    const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(10000) });
    if (searchRes.ok) {
      const searchJson = (await searchRes.json()) as {
        response?: { docs?: Array<{ identifier: string; title?: string; description?: string }> };
      };
      const docs = searchJson.response?.docs || [];
      const itemMetas = await Promise.all(
        docs.slice(0, 20).map(async (doc) => {
          try {
            const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
              signal: AbortSignal.timeout(5000),
            });
            if (!r.ok) return null;
            return { doc, data: (await r.json()) as typeof meta };
          } catch {
            return null;
          }
        })
      );

      for (const entry of itemMetas) {
        if (!entry) continue;
        const descLower = String(entry.doc.description || '').toLowerCase();
        if (/\bsilent\b|\bno sound\b|\bno audio\b/.test(descLower)) continue;
        const mp4 = entry.data.files?.find((f) => f.name.toLowerCase().endsWith('.mp4'));
        if (!mp4) continue;
        const rawUrl = `https://archive.org/download/${encodeURIComponent(entry.doc.identifier)}/${encodeURIComponent(mp4.name)}`;
        const proxied = `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`;
        const sizeMb = Number(((Number(mp4.size) || 4_000_000) / (1024 * 1024)).toFixed(2));
        videos.push({
          id: makeSlug(`${channelId}-${entry.doc.identifier}`),
          channelId,
          channelName: title,
          channelHandle: `@${identifier}`,
          channelAvatarUrl: avatarUrl,
          indexInChannel: videos.length,
          title: entry.doc.title || entry.doc.identifier,
          description: String(entry.doc.description || 'Public domain Internet Archive film').slice(0, 280),
          durationSec: Math.round(Number(mp4.length) || 20),
          thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(entry.doc.identifier)}`,
          streamUrl: proxied,
          downloadUrls: { original: proxied },
          availableQualities: ['original'],
          estimatedSizeMb: {
            '144p': sizeMb,
            '240p': sizeMb,
            '360p': sizeMb,
            '480p': sizeMb,
            original: sizeMb,
          },
          createdAt: Date.now(),
          likesCount: 0,
          commentsCount: 0,
          sourceType: 'archive',
          supportsQualityTranscode: false,
        });
      }
    }
  } else {
    const mp4Files = (meta.files || []).filter((f) => f.name.toLowerCase().endsWith('.mp4'));
    for (const mp4 of mp4Files) {
      const rawUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(mp4.name)}`;
      const proxied = `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`;
      const sizeMb = Number(((Number(mp4.size) || 4_000_000) / (1024 * 1024)).toFixed(2));
      videos.push({
        id: makeSlug(`${channelId}-${mp4.name}`),
        channelId,
        channelName: title,
        channelHandle: `@${identifier}`,
        channelAvatarUrl: avatarUrl,
        indexInChannel: videos.length,
        title: mp4.name.replace(/\.mp4$/i, '').replace(/[_-]+/g, ' '),
        description: String(meta.metadata?.description || 'Public domain Internet Archive video').slice(0, 280),
        durationSec: Math.round(Number(mp4.length) || 20),
        thumbnailUrl: avatarUrl,
        streamUrl: proxied,
        downloadUrls: { original: proxied },
        availableQualities: ['original'],
        estimatedSizeMb: {
          '144p': sizeMb,
          '240p': sizeMb,
          '360p': sizeMb,
          '480p': sizeMb,
          original: sizeMb,
        },
        createdAt: Date.now(),
        likesCount: 0,
        commentsCount: 0,
        sourceType: 'archive',
        supportsQualityTranscode: false,
      });
    }
  }

  if (videos.length === 0) {
    throw new SourceResolutionError(
      'No downloadable MP4 video files were found in this Internet Archive item/collection.',
      'NO_DIRECT_DOWNLOADS',
      404
    );
  }

  const channel: ChannelResolveResponse['channel'] = {
    id: channelId,
    name: title,
    handle: `@${identifier}`,
    sourceUrl: parsed.toString(),
    sourceType: 'archive',
    avatarUrl,
    description: String(meta.metadata?.description || 'Public domain Internet Archive video channel').slice(0, 400),
    totalAvailableCount: videos.length,
    supportsTranscoding: false,
    availableQualities: ['original'],
  };

  externalChannelCache.set(channelId, { channel, videos, fetchedAt: Date.now() });
  return { channel, previewVideos: videos.slice(0, 20), hasMore: videos.length > 20 };
}

function extractXmlTag(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i');
  const m = re.exec(xml);
  return m ? m[1].trim() : '';
}

async function resolveDirectOrRss(parsed: URL): Promise<ChannelResolveResponse> {
  const headRes = await fetch(parsed.toString(), {
    method: 'HEAD',
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);

  const contentType = headRes?.headers.get('content-type')?.toLowerCase() || '';
  const isDirectVideo =
    contentType.startsWith('video/') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(parsed.pathname);

  if (isDirectVideo) {
    const contentLength = Number(headRes?.headers.get('content-length') || 0);
    const sizeMb = contentLength > 0 ? Number((contentLength / (1024 * 1024)).toFixed(2)) : 3.5;
    const filename = parsed.pathname.split('/').pop()?.replace(/\.(mp4|webm|mov|m4v)$/i, '') || 'Direct Video';
    const channelId = makeSlug(`direct-${parsed.hostname}`);
    const proxied = `/api/media/proxy?url=${encodeURIComponent(parsed.toString())}`;
    const video: ShortVideo = {
      id: makeSlug(`${channelId}-${filename}-${Date.now().toString(36)}`),
      channelId,
      channelName: parsed.hostname,
      channelHandle: `@${parsed.hostname}`,
      channelAvatarUrl: '/icon.svg',
      indexInChannel: 0,
      title: decodeURIComponent(filename).replace(/[_-]+/g, ' '),
      description: `Direct authorized video file from ${parsed.hostname}`,
      durationSec: 15,
      thumbnailUrl: '/icon.svg',
      streamUrl: proxied,
      downloadUrls: { original: proxied },
      availableQualities: ['original'],
      estimatedSizeMb: {
        '144p': sizeMb,
        '240p': sizeMb,
        '360p': sizeMb,
        '480p': sizeMb,
        original: sizeMb,
      },
      createdAt: Date.now(),
      likesCount: 0,
      commentsCount: 0,
      sourceType: 'direct',
      supportsQualityTranscode: false,
    };

    const channel: ChannelResolveResponse['channel'] = {
      id: channelId,
      name: `${parsed.hostname} Imports`,
      handle: `@${parsed.hostname}`,
      sourceUrl: parsed.toString(),
      sourceType: 'direct',
      avatarUrl: '/icon.svg',
      description: `Direct downloadable MP4/WebM media hosted on ${parsed.hostname}.`,
      totalAvailableCount: 1,
      supportsTranscoding: false,
      availableQualities: ['original'],
    };

    externalChannelCache.set(channelId, { channel, videos: [video], fetchedAt: Date.now() });
    return { channel, previewVideos: [video], hasMore: false };
  }

  const getRes = await fetch(parsed.toString(), { signal: AbortSignal.timeout(9000) });
  if (!getRes.ok) {
    throw new SourceResolutionError(
      `Source responded with HTTP ${getRes.status}. Verify the URL points to an open video feed or MP4 file.`,
      'SOURCE_HTTP_ERROR',
      502
    );
  }

  const bodyType = getRes.headers.get('content-type')?.toLowerCase() || '';
  const bodyText = await getRes.text();

  // Support Creator JSON Feed / Manifests
  if (bodyType.includes('json') || bodyText.trimStart().startsWith('{')) {
    try {
      const json = JSON.parse(bodyText) as {
        title?: string;
        name?: string;
        description?: string;
        icon?: string;
        avatarUrl?: string;
        items?: Array<{
          id?: string;
          title?: string;
          content_text?: string;
          image?: string;
          attachments?: Array<{ url: string; mime_type?: string; size_in_bytes?: number; duration_in_seconds?: number }>;
        }>;
      };
      if (Array.isArray(json.items)) {
        const channelTitle = json.title || json.name || parsed.hostname;
        const channelId = makeSlug(`json-${parsed.hostname}-${channelTitle}`);
        const avatarUrl = json.icon || json.avatarUrl || '/icon.svg';
        const videos: ShortVideo[] = [];
        for (const item of json.items) {
          const vidAttachment = item.attachments?.find(
            (a) => a.mime_type?.startsWith('video/') || /\.(mp4|webm|mov)/i.test(a.url)
          );
          if (!vidAttachment) continue;
          const proxied = `/api/media/proxy?url=${encodeURIComponent(vidAttachment.url)}`;
          const sizeMb = vidAttachment.size_in_bytes
            ? Number((vidAttachment.size_in_bytes / (1024 * 1024)).toFixed(2))
            : QUALITY_SIZE_MULTIPLIER.original;
          videos.push({
            id: makeSlug(`${channelId}-${item.id || videos.length + 1}`),
            channelId,
            channelName: channelTitle,
            channelHandle: `@${makeSlug(channelTitle)}`,
            channelAvatarUrl: avatarUrl,
            indexInChannel: videos.length,
            title: item.title || `Video ${videos.length + 1}`,
            description: (item.content_text || json.description || channelTitle).slice(0, 260),
            durationSec: vidAttachment.duration_in_seconds || 15,
            thumbnailUrl: item.image || avatarUrl,
            streamUrl: proxied,
            downloadUrls: { original: proxied },
            availableQualities: ['original'],
            estimatedSizeMb: {
              '144p': sizeMb,
              '240p': sizeMb,
              '360p': sizeMb,
              '480p': sizeMb,
              original: sizeMb,
            },
            createdAt: Date.now() - videos.length * 3600_000,
            likesCount: 0,
            commentsCount: 0,
            sourceType: 'rss',
            supportsQualityTranscode: false,
          });
        }
        if (videos.length > 0) {
          const channel: ChannelResolveResponse['channel'] = {
            id: channelId,
            name: channelTitle,
            handle: `@${makeSlug(channelTitle)}`,
            sourceUrl: parsed.toString(),
            sourceType: 'rss',
            avatarUrl,
            description: (json.description || `Creator JSON feed on ${parsed.hostname}`).slice(0, 400),
            totalAvailableCount: videos.length,
            supportsTranscoding: false,
            availableQualities: ['original'],
          };
          externalChannelCache.set(channelId, { channel, videos, fetchedAt: Date.now() });
          return { channel, previewVideos: videos.slice(0, 20), hasMore: videos.length > 20 };
        }
      }
    } catch {
      // fall through to XML/error check
    }
  }

  // Support RSS (<item>) and Atom (<entry>) Video Feeds
  if (
    bodyType.includes('xml') ||
    bodyType.includes('rss') ||
    bodyType.includes('atom') ||
    bodyText.trimStart().startsWith('<rss') ||
    bodyText.trimStart().startsWith('<feed') ||
    bodyText.trimStart().startsWith('<?xml')
  ) {
    const channelTitle = extractXmlTag(bodyText, 'title') || parsed.hostname;
    const channelDesc =
      extractXmlTag(bodyText, 'description') ||
      extractXmlTag(bodyText, 'subtitle') ||
      `Video RSS feed from ${parsed.hostname}`;
    const itemMatches =
      bodyText.match(/<item[\s\S]*?<\/item>/gi) ||
      bodyText.match(/<entry[\s\S]*?<\/entry>/gi) ||
      [];
    const channelId = makeSlug(`rss-${parsed.hostname}-${channelTitle}`);
    const videos: ShortVideo[] = [];

    for (const itemXml of itemMatches) {
      const encMatch = /<enclosure[^>]*url=["']([^"']+)["'][^>]*type=["']([^"']*)["'][^>]*>/i.exec(itemXml);
      const atomLinkMatch = /<link[^>]*rel=["']enclosure["'][^>]*href=["']([^"']+)["'][^>]*>/i.exec(itemXml);
      const mediaMatch = /<media:content[^>]*url=["']([^"']+)["'][^>]*>/i.exec(itemXml);
      const mediaUrl = encMatch?.[1] || atomLinkMatch?.[1] || mediaMatch?.[1];
      if (!mediaUrl) continue;
      if (encMatch?.[2] && !encMatch[2].includes('video') && !/\.(mp4|webm|mov)/i.test(mediaUrl)) continue;

      const title = extractXmlTag(itemXml, 'title') || `Episode ${videos.length + 1}`;
      const proxied = `/api/media/proxy?url=${encodeURIComponent(mediaUrl)}`;
      videos.push({
        id: makeSlug(`${channelId}-${videos.length + 1}`),
        channelId,
        channelName: channelTitle,
        channelHandle: `@${makeSlug(channelTitle)}`,
        channelAvatarUrl: '/icon.svg',
        indexInChannel: videos.length,
        title,
        description:
          (extractXmlTag(itemXml, 'description') || extractXmlTag(itemXml, 'summary'))
            .replace(/<[^>]+>/g, '')
            .slice(0, 260) || channelDesc,
        durationSec: 15,
        thumbnailUrl: '/icon.svg',
        streamUrl: proxied,
        downloadUrls: { original: proxied },
        availableQualities: ['original'],
        estimatedSizeMb: {
          '144p': QUALITY_SIZE_MULTIPLIER.original,
          '240p': QUALITY_SIZE_MULTIPLIER.original,
          '360p': QUALITY_SIZE_MULTIPLIER.original,
          '480p': QUALITY_SIZE_MULTIPLIER.original,
          original: QUALITY_SIZE_MULTIPLIER.original,
        },
        createdAt: Date.now() - videos.length * 3600_000,
        likesCount: 0,
        commentsCount: 0,
        sourceType: 'rss',
        supportsQualityTranscode: false,
      });
    }

    if (videos.length === 0) {
      throw new SourceResolutionError(
        'This feed does not contain downloadable MP4/WebM video enclosures.',
        'NO_VIDEO_ENCLOSURES',
        422
      );
    }

    const channel: ChannelResolveResponse['channel'] = {
      id: channelId,
      name: channelTitle,
      handle: `@${makeSlug(channelTitle)}`,
      sourceUrl: parsed.toString(),
      sourceType: 'rss',
      avatarUrl: '/icon.svg',
      description: channelDesc.slice(0, 400),
      totalAvailableCount: videos.length,
      supportsTranscoding: false,
      availableQualities: ['original'],
    };

    externalChannelCache.set(channelId, { channel, videos, fetchedAt: Date.now() });
    return { channel, previewVideos: videos.slice(0, 20), hasMore: videos.length > 20 };
  }

  throw new SourceResolutionError(
    'This URL is a web page without an authorized downloadable video feed or direct MP4/WebM stream.',
    'UNSUPPORTED_SOURCE',
    422
  );
}

export async function resolveChannelOrVideoUrl(inputUrl: string): Promise<ChannelResolveResponse> {
  const trimmed = inputUrl.trim();
  if (!trimmed) {
    throw new SourceResolutionError('Enter a channel URL, @handle, or direct MP4/WebM link.', 'EMPTY_URL', 400);
  }

  const studioId = matchStudioChannel(trimmed);
  if (studioId) {
    const seed = STUDIO_CHANNELS.find((c) => c.id === studioId)!;
    const page1 = getStudioShortsPage(studioId, 1, 20);
    return {
      channel: toChannelModel(seed),
      previewVideos: page1.videos,
      hasMore: page1.hasMore,
    };
  }

  const parsed = await assertSafeExternalUrl(trimmed);
  checkRestrictedPlatform(parsed.hostname.toLowerCase());

  const pt = await resolvePeerTube(parsed);
  if (pt) return pt;

  const ia = await resolveArchiveOrg(parsed);
  if (ia) return ia;

  return resolveDirectOrRss(parsed);
}

export function isSupportedSourceType(val: string): val is ChannelSourceType {
  return ['studio', 'peertube', 'archive', 'rss', 'direct'].includes(val);
}
