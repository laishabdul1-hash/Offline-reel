import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Download, HardDrive, X } from 'lucide-react';
import type { AudioLanguage, Channel, StorageBreakdown, VideoQuality } from '../types/reels';
import { getLanguageMeta } from '../constants/languages';
import { getStorageBreakdown } from '../services/offlineDb';

interface DownloadQuantityModalProps {
  channel: Channel | null;
  defaultQuality: VideoQuality;
  preferredLanguage: AudioLanguage;
  maxStorageMb: number;
  onClose: () => void;
  onConfirm: (channel: Channel, quantity: number, quality: VideoQuality) => Promise<void>;
}

type SelectionOption = '10' | '15' | 'full' | 'custom';

const QUALITY_MB_PER_SHORT: Record<VideoQuality, number> = {
  '144p': 0.28,
  '240p': 0.48,
  '360p': 0.82,
  '480p': 1.35,
  original: 2.1,
};

const QUALITY_LABELS: Array<{ value: VideoQuality; label: string; detail: string }> = [
  { value: '144p', label: '144p', detail: 'Ultra-low (~0.28 MB/short)' },
  { value: '240p', label: '240p', detail: 'Data saver (~0.48 MB/short)' },
  { value: '360p', label: '360p', detail: 'Compact HD (~0.82 MB/short)' },
  { value: '480p', label: '480p', detail: 'Crisp SD (~1.35 MB/short)' },
  { value: 'original', label: 'Original quality', detail: 'Source master (~2.1 MB/short)' },
];

