import { describe, expect, it, vi, beforeEach } from 'vitest';
import { clearImageCache, getCachedImage, invalidateCachedImage, loadImageCached } from './imageCache';

// jsdom's Image doesn't actually decode anything, but it does fire load/error
// synchronously-ish via microtasks once `src` is assigned, which is enough to
// exercise the cache's dedup/memoisation logic.
function mockSuccessfulImage() {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = '';
    set src(value: string) {
      this._src = value;
      queueMicrotask(() => this.onload?.());
    }
    get src() {
      return this._src;
    }
  }
  vi.stubGlobal('Image', FakeImage);
}

describe('imageCache', () => {
  beforeEach(() => {
    clearImageCache();
    mockSuccessfulImage();
  });

  it('returns undefined for an asset that was never loaded', () => {
    expect(getCachedImage('missing')).toBeUndefined();
  });

  it('caches a decoded image after loadImageCached resolves', async () => {
    const img = await loadImageCached('asset-1', 'blob:fake-url-1');
    expect(img).toBeDefined();
    expect(getCachedImage('asset-1')).toBe(img);
  });

  it('reuses the same in-flight promise for concurrent requests of the same asset', async () => {
    const p1 = loadImageCached('asset-2', 'blob:fake-url-2');
    const p2 = loadImageCached('asset-2', 'blob:fake-url-2');
    const [img1, img2] = await Promise.all([p1, p2]);
    expect(img1).toBe(img2);
  });

  it('invalidateCachedImage removes an asset so it can be reloaded fresh', async () => {
    const img1 = await loadImageCached('asset-3', 'blob:fake-url-3');
    invalidateCachedImage('asset-3');
    expect(getCachedImage('asset-3')).toBeUndefined();
    const img2 = await loadImageCached('asset-3', 'blob:fake-url-3');
    expect(img2).not.toBe(img1);
  });
});
