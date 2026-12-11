import { GoogleGenAI } from '@google/genai';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AudioLanguage, VideoQuality } from '../src/types/reels.js';
import { getEpisodeScript, resolveStudioSeed, type StudioEpisodeScript } from './studioCatalog.js';

const CACHE_DIR = path.resolve(process.cwd(), '.cache', 'media');
const TTS_DIR = path.resolve(process.cwd(), '.cache', 'tts');
const SCRIPTS_DIR = path.resolve(process.cwd(), '.cache', 'scripts');
const POSTER_DIR = path.resolve(process.cwd(), '.cache', 'posters');
const RENDERER_SCRIPT = path.resolve(process.cwd(), 'server', 'sceneRenderer.py');

const QUALITY_PROFILES: Record<
  VideoQuality,
  {
    width: number;
    height: number;
    crf: number;
    maxrate: string;
    bufsize: string;
    audioBitrate: string;
    preset: string;
  }
> = {
  '144p': {
    width: 144,
    height: 256,
    crf: 34,
    maxrate: '130k',
    bufsize: '260k',
    audioBitrate: '48k',
    preset: 'ultrafast',
  },
  '240p': {
    width: 240,
    height: 426,
    crf: 32,
    maxrate: '220k',
    bufsize: '440k',
    audioBitrate: '64k',
    preset: 'ultrafast',
  },
  '360p': {
    width: 360,
    height: 640,
    crf: 30,
    maxrate: '380k',
    bufsize: '760k',
    audioBitrate: '64k',
    preset: 'veryfast',
  },
  '480p': {
    width: 480,
    height: 854,
    crf: 27,
    maxrate: '680k',
    bufsize: '1360k',
    audioBitrate: '96k',
    preset: 'veryfast',
  },
  original: {
    width: 720,
    height: 1280,
    crf: 24,
    maxrate: '1100k',
    bufsize: '2200k',
    audioBitrate: '128k',
    preset: 'veryfast',
  },
};

const TEXT_AI = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Dedicated v1beta client required for speechMetadata/speechConfig
const TTS_AI = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
] as const;

const inFlightVideo = new Map<string, Promise<GeneratedMediaInfo>>();
const inFlightTts = new Map<string, Promise<string | null>>();
const inFlightTrans = new Map<string, Promise<Record<AudioLanguage, string>>>();

export interface GeneratedMediaInfo {
  filePath: string;
  sizeBytes: number;
  sha256: string;
  width: number;
  height: number;
  quality: VideoQuality;
  language: AudioLanguage;
}