export const DownloadQuantityModal: React.FC<DownloadQuantityModalProps> = ({
  channel,
  defaultQuality,
  preferredLanguage,
  maxStorageMb,
  onClose,
  onConfirm,
}) => {
  const [option, setOption] = useState<SelectionOption>('10');
  const [customInput, setCustomInput] = useState('25');
  const [quality, setQuality] = useState<VideoQuality>(defaultQuality);
  const [storage, setStorage] = useState<StorageBreakdown | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!channel) return;
    setOption('10');
    setCustomInput(String(Math.min(25, channel.totalAvailableCount)));
    setQuality(
      channel.availableQualities.includes(defaultQuality)
        ? defaultQuality
        : channel.availableQualities[0] || 'original'
    );
    void getStorageBreakdown().then(setStorage);
  }, [channel, defaultQuality]);

  const parsedCustom = useMemo(() => {
    const n = Number(customInput);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return NaN;
    return n;
  }, [customInput]);

  if (!channel) return null;

  const requestedQuantity =
    option === '10'
      ? Math.min(10, channel.totalAvailableCount)
      : option === '15'
        ? Math.min(15, channel.totalAvailableCount)
        : option === 'full'
          ? channel.totalAvailableCount
          : parsedCustom;

  const isCustomInvalid =
    option === 'custom' &&
    (!Number.isFinite(requestedQuantity) || requestedQuantity < 1);
  const exceedsSource =
    Number.isFinite(requestedQuantity) && requestedQuantity > channel.totalAvailableCount;

  const effectiveCount = Number.isFinite(requestedQuantity) ? Math.max(0, requestedQuantity) : 0;
  const estimatedMb = Number((effectiveCount * QUALITY_MB_PER_SHORT[quality]).toFixed(1));

  const usedMb = storage ? storage.totalAppBytes / (1024 * 1024) : 0;
  const remainingCapMb = Math.max(0, maxStorageMb - usedMb);
  const deviceFreeMb =
    storage?.deviceAvailableBytes != null ? storage.deviceAvailableBytes / (1024 * 1024) : null;
  const effectiveAvailableMb =
    deviceFreeMb !== null ? Math.min(remainingCapMb, deviceFreeMb) : remainingCapMb;

  const exceedsStorage = estimatedMb > effectiveAvailableMb;
  const canConfirm = !isCustomInvalid && !exceedsSource && !exceedsStorage && effectiveCount > 0 && !submitting;

  const handleSubmit = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    try {
      await onConfirm(channel, effectiveCount, quality);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-zinc-700 md:hidden" />

        <div className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold text-white">
              Download Shorts · {channel.name}
            </h2>
            <p className="text-xs text-zinc-400">
              <span className="tabular-nums">{channel.totalAvailableCount.toLocaleString()}</span>{' '}
              videos available · Audio:{' '}
              <span className="font-semibold text-rose-300">
                {getLanguageMeta(preferredLanguage).nativeLabel}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close download options"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Exactly the 4 required Download Quantity options */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-zinc-300">Select Download Quantity</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setOption('10')}
                className={`flex min-h-[64px] items-center justify-between rounded-2xl border p-4 text-left transition-colors ${
                  option === '10'
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div>
                  <p className="text-sm font-bold">OPTION 1: DOWNLOAD 10</p>
                  <p className="text-xs text-zinc-400">First 10 available Shorts</p>
                </div>
                {option === '10' && <Check className="h-5 w-5 text-rose-400" />}
              </button>

              <button
                type="button"
                onClick={() => setOption('15')}
                className={`flex min-h-[64px] items-center justify-between rounded-2xl border p-4 text-left transition-colors ${
                  option === '15'
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div>
                  <p className="text-sm font-bold">OPTION 2: DOWNLOAD 15</p>
                  <p className="text-xs text-zinc-400">First 15 available Shorts</p>
                </div>
                {option === '15' && <Check className="h-5 w-5 text-rose-400" />}
              </button>

              <button
                type="button"
                onClick={() => setOption('full')}
                className={`flex min-h-[64px] items-center justify-between rounded-2xl border p-4 text-left transition-colors ${
                  option === 'full'
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div>
                  <p className="text-sm font-bold">OPTION 3: DOWNLOAD FULL</p>
                  <p className="text-xs text-zinc-400">
                    All <span className="tabular-nums">{channel.totalAvailableCount.toLocaleString()}</span> Shorts
                  </p>
                </div>
                {option === 'full' && <Check className="h-5 w-5 text-rose-400" />}
              </button>

              <button
                type="button"
                onClick={() => setOption('custom')}
                className={`flex min-h-[64px] items-center justify-between rounded-2xl border p-4 text-left transition-colors ${
                  option === 'custom'
                    ? 'border-rose-500 bg-rose-500/10 text-white'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <div>
                  <p className="text-sm font-bold">OPTION 4: CUSTOM DOWNLOAD</p>
                  <p className="text-xs text-zinc-400">Enter 25, 100, 500, or any count</p>
                </div>
                {option === 'custom' && <Check className="h-5 w-5 text-rose-400" />}
              </button>
            </div>
          </div>

          {/* Custom Quantity Input */}
          {option === 'custom' && (
            <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <label htmlFor="custom-download-qty" className="block text-xs font-semibold text-zinc-300">
                Custom Number of Shorts (1 – {channel.totalAvailableCount.toLocaleString()})
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-download-qty"
                  type="number"
                  min={1}
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  className="h-12 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 font-mono-tabular text-base font-semibold text-white focus:border-rose-500 focus:outline-none"
                />
                {[25, 100, 500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={preset > channel.totalAvailableCount}
                    onClick={() => setCustomInput(String(preset))}
                    className="min-h-[48px] rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono-tabular text-xs font-semibold text-zinc-200 hover:border-zinc-700 disabled:opacity-35"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Smart Video Quality Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-zinc-300">Download Video Quality</p>
              {!channel.supportsTranscoding && (
                <span className="text-xs text-amber-400">Source provides original/listed formats only</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {QUALITY_LABELS.map((q) => {
                const supported = channel.availableQualities.includes(q.value);
                return (
                  <button
                    key={q.value}
                    type="button"
                    disabled={!supported}
                    onClick={() => setQuality(q.value)}
                    className={`min-h-[52px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      quality === q.value
                        ? 'border-rose-500 bg-rose-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700'
                    } disabled:opacity-35 disabled:cursor-not-allowed`}
                  >
                    <p className="text-xs font-bold">{q.label}</p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {supported ? q.detail : 'Not offered by source'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Estimated Download Size & Available Storage Telemetry */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
            <div>
              <p className="text-xs text-zinc-400">Estimated Download Size</p>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-white">
                {estimatedMb >= 1024 ? `${(estimatedMb / 1024).toFixed(2)} GB` : `${estimatedMb} MB`}
              </p>
              <p className="text-[11px] text-zinc-500">
                <span className="tabular-nums">{effectiveCount.toLocaleString()}</span> Shorts at {quality}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <HardDrive className="h-3.5 w-3.5" />
                <span>Available Storage</span>
              </div>
              <p className="mt-1 font-mono-tabular text-lg font-bold text-emerald-400">
                {effectiveAvailableMb >= 1024
                  ? `${(effectiveAvailableMb / 1024).toFixed(2)} GB`
                  : `${effectiveAvailableMb.toFixed(0)} MB`}
              </p>
              <p className="text-[11px] text-zinc-500">
                App limit {maxStorageMb} MB ({usedMb.toFixed(1)} MB used)
              </p>
            </div>
          </div>

          {/* Transparent Validation Warnings (never silently truncates custom requests) */}
          {exceedsSource && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p>
                Requested <span className="font-mono-tabular font-semibold">{requestedQuantity}</span> videos,
                but {channel.name} only has{' '}
                <span className="font-mono-tabular font-semibold">{channel.totalAvailableCount}</span>{' '}
                available Shorts. Enter {channel.totalAvailableCount} or fewer, or choose Download Full.
              </p>
            </div>
          )}

          {exceedsStorage && !exceedsSource && (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <p>
                Estimated download ({estimatedMb} MB) exceeds your available storage allocation (
                {effectiveAvailableMb.toFixed(0)} MB). Lower the quantity, choose 144p/240p quality, or
                increase storage allocation in Settings.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 border-t border-zinc-800/80 px-6 py-4 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 px-5 text-sm font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-5 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40 transition-colors"
          >
            <Download className="h-4 w-4" />
            {submitting ? 'Queueing...' : 'Confirm Download'}
          </button>
        </div>
      </div>
    </div>
  );
};
