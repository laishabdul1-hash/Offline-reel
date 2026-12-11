import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';
import { getCachedThumbnailBlob } from '../services/offlineDb';

interface CachedImageProps {
  src: string;
  alt: string;
  className?: string;
}

export const CachedImage: React.FC<CachedImageProps> = ({ src, alt, className = '' }) => {
  const [resolvedSrc, setResolvedSrc] = useState<string>(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setFailed(false);
    setResolvedSrc(src);

    void (async () => {
      if (!src) {
        if (active) setFailed(true);
        return;
      }
      const blob = await getCachedThumbnailBlob(src);
      if (blob && active) {
        createdUrl = URL.createObjectURL(blob);
        setResolvedSrc(createdUrl);
      }
    })();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (failed || !resolvedSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900 text-zinc-500 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