function ensureDirs(): void {
  for (const dir of [CACHE_DIR, TTS_DIR, SCRIPTS_DIR, POSTER_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function computeSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function runProcess(cmd: string, args: string[], stdinJson?: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-500)}`));
      }
    });
    if (stdinJson !== undefined) {
      proc.stdin.write(stdinJson);
    }
    proc.stdin.end();
  });
}

function wrapPcmAsWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  if (pcm.byteLength >= 4 && pcm.subarray(0, 4).toString('ascii') === 'RIFF') {
    return pcm;
  }
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([header, pcm]);
}

async function verifyVideoHasNonSilentAudio(filePath: string): Promise<boolean> {
  try {
    const probe = await runProcess('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a',
      '-show_entries',
      'stream=codec_type,channels,sample_rate',
      '-of',
      'csv=p=0',
      filePath,
    ]);
    if (!probe.stdout.trim().includes('audio')) {
      return false;
    }
    const vol = await runProcess('ffmpeg', ['-i', filePath, '-af', 'volumedetect', '-f', 'null', '-']);
    const maxMatch = /max_volume:\s*([-\d.]+)\s*dB/i.exec(vol.stderr);
    if (!maxMatch) return false;
    const maxDb = Number(maxMatch[1]);
    return Number.isFinite(maxDb) && maxDb > -55;
  } catch {
    return false;
  }
}

export async function purgeLegacyAndSilentCache(): Promise<number> {
  ensureDirs();
  let removed = 0;
  try {
    const entries = fs.readdirSync(CACHE_DIR);
    for (const name of entries) {
      const full = path.join(CACHE_DIR, name);
      if (name.startsWith('v3_') || name.startsWith('v4_') || name.includes('.tmp.')) {
        fs.rmSync(full, { recursive: true, force: true });
        removed++;
        continue;
      }
      if (name.endsWith('.mp4')) {
        const hasAudio = await verifyVideoHasNonSilentAudio(full);
        if (!hasAudio) {
          fs.unlinkSync(full);
          removed++;
        }
      }
    }
  } catch (err) {
    console.warn('Cache purge warning:', err instanceof Error ? err.message : err);
  }
  return removed;
}

function parseEpisodeVariant(channelId: string, videoId: string): {
  canonicalId: string;
  variant: number;
  episode: StudioEpisodeScript;
  category: string;
} {
  const seed = resolveStudioSeed(channelId);
  if (!seed) {
    throw new Error(`Unknown channel: ${channelId}`);
  }
  const match = /(\d+)$/.exec(videoId);
  const episodeNum = match ? parseInt(match[1], 10) : 1;
  const variant = ((Math.abs(episodeNum - 1) % seed.episodes.length) + seed.episodes.length) % seed.episodes.length;
  return {
    canonicalId: seed.id,
    variant,
    episode: getEpisodeScript(seed, variant),
    category: seed.category,
  };
}

function isValidLocalizedScript(
  lang: AudioLanguage,
  translated: string | undefined,
  englishSource: string
): boolean {
  if (!translated) return false;
  const trimmed = translated.trim();
  if (trimmed.length < 8) return false;
  if (lang === 'en') return true;
  if (trimmed.toLowerCase() === englishSource.trim().toLowerCase()) return false;
  if (lang === 'hi') {
    return /[\u0900-\u097F]/.test(trimmed);
  }
  if (lang === 'ja') {
    return /[\u3040-\u30ff\u4e00-\u9faf]/.test(trimmed);
  }
  return true;
}

const LANG_SPEECH_HINTS: Record<AudioLanguage, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari, hi-IN)',
  es: 'Spanish (es-ES)',
  fr: 'French (fr-FR)',
  ja: 'Japanese (ja-JP)',
};

async function getLocalizedNarration(
  canonicalId: string,
  variant: number,
  episode: StudioEpisodeScript,
  lang: AudioLanguage
): Promise<{ text: string; isTranslated: boolean }> {
  if (lang === 'en') return { text: episode.narrationScript, isTranslated: true };
  ensureDirs();
  const scriptFile = path.join(SCRIPTS_DIR, `${canonicalId}_ep${variant}.json`);

  if (fs.existsSync(scriptFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(scriptFile, 'utf-8')) as Partial<
        Record<AudioLanguage, string>
      >;
      if (isValidLocalizedScript(lang, parsed[lang], episode.narrationScript)) {
        return { text: parsed[lang]!.trim(), isTranslated: true };
      }
    } catch {
      // regenerate below
    }
  }

  if (!TEXT_AI) return { text: episode.narrationScript, isTranslated: false };

  const existing = inFlightTrans.get(`${canonicalId}_ep${variant}`);
  if (existing) {
    const map = await existing;
    const candidate = map[lang];
    return {
      text: candidate || episode.narrationScript,
      isTranslated: isValidLocalizedScript(lang, candidate, episode.narrationScript),
    };
  }

  const task = (async (): Promise<Record<AudioLanguage, string>> => {
    const fallback: Record<AudioLanguage, string> = {
      en: episode.narrationScript,
      hi: episode.narrationScript,
      es: episode.narrationScript,
      fr: episode.narrationScript,
      ja: episode.narrationScript,
    };
    const translationModels = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'] as const;
    for (const model of translationModels) {
      try {
        const res = await TEXT_AI.models.generateContent({
          model,
          contents:
            `Translate this lively 10-second short video voiceover naturally for spoken narration into Hindi (must be in Devanagari script), Spanish, French, and Japanese. Keep each translation concise (~20-32 words) so it fits inside 11 seconds.\n` +
            `Return strictly JSON {"hi":"...","es":"...","fr":"...","ja":"..."}.\n` +
            `Text: ${episode.narrationScript}`,
          config: { responseMimeType: 'application/json' },
        });
        const parsed = JSON.parse(res.text || '{}') as Partial<Record<AudioLanguage, string>>;
        const hasValidHi = isValidLocalizedScript('hi', parsed.hi, episode.narrationScript);
        const hasValidEs = isValidLocalizedScript('es', parsed.es, episode.narrationScript);
        const hasValidFr = isValidLocalizedScript('fr', parsed.fr, episode.narrationScript);
        const hasValidJa = isValidLocalizedScript('ja', parsed.ja, episode.narrationScript);

        if (hasValidHi || hasValidEs || hasValidFr || hasValidJa) {
          const merged: Record<AudioLanguage, string> = {
            en: episode.narrationScript,
            hi: hasValidHi ? parsed.hi!.trim() : '',
            es: hasValidEs ? parsed.es!.trim() : '',
            fr: hasValidFr ? parsed.fr!.trim() : '',
            ja: hasValidJa ? parsed.ja!.trim() : '',
          };
          fs.writeFileSync(scriptFile, JSON.stringify(merged, null, 2), 'utf-8');
          return merged;
        }
      } catch (err) {
        console.warn(
          `Translation model ${model} failed for ${canonicalId}_ep${variant}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
    return fallback;
  })().finally(() => {
    inFlightTrans.delete(`${canonicalId}_ep${variant}`);
  });

  inFlightTrans.set(`${canonicalId}_ep${variant}`, task);
  const map = await task;
  const candidate = map[lang];
  return {
    text: isValidLocalizedScript(lang, candidate, episode.narrationScript)
      ? candidate!
      : episode.narrationScript,
    isTranslated: isValidLocalizedScript(lang, candidate, episode.narrationScript),
  };
}

