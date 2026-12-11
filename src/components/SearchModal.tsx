import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, Search, X } from 'lucide-react';
import type { ShortVideo } from '../types/reels';
import { CachedImage } from './CachedImage';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  videos: ShortVideo[];
  downloadedIds: Set<string>;
  onSelectVideo: (videoIndex: number) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  videos,
  downloadedIds,
  onSelectVideo,
}) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return videos.slice(0, 20).map((v, idx) => ({ video: v, idx }));
    const matched: Array<{ video: ShortVideo; idx: number }> = [];
    videos.forEach((v, idx) => {
      if (
        v.title.toLowerCase().includes(q) ||
        v.channelName.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        (v.category && v.category.toLowerCase().includes(q))
      ) {
        matched.push({ video: v, idx });
      }
    });
    return matched.slice(0, 40);
  }, [query, videos]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 p-4 pt-14 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-zinc-800/80 px-4 py-3">
          <Search className="h-5 w-5 text-zinc-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Shorts by title, category, or channel..."
            className="h-10 flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-zinc-900 overflow-y-auto p-2">
          {results.length === 0 ? (
            <p className="py-12 text-center text-sm text-zinc-500">
              No Shorts match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            results.map(({ video, idx }) => (
              <button
                key={video.id}
                type="button"
                onClick={() => {
                  onSelectVideo(idx);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-zinc-900 transition-colors"
              >
                <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                  <CachedImage
                    src={video.thumbnailUrl}
                    alt={video.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <Play className="h-3.5 w-3.5 fill-white text-white" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{video.title}</p>
                  <p className="truncate text-xs text-zinc-400">
                    {video.channelName}
                    {video.category && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-rose-400">{video.category}</span>
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono-tabular">{video.durationSec}s</span>
                  </p>
                </div>
                {downloadedIds.has(video.id) && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
