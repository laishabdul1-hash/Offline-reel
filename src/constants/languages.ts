import type { AudioLanguage } from '../types/reels.js';

export interface LanguageOption {
  code: AudioLanguage;
  label: string;
  nativeLabel: string;
}

export const AUDIO_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
];

const VALID_LANGS = new Set<AudioLanguage>(['en', 'hi', 'es', 'fr', 'ja']);

export function isValidAudioLanguage(val: unknown): val is AudioLanguage {
  return typeof val === 'string' && VALID_LANGS.has(val as AudioLanguage);
}

export function getLanguageMeta(code: AudioLanguage): LanguageOption {
  return AUDIO_LANGUAGES.find((l) => l.code === code) || AUDIO_LANGUAGES[0];
}

export function withLanguageQuery(url: string, lang: AudioLanguage): string {
  if (!url || !url.startsWith('/api/media/video/')) return url;
  const [base, qs = ''] = url.split('?');
  const params = new URLSearchParams(qs);
  params.set('lang', lang);
  return `${base}?${params.toString()}`;
}