async function getOrCreateVoiceoverWav(
  canonicalId: string,
  variant: number,
  episode: StudioEpisodeScript,
  lang: AudioLanguage
): Promise<{ wavPath: string | null; isTranslated: boolean }> {
  ensureDirs();
  const localized = await getLocalizedNarration(canonicalId, variant, episode, lang);
  const key = `${canonicalId}_ep${variant}_${lang}`;
  const outWav = path.join(TTS_DIR, `${key}.wav`);

  if (localized.isTranslated && fs.existsSync(outWav) && fs.statSync(outWav).size > 2000) {
    return { wavPath: outWav, isTranslated: true };
  }
  if (lang === 'en') {
    const legacyEnWav = path.join(TTS_DIR, `${canonicalId}_ep${variant}.wav`);
    if (fs.existsSync(legacyEnWav) && fs.statSync(legacyEnWav).size > 2000) {
      return { wavPath: legacyEnWav, isTranslated: true };
    }
  }

  if (!TTS_AI || !localized.isTranslated) {
    return { wavPath: null, isTranslated: false };
  }

  const existing = inFlightTts.get(key);
  if (existing) {
    const p = await existing;
    return { wavPath: p, isTranslated: Boolean(p) };
  }

  const task = (async (): Promise<string | null> => {
    try {
      const spokenText = localized.text;
      const langHint = LANG_SPEECH_HINTS[lang] || lang;
      for (const model of TTS_MODELS) {
        try {
          const part: { text: string; speechMetadata?: { style: string } } =
            model === 'gemini-2.5-flash-preview-tts'
              ? { text: spokenText }
              : {
                  text: spokenText,
                  speechMetadata: {
                    style: `${episode.voiceStyle}. Speak fluently and clearly in ${langHint}.`,
                  },
                };

          const response = await TTS_AI.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [part] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: episode.voiceName },
                },
              },
            },
          });

          const b64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (!b64) continue;
          const rawBuf = Buffer.from(b64, 'base64');
          if (rawBuf.byteLength < 1000) continue;
          const wavBuf = wrapPcmAsWav(rawBuf, 24000, 1, 16);
          const tmpWav = path.join(TTS_DIR, `${key}.${process.pid}.${Date.now()}.tmp.wav`);
          fs.writeFileSync(tmpWav, wavBuf);
          fs.renameSync(tmpWav, outWav);
          return outWav;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`TTS model ${model} skipped for ${key}:`, msg.slice(0, 140));
        }
      }
      return null;
    } finally {
      inFlightTts.delete(key);
    }
  })();

  inFlightTts.set(key, task);
  const wavPath = await task;
  return { wavPath, isTranslated: Boolean(wavPath) };
}

