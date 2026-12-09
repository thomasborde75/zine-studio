import { useEffect, useState } from 'react';
import { getCachedImage, loadImageCached } from './imageCache';

/**
 * Loads an HTMLImageElement for use with Konva's <Image> component.
 * Returns undefined while loading or on failure.
 *
 * When `cacheKey` (typically the image asset id) is provided, decoded
 * images are shared across every usage of the same asset (multiple page
 * elements, page thumbnails, etc.) via the module-level image cache,
 * instead of each consumer re-fetching and re-decoding the same bytes.
 */
export function useHTMLImage(
  src: string | undefined,
  cacheKey?: string,
): HTMLImageElement | undefined {
  const [image, setImage] = useState<HTMLImageElement | undefined>(() =>
    cacheKey ? getCachedImage(cacheKey) : undefined,
  );

  useEffect(() => {
    if (!src) {
      setImage(undefined);
      return;
    }

    if (cacheKey) {
      const cached = getCachedImage(cacheKey);
      if (cached) {
        setImage(cached);
        return;
      }
      let cancelled = false;
      loadImageCached(cacheKey, src)
        .then((img) => {
          if (!cancelled) setImage(img);
        })
        .catch(() => {
          if (!cancelled) setImage(undefined);
        });
      return () => {
        cancelled = true;
      };
    }

    // No cache key available — fall back to an uncached one-off load.
    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, cacheKey]);

  return image;
}
