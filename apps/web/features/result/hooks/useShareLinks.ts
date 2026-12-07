'use client';

import { useState, useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

export function useShareLinks(path: string, imagePath: string) {
  const origin = useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => '',
  );
  const [copied, setCopied] = useState(false);
  const url = `${origin}${path}`;
  const encoded = encodeURIComponent(url);

  const copy = () => {
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const nativeShare = () => {
    if (typeof navigator.share === 'function') void navigator.share({ url }).catch(() => undefined);
    else copy();
  };

  return {
    url,
    imageUrl: imagePath,
    facebookUrl: `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
    xUrl: `https://x.com/intent/post?url=${encoded}`,
    copied,
    copy,
    nativeShare,
  };
}