export async function getOrCreateStudioPoster(channelId: string, videoId: string): Promise<string> {
  ensureDirs();
  const { canonicalId, variant, episode, category } = parseEpisodeVariant(channelId, videoId);
  const outSvg = path.join(POSTER_DIR, `v4_${canonicalId}_ep${variant}.svg`);
  if (fs.existsSync(outSvg) && fs.statSync(outSvg).size > 300) {
    return fs.readFileSync(outSvg, 'utf-8');
  }
  const spec = JSON.stringify({
    category,
    topic: episode.topic,
    subtitle: episode.subtitle,
    visualMode: episode.visualMode,
    scenes: episode.scenes,
    keyFacts: episode.keyFacts,
    musicPreset: episode.musicPreset,
    bpm: episode.bpm,
    palette: episode.palette,
    duration: 12.0,
  });
  const { stdout: svg } = await runProcess('python3', [RENDERER_SCRIPT, 'poster'], spec);
  fs.writeFileSync(outSvg, svg, 'utf-8');
  return svg;
}

export async function getOrCreateStudioVideo(
  channelId: string,
  videoId: string,
  quality: VideoQuality,
  lang: AudioLanguage = 'en'
): Promise<GeneratedMediaInfo> {
  ensureDirs();
  const { canonicalId, variant, episode, category } = parseEpisodeVariant(channelId, videoId);
  const profile = QUALITY_PROFILES[quality] || QUALITY_PROFILES['360p'];
  const voCacheKey = `v5_${canonicalId}_ep${variant}_${lang}_${quality}_vo`;
  const voOutPath = path.join(CACHE_DIR, `${voCacheKey}.mp4`);

  if (fs.existsSync(voOutPath)) {
    const stat = fs.statSync(voOutPath);
    if (stat.size > 15_000) {
      const sha256 = await computeSha256(voOutPath);
      return {
        filePath: voOutPath,
        sizeBytes: stat.size,
        sha256,
        width: profile.width,
        height: profile.height,
        quality,
        language: lang,
      };
    }
  }

  const inFlightKey = `v5_${canonicalId}_ep${variant}_${lang}_${quality}`;
  const existingPromise = inFlightVideo.get(inFlightKey);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<GeneratedMediaInfo> => {
    const workDir = path.join(CACHE_DIR, `tmp_${inFlightKey}_${process.pid}_${Date.now()}`);
    const framesDir = path.join(workDir, 'frames');
    const tmpMp4 = path.join(CACHE_DIR, `${inFlightKey}.${process.pid}.${Date.now()}.tmp.mp4`);

    try {
      fs.mkdirSync(framesDir, { recursive: true });
      const musicWav = path.join(workDir, 'music.wav');
      const specJson = JSON.stringify({
        category,
        topic: episode.topic,
        subtitle: episode.subtitle,
        visualMode: episode.visualMode,
        scenes: episode.scenes,
        keyFacts: episode.keyFacts,
        musicPreset: episode.musicPreset,
        bpm: episode.bpm,
        palette: episode.palette,
        duration: 12.0,
      });

      const renderFps = quality === 'original' || quality === '480p' ? 10 : 8;
      const [, , ttsResult] = await Promise.all([
        runProcess('python3', [RENDERER_SCRIPT, 'audio', musicWav], specJson),
        runProcess(
          'python3',
          [
            RENDERER_SCRIPT,
            'frames',
            framesDir,
            String(profile.width),
            String(profile.height),
            String(renderFps),
          ],
          specJson
        ),
        getOrCreateVoiceoverWav(canonicalId, variant, episode, lang),
      ]);

      const ttsWavPath = ttsResult.wavPath;
      const hasTts = Boolean(ttsWavPath && ttsResult.isTranslated && fs.existsSync(ttsWavPath));
      const finalOutPath = hasTts
        ? voOutPath
        : path.join(CACHE_DIR, `v5_${canonicalId}_ep${variant}_${lang}_${quality}_mx.mp4`);

      const isMusicChannel = episode.visualMode.startsWith('music-');
      const ffmpegArgs: string[] = [
        '-y',
        '-framerate',
        String(renderFps),
        '-i',
        path.join(framesDir, 'f_%04d.svg'),
        '-i',
        musicWav,
      ];

      let filterComplex = '';
      if (hasTts && ttsWavPath) {
        ffmpegArgs.push('-i', ttsWavPath);
        const musicVol = isMusicChannel ? '1.38' : '0.78';
        const voiceVol = isMusicChannel ? '1.72' : '2.15';
        filterComplex =
          `[1:a]volume=${musicVol}[m];` +
          `[2:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=12,atrim=0:12,volume=${voiceVol}[v_tts];` +
          `[m][v_tts]amix=inputs=2:duration=first:dropout_transition=0.25:normalize=0[a_raw];` +
          `[a_raw]acompressor=threshold=-16dB:ratio=3:attack=12:release=140:makeup=5dB,alimiter=limit=0.98[aout]`;
      } else {
        filterComplex = `[1:a]volume=1.55,acompressor=threshold=-16dB:ratio=3:attack=12:release=140:makeup=4dB,alimiter=limit=0.98[aout]`;
      }

      if (isMusicChannel) {
        const waveH = Math.max(28, Math.round(profile.height * 0.1));
        const waveY = Math.round(profile.height * 0.62);
        filterComplex +=
          `;[aout]asplit=2[afinal][awave];` +
          `[awave]showwaves=s=${profile.width}x${waveH}:mode=cline:rate=16:colors=white@0.85|0xf43f5e@0.95[wavev];` +
          `[0:v]fps=20[vbase];` +
          `[vbase][wavev]overlay=0:${waveY},format=yuv420p[vout]`;
      } else {
        filterComplex += `;[aout]acopy[afinal];[0:v]fps=20,format=yuv420p[vout]`;
      }

      ffmpegArgs.push(
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-map',
        '[afinal]',
        '-t',
        '12',
        '-c:v',
        'libx264',
        '-preset',
        profile.preset,
        '-crf',
        String(profile.crf),
        '-maxrate',
        profile.maxrate,
        '-bufsize',
        profile.bufsize,
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        profile.audioBitrate,
        '-ar',
        '44100',
        '-ac',
        '2',
        tmpMp4
      );

      await runProcess('ffmpeg', ffmpegArgs);

      const audioValid = await verifyVideoHasNonSilentAudio(tmpMp4);
      if (!audioValid) {
        throw new Error('Generated video failed non-silent audio verification.');
      }

      fs.renameSync(tmpMp4, finalOutPath);
      const stat = fs.statSync(finalOutPath);
      const sha256 = await computeSha256(finalOutPath);
      return {
        filePath: finalOutPath,
        sizeBytes: stat.size,
        sha256,
        width: profile.width,
        height: profile.height,
        quality,
        language: lang,
      };
    } finally {
      if (fs.existsSync(tmpMp4)) {
        try {
          fs.unlinkSync(tmpMp4);
        } catch {
          // ignore
        }
      }
      if (fs.existsSync(workDir)) {
        try {
          fs.rmSync(workDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
      inFlightVideo.delete(inFlightKey);
    }
  })();

  inFlightVideo.set(inFlightKey, task);
  return task;
}

export function warmDefaultStudioMedia(): void {
  const warmTargets: Array<{ channelId: string; videoId: string; quality: VideoQuality; lang: AudioLanguage }> = [
    { channelId: 'earth-science-academy', videoId: 'earth-science-academy-short-0001', quality: '360p', lang: 'en' },
    { channelId: 'toonverse-cartoons', videoId: 'toonverse-cartoons-short-0001', quality: '360p', lang: 'en' },
    { channelId: 'pulsewave-music', videoId: 'pulsewave-music-short-0001', quality: '360p', lang: 'en' },
  ];
  for (const target of warmTargets) {
    void getOrCreateStudioVideo(target.channelId, target.videoId, target.quality, target.lang).catch((err) => {
      console.warn('Warm media error:', err instanceof Error ? err.message : err);
    });
  }
}
