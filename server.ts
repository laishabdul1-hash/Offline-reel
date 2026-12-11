import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';
import type { AudioLanguage, VideoQuality } from './src/types/reels.js';
import { isValidAudioLanguage } from './src/constants/languages.js';
import {
  getOrCreateStudioPoster,
  getOrCreateStudioVideo,
  purgeLegacyAndSilentCache,
  warmDefaultStudioMedia,
} from './server/mediaGenerator.js';
import {
  assertSafeExternalUrl,
  getCachedExternalChannelVideos,
  resolveChannelOrVideoUrl,
  SourceResolutionError,
} from './server/sourceResolver.js';
import { getStudioShortsPage, STUDIO_CHANNELS, toChannelModel } from './server/studioCatalog.js';

const PORT = Number(process.env.PORT || 3000);
const VALID_QUALITIES = new Set<VideoQuality>(['144p', '240p', '360p', '480p', 'original']);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'infinite-reels-api' });
  });

  // Featured authorized Studio channels
  app.get('/api/studio/channels', (_req, res) => {
    res.json({
      channels: STUDIO_CHANNELS.map(toChannelModel),
    });
  });

  // Resolve Channel URL or Direct Video URL
  app.post('/api/channels/resolve', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      const result = await resolveChannelOrVideoUrl(rawUrl);
      res.json(result);
    } catch (err) {
      if (err instanceof SourceResolutionError) {
        res.status(err.statusCode).json({
          errorCode: err.errorCode,
          message: err.message,
        });
        return;
      }
      console.error('Channel resolve error:', err);
      res.status(500).json({
        errorCode: 'RESOLVE_FAILED',
        message: 'Unexpected error inspecting this channel URL.',
      });
    }
  });

  // Paginated Shorts feed (no arbitrary 50/100 cap — supports full catalog pagination)
  app.get('/api/channels/:channelId/videos', (req, res) => {
    const channelId = req.params.channelId;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));

    const external = getCachedExternalChannelVideos(channelId, page, limit);
    if (external) {
      res.json(external);
      return;
    }

    const studioPage = getStudioShortsPage(channelId, page, limit);
    if (studioPage.total === 0) {
      res.status(404).json({ errorCode: 'CHANNEL_NOT_FOUND', message: 'Channel not found.' });
      return;
    }
    res.json(studioPage);
  });

  // Purge any cached media files that lack audio
  app.post('/api/media/purge-silent', async (_req, res) => {
    const removed = await purgeLegacyAndSilentCache();
    res.json({ ok: true, removedCount: removed });
  });

  // Dynamic episode poster SVG endpoint
  app.get('/api/media/poster/:channelId/:videoId', async (req, res) => {
    try {
      const svg = await getOrCreateStudioPoster(req.params.channelId, req.params.videoId);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(svg);
    } catch {
      res.status(404).end();
    }
  });

  // Real MP4 video streaming & resumable range download endpoint
  app.get('/api/media/video/:channelId/:videoId', async (req, res) => {
    try {
      const { channelId, videoId } = req.params;
      const requestedQuality = String(req.query.quality || '360p') as VideoQuality;
      const quality: VideoQuality = VALID_QUALITIES.has(requestedQuality) ? requestedQuality : '360p';
      const lang: AudioLanguage = isValidAudioLanguage(req.query.lang) ? req.query.lang : 'en';

      const media = await getOrCreateStudioVideo(channelId, videoId, quality, lang);
      const fileSize = media.sizeBytes;
      const rangeHeader = req.headers.range;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Media-Sha256', media.sha256);
      res.setHeader('X-Video-Quality', media.quality);
      res.setHeader('X-Audio-Language', media.language);
      res.setHeader('X-Video-Resolution', `${media.width}x${media.height}`);
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Length, Content-Range, Accept-Ranges, X-Media-Sha256, X-Video-Quality, X-Audio-Language, X-Video-Resolution'
      );

      if (rangeHeader) {
        const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const start = Number(match[1]);
        const end = match[2] ? Math.min(fileSize - 1, Number(match[2])) : fileSize - 1;
        if (start >= fileSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(chunkSize));
        fs.createReadStream(media.filePath, { start, end }).pipe(res);
      } else {
        res.status(200);
        res.setHeader('Content-Length', String(fileSize));
        fs.createReadStream(media.filePath).pipe(res);
      }
    } catch (err) {
      console.error('Media serve error:', err);
      res.status(404).json({ errorCode: 'MEDIA_NOT_FOUND', message: 'Video file could not be generated.' });
    }
  });

  // SSRF-safe streaming proxy for external PeerTube / Archive.org / direct MP4 URLs
  app.get('/api/media/proxy', async (req, res) => {
    try {
      const target = typeof req.query.url === 'string' ? req.query.url : '';
      const parsed = await assertSafeExternalUrl(target);
      const upstreamHeaders: Record<string, string> = {};
      if (typeof req.headers.range === 'string') {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(parsed.toString(), {
        headers: upstreamHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(30000),
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({
          errorCode: 'UPSTREAM_ERROR',
          message: `Upstream media host returned HTTP ${upstream.status}.`,
        });
        return;
      }

      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      if (!ct.startsWith('video/') && !ct.includes('octet-stream')) {
        res.status(415).json({
          errorCode: 'NOT_A_VIDEO',
          message: `Source returned "${ct}" instead of a downloadable video stream.`,
        });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', ct.startsWith('video/') ? ct : 'video/mp4');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const len = upstream.headers.get('content-length');
      if (len) res.setHeader('Content-Length', len);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (err instanceof SourceResolutionError) {
        res.status(err.statusCode).json({ errorCode: err.errorCode, message: err.message });
        return;
      }
      res.status(502).json({ errorCode: 'PROXY_FAILED', message: 'Failed to stream remote video.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`INFINITE REELS server running on http://0.0.0.0:${PORT}`);
    void purgeLegacyAndSilentCache().then((removed) => {
      if (removed > 0) console.log(`Purged ${removed} legacy/silent cached files.`);
      warmDefaultStudioMedia();
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
