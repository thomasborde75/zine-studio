import { describe, expect, it } from 'vitest';
import { computeImageFit } from './imageFit';

describe('computeImageFit — contain mode', () => {
  it('letterboxes a portrait photo inside a square frame, centered, no distortion', () => {
    // Portrait 2:3 photo (e.g. 2000x3000) inside a 100x100 square frame.
    const fit = computeImageFit(100, 100, 2000, 3000, 'contain');
    // Height-constrained: scale = 100/3000, destH = 100, destW = 2000*(100/3000) = 66.67
    expect(fit.destH).toBeCloseTo(100, 1);
    expect(fit.destW).toBeCloseTo(66.67, 1);
    // Centered horizontally.
    expect(fit.destX).toBeCloseTo((100 - fit.destW) / 2, 1);
    expect(fit.destY).toBeCloseTo(0, 1);
    // Whole image shown, no crop.
    expect(fit).toMatchObject({ srcX: 0, srcY: 0, srcW: 1, srcH: 1 });
  });

  it('letterboxes a landscape photo inside a square frame, centered, no distortion', () => {
    const fit = computeImageFit(100, 100, 3000, 2000, 'contain');
    expect(fit.destW).toBeCloseTo(100, 1);
    expect(fit.destH).toBeCloseTo(66.67, 1);
    expect(fit.destY).toBeCloseTo((100 - fit.destH) / 2, 1);
    expect(fit.destX).toBeCloseTo(0, 1);
    expect(fit).toMatchObject({ srcX: 0, srcY: 0, srcW: 1, srcH: 1 });
  });

  it('exactly fills a frame matching the photo aspect ratio (no letterboxing)', () => {
    const fit = computeImageFit(80, 60, 4000, 3000, 'contain'); // both 4:3
    expect(fit.destW).toBeCloseTo(80, 1);
    expect(fit.destH).toBeCloseTo(60, 1);
    expect(fit.destX).toBeCloseTo(0, 1);
    expect(fit.destY).toBeCloseTo(0, 1);
  });

  it('never stretches a square photo into a non-square frame', () => {
    const fit = computeImageFit(148, 210, 2000, 2000, 'contain');
    // Width-constrained since frame is much taller/narrower than the image's own ratio allows at full height.
    expect(fit.destW).toBeCloseTo(fit.destH, 1); // square photo stays square
    expect(fit.destW).toBeLessThanOrEqual(148);
    expect(fit.destH).toBeLessThanOrEqual(210);
  });

  it('ignores any stored crop entirely in contain mode', () => {
    const fit = computeImageFit(100, 50, 2000, 1000, 'contain', {
      cropX: 0.3,
      cropY: 0.3,
      cropWidth: 0.2,
      cropHeight: 0.2,
    });
    expect(fit).toMatchObject({ srcX: 0, srcY: 0, srcW: 1, srcH: 1 });
  });
});

describe('computeImageFit — cover mode', () => {
  it('auto-centers a crop matching the frame aspect when no manual crop was set (wide image, square frame)', () => {
    const fit = computeImageFit(100, 100, 4000, 2000, 'cover'); // 2:1 image into 1:1 frame
    expect(fit.destX).toBe(0);
    expect(fit.destY).toBe(0);
    expect(fit.destW).toBe(100);
    expect(fit.destH).toBe(100);
    // Crops left/right, keeps full height.
    expect(fit.srcH).toBeCloseTo(1, 5);
    expect(fit.srcW).toBeCloseTo(0.5, 5);
    expect(fit.srcX).toBeCloseTo(0.25, 5);
  });

  it('auto-centers a crop matching the frame aspect when no manual crop was set (tall image, wide frame)', () => {
    const fit = computeImageFit(200, 50, 1000, 4000, 'cover'); // 1:4 image into 4:1 frame
    expect(fit.srcW).toBeCloseTo(1, 5);
    expect(fit.srcH).toBeCloseTo(0.0625, 5);
    expect(fit.srcY).toBeCloseTo(0.46875, 5);
  });

  it('fills the frame exactly with no cropping when aspect ratios already match', () => {
    const fit = computeImageFit(80, 60, 4000, 3000, 'cover');
    expect(fit.srcX).toBeCloseTo(0, 5);
    expect(fit.srcY).toBeCloseTo(0, 5);
    expect(fit.srcW).toBeCloseTo(1, 5);
    expect(fit.srcH).toBeCloseTo(1, 5);
  });

  it('respects an explicit manual crop instead of recomputing an auto-crop', () => {
    const manualCrop = { cropX: 0.1, cropY: 0.2, cropWidth: 0.5, cropHeight: 0.4 };
    const fit = computeImageFit(100, 100, 4000, 2000, 'cover', manualCrop);
    expect(fit).toMatchObject({
      destX: 0,
      destY: 0,
      destW: 100,
      destH: 100,
      srcX: 0.1,
      srcY: 0.2,
      srcW: 0.5,
      srcH: 0.4,
    });
  });

  it('always fills the destination frame completely (no letterboxing in cover mode)', () => {
    const fit = computeImageFit(148, 210, 999, 111, 'cover');
    expect(fit.destW).toBe(148);
    expect(fit.destH).toBe(210);
    expect(fit.destX).toBe(0);
    expect(fit.destY).toBe(0);
  });
});

describe('computeImageFit — defensive fallback', () => {
  it('falls back to filling the frame when natural dimensions are not yet known', () => {
    const fit = computeImageFit(50, 80, 0, 0, 'contain');
    expect(fit.destW).toBe(50);
    expect(fit.destH).toBe(80);
  });
});
