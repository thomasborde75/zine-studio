/**
 * Shared decoded-image cache, keyed by image asset id.
 *
 * Without this cache, every place that needs a given photo (a page
 * element, a page thumbnail, a PDF export pass) would create its own
 * `new Image()` and trigger its own network fetch + decode, even when the
 * exact same asset is already fully decoded elsewhere. With dozens of
 * imported photos and several elements per page, that duplication is a
 * major source of jank and memory churn. This module ensures each asset
 * is decoded at most once and the resulting bitmap is reused everywhere.
 */

const cache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

/** Synchronously returns an already-decoded image, if one is cached. */
export function getCachedImage(assetId: string): HTMLImageElement | undefined {
  return cache.get(assetId);
}

/**
 * Resolves to a decoded image for `assetId`, reusing any in-flight or
 * completed load for the same asset rather than starting a new one.
 */
export function loadImageCached(assetId: string, src: string): Promise<HTMLImageElement> {
  const cached = cache.get(assetId);
  if (cached) return Promise.resolve(cached);

  const inFlight = pending.get(assetId);
  if (inFlight) return inFlight;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      cache.set(assetId, img);
      pending.delete(assetId);
      resolve(img);
    };
    img.onerror = (err) => {
      pending.delete(assetId);
      reject(err);
    };
    img.src = src;
  });
  pending.set(assetId, promise);
  return promise;
}

/** Drops a cached/in-flight image, e.g. after the asset is deleted or replaced. */
export function invalidateCachedImage(assetId: string): void {
  cache.delete(assetId);
  pending.delete(assetId);
}

/** Clears the entire cache — mainly useful for tests. */
export function clearImageCache(): void {
  cache.clear();
  pending.clear();
}
