import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Download,
  LogIn,
  LogOut,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { AudioLanguage, Channel, DownloadSettings, DownloadTask, VideoQuality } from '../types/reels';
import { AUDIO_LANGUAGES } from '../constants/languages';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface ProfileSettingsViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  settings: DownloadSettings;
  onUpdateSettings: (next: DownloadSettings) => Promise<void>;
  onChangeLanguage: (lang: AudioLanguage) => Promise<void>;
  channels: Channel[];
  tasks: DownloadTask[];
  onDownloadAllChannels: () => Promise<void>;
}

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-3.5">
    <div className="min-w-0">
      <p className="text-sm font-medium text-zinc-100">{label}</p>
      <p className="text-xs text-zinc-400">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-rose-500' : 'bg-zinc-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  user,
  authReady,
  onSignIn,
  onSignOut,
  settings,
  onUpdateSettings,
  onChangeLanguage,
  channels,
  tasks,
  onDownloadAllChannels,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [queueingAll, setQueueingAll] = useState(false);

  const patch = (partial: Partial<DownloadSettings>) => {
    void onUpdateSettings({ ...settings, ...partial });
  };

  // Combined download progress for Download All Channels summary
  const totalBytes = tasks.reduce((s, t) => s + Math.max(t.totalBytes, t.bytesReceived), 0);
  const doneBytes = tasks.reduce((s, t) => s + t.bytesReceived, 0);
  const combinedPct = totalBytes > 0 ? Math.min(100, Math.round((doneBytes / totalBytes) * 100)) : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pt-4 pb-24 md:px-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Profile & Download Automation</h1>
        <p className="text-sm text-zinc-400">
          Sync subscriptions with Firebase, toggle Offline Mode, and configure the native-grade download engine
        </p>
      </div>

      {/* Account & App Install Card */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-full object-cover ring-1 ring-zinc-700"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 text-sm font-bold text-zinc-200">
                {(user?.displayName || 'G').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">
                {user ? user.displayName || 'Signed-in Creator' : 'Local Offline Profile'}
              </p>
              <p className="truncate text-xs text-zinc-400">
                {user ? 'Synced with Firebase Firestore' : 'Sign in with Google to sync preferences'}
              </p>
            </div>
          </div>

          {authReady && (
            <div>
              {user ? (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
                >
                  <LogIn className="h-4 w-4" />
                  Sign In with Google
                </button>
              )}
            </div>
          )}
        </div>

        {/* Offline Mode & Install App Card */}
        <div className="flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-800 text-rose-400">
                <WifiOff className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Complete Offline Mode</p>
                <p className="text-xs text-zinc-400">
                  Play strictly from downloaded device storage
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.offlineMode}
              onClick={() => patch({ offlineMode: !settings.offlineMode })}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                settings.offlineMode ? 'bg-rose-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  settings.offlineMode ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white hover:bg-rose-600"
              >
                <Smartphone className="h-4 w-4" />
                Install App
              </button>
            )}
            {!isInstalled && !isInstallable && (
              <button
                type="button"
                onClick={() => setShowInstallGuide(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 text-xs font-semibold text-zinc-200 hover:bg-zinc-900"
              >
                <Smartphone className="h-4 w-4 text-rose-400" />
                {isIOS ? 'Install on iOS' : 'Install Web App on Mobile'}
              </button>
            )}
            {isInstalled && (
              <span className="text-xs font-medium text-emerald-400">
                Installed as standalone app
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Master Button: DOWNLOAD ALL CHANNELS */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Batch Channel Sync</h2>
            <p className="text-xs text-zinc-400">
              Queue all {channels.length} added channels using each channel&apos;s configured download
              quantity
            </p>
          </div>
          <button
            type="button"
            disabled={channels.length === 0 || queueingAll || settings.offlineMode}
            onClick={async () => {
              setQueueingAll(true);
              try {
                await onDownloadAllChannels();
              } finally {
                setQueueingAll(false);
              }
            }}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-rose-500 px-5 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {queueingAll ? 'Queueing Channels...' : 'DOWNLOAD ALL CHANNELS'}
          </button>
        </div>

        {tasks.length > 0 && (
          <div className="space-y-3 border-t border-zinc-800/80 pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Combined Batch Progress</span>
              <span className="font-mono-tabular font-semibold text-white">{combinedPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full bg-rose-500" style={{ width: `${combinedPct}%` }} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {channels.map((ch) => {
                const chTasks = tasks.filter((t) => t.channelId === ch.id);
                if (chTasks.length === 0) return null;
                const chTotal = chTasks.reduce((s, t) => s + Math.max(t.totalBytes, t.bytesReceived), 0);
                const chDone = chTasks.reduce((s, t) => s + t.bytesReceived, 0);
                const chPct = chTotal > 0 ? Math.round((chDone / chTotal) * 100) : 0;
                return (
                  <div key={ch.id} className="rounded-xl bg-zinc-950/80 px-3 py-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-zinc-200">{ch.name}</span>
                      <span className="font-mono-tabular text-zinc-400">{chPct}%</span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div className="h-full bg-emerald-500" style={{ width: `${chPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Automatic Channel Download Settings */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-white">
          Automatic Channel Download Settings
        </h2>

        <div className="divide-y divide-zinc-800/80">
          <ToggleRow
            label="Auto Download"
            description="Automatically queue downloads when new channels or Shorts are synced"
            checked={settings.autoDownload}
            onChange={(v) => patch({ autoDownload: v })}
          />
          <ToggleRow
            label="Download all added channels"
            description="Include every subscribed channel in automatic sync cycles"
            checked={settings.downloadAllChannels}
            onChange={(v) => patch({ downloadAllChannels: v })}
          />
          <ToggleRow
            label="Automatically download newly available videos"
            description="Fetch new Shorts published by subscribed channels when online"
            checked={settings.autoDownloadNewVideos}
            onChange={(v) => patch({ autoDownloadNewVideos: v })}
          />
          <ToggleRow
            label="Download only on Wi-Fi"
            description="Defer background video transfers until Wi-Fi connectivity is detected"
            checked={settings.wifiOnly}
            onChange={(v) => patch({ wifiOnly: v })}
          />
          <ToggleRow
            label="Allow mobile data"
            description="Permit queued downloads over cellular networks when Wi-Fi is unavailable"
            checked={settings.allowMobileData}
            onChange={(v) => patch({ allowMobileData: v })}
          />
          <ToggleRow
            label="Automatic low-data mode"
            description="Prefer 240p/144p compressed formats when available to save bandwidth"
            checked={settings.lowDataMode}
            onChange={(v) => patch({ lowDataMode: v })}
          />
          <ToggleRow
            label="Automatic retry"
            description="Retry temporary network interruptions up to 3 times with backoff"
            checked={settings.autoRetry}
            onChange={(v) => patch({ autoRetry: v })}
          />
          <ToggleRow
            label="Pause downloads when battery is low"
            description="Pause queue automatically when battery drops below 15% and unplugged"
            checked={settings.pauseOnLowBattery}
            onChange={(v) => patch({ pauseOnLowBattery: v })}
          />
          <ToggleRow
            label="Pause when storage is insufficient"
            description="Stop active transfers before reaching maximum storage allocation"
            checked={settings.pauseOnLowStorage}
            onChange={(v) => patch({ pauseOnLowStorage: v })}
          />
        </div>

        {/* Numeric, Language & Quality Controls */}
        <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="preferred-language-select" className="block text-xs font-semibold text-zinc-300">
              Video Audio Language
            </label>
            <select
              id="preferred-language-select"
              value={settings.preferredLanguage}
              onChange={(e) => void onChangeLanguage(e.target.value as AudioLanguage)}
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-white focus:border-rose-500 focus:outline-none"
            >
              {AUDIO_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel} ({lang.label})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="default-quality-select" className="block text-xs font-semibold text-zinc-300">
              Default Video Quality
            </label>
            <select
              id="default-quality-select"
              value={settings.defaultQuality}
              onChange={(e) => patch({ defaultQuality: e.target.value as VideoQuality })}
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-white focus:border-rose-500 focus:outline-none"
            >
              <option value="144p">144p (~0.28 MB)</option>
              <option value="240p">240p (~0.48 MB)</option>
              <option value="360p">360p (~0.82 MB)</option>
              <option value="480p">480p (~1.35 MB)</option>
              <option value="original">Original quality</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="concurrency-select" className="block text-xs font-semibold text-zinc-300">
              Max Simultaneous Downloads
            </label>
            <select
              id="concurrency-select"
              value={settings.maxSimultaneousDownloads}
              onChange={(e) => patch({ maxSimultaneousDownloads: Number(e.target.value) })}
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono-tabular text-sm text-white focus:border-rose-500 focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} parallel streams
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="max-storage-input" className="block text-xs font-semibold text-zinc-300">
              Max Storage Allocation (MB)
            </label>
            <input
              id="max-storage-input"
              type="number"
              min={500}
              max={102400}
              step={256}
              value={settings.maxStorageMb}
              onChange={(e) => {
                const v = Math.min(102400, Math.max(500, Number(e.target.value) || 500));
                patch({ maxStorageMb: v });
              }}
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono-tabular text-sm text-white focus:border-rose-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Mobile Web App Install Guide Modal */}
      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-zinc-950 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Install INFINITE REELS</h3>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-sm leading-relaxed text-zinc-300">
                1. Tap the <strong>Share</strong> button in your Safari toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-zinc-300">
                1. Open your published app link directly in <strong>Chrome</strong> on Android (not inside an iframe).
                <br />
                2. Tap the <strong>⋮</strong> browser menu and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
