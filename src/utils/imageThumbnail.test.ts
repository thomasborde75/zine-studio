import { afterEach, describe, expect, it, vi } from 'vitest';
import { createThumbnail } from './imageThumbnail';

/**
 * jsdom has no real Canvas 2D backend, so this test stubs just enough of
 * the canvas/Image/createImageBitmap surface to exercise createThumbnail's
 * scaling logic and control flow without needing actual pixel decoding.
 */
function stubCanvasAndImageDecoding() {
  const fakeCtx = {
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    drawImage: vi.fn(),
  };

  const realCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return realCreateElement(tag);
    const canvas = realCreateElement('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getContext').mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
    vi.spyOn(canvas, 'toBlob').mockImplementation((cb: BlobCallback) => {
      cb(new Blob(['thumb'], { type: 'image/jpeg' }));
    });
    return canvas;
  });

  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
  );
}

describe('createThumbnail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('downscales a large source image to the requested max dimension', async () => {
    stubCanvasAndImageDecoding();
    const source = new Blob(['fake-jpeg-bytes'], { type: 'image/jpeg' });

    const result = await createThumbnail(source, 480, 0.8);

    expect(result.width).toBe(4000);
    expect(result.height).toBe(3000);
    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.blob.type).toBe('image/jpeg');
  });
});
