/**
 * Rasterizes a (possibly cropped) source image onto an offscreen canvas,
 * applying non-destructive editorial effects as a final pixel pass. Used by
 * both PDF export engines so exported output matches on-screen intent.
 */
import type { EffectSettings } from '../models/types';

export interface CropRectNormalized {
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
}

/** A drawable source plus its own pixel dimensions (works for both a plain `<img>` and a pre-resized `ImageBitmap`). */
export interface EffectImageSource {
  element: CanvasImageSource;
  width: number;
  height: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Pre-downscales a source photo to roughly the size it'll actually be
 * drawn at before the (potentially expensive) effects/filter pass, using
 * the browser's native `createImageBitmap` resizer. A camera photo (e.g.
 * 24-40MP from a Ricoh GR) placed small on the page previously still got
 * downsampled from its full native resolution in a single
 * `ctx.drawImage(..., { imageSmoothingQuality: 'high' })` call — which is
 * synchronous, blocks the main thread, and scales badly with how large
 * the source is. `createImageBitmap`'s resize is typically much faster
 * (often GPU/thread-assisted) for large downsample ratios, which was the
 * main reason exporting projects with many full-resolution photos felt
 * heavy/slow. Falls back to the original image untouched if the source
 * isn't meaningfully larger than needed, or if `createImageBitmap` isn't
 * available/fails for any reason.
 */
export async function prepareEffectSource(
  htmlImage: HTMLImageElement,
  targetWidthPx: number,
  targetHeightPx: number,
): Promise<EffectImageSource> {
  const nw = htmlImage.naturalWidth;
  const nh = htmlImage.naturalHeight;
  const fallback: EffectImageSource = { element: htmlImage, width: nw, height: nh };
  if (nw <= 0 || nh <= 0 || typeof createImageBitmap !== 'function') return fallback;

  const oversizeFactor = Math.max(nw / Math.max(1, targetWidthPx), nh / Math.max(1, targetHeightPx));
  if (!Number.isFinite(oversizeFactor) || oversizeFactor <= 2) return fallback;

  try {
    // A little larger than the final target so the subsequent crop/effect
    // pass still has enough detail to look sharp, without carrying the
    // full original resolution through the rest of the pipeline.
    const resizeWidth = Math.max(1, Math.round(targetWidthPx * 1.5));
    const resizeHeight = Math.max(1, Math.round(targetHeightPx * 1.5));
    const bitmap = await createImageBitmap(htmlImage, {
      resizeWidth,
      resizeHeight,
      resizeQuality: 'medium',
    });
    return { element: bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    return fallback;
  }
}

export function renderEffectedImage(
  source: EffectImageSource,
  crop: CropRectNormalized,
  effects: EffectSettings,
  outWidthPx: number,
  outHeightPx: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(outWidthPx));
  canvas.height = Math.max(1, Math.round(outHeightPx));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = true;
  // 'medium' instead of 'high': visually indistinguishable at normal print
  // viewing distance but meaningfully faster, especially now that the
  // source has usually already been pre-downscaled by prepareEffectSource.
  ctx.imageSmoothingQuality = 'medium';

  const sx = crop.cropX * source.width;
  const sy = crop.cropY * source.height;
  const sw = crop.cropWidth * source.width;
  const sh = crop.cropHeight * source.height;

  // Base image + grayscale/contrast via the 2D context filter pipeline.
  const filters: string[] = [];
  if (effects.grayscale) filters.push('grayscale(1)');
  if (effects.contrast !== 0) {
    const pct = 100 + effects.contrast;
    filters.push(`contrast(${clamp(pct, 0, 300)}%)`);
  }
  if (effects.photocopy) filters.push('grayscale(1) contrast(260%) brightness(1.1)');
  if (effects.halftone) filters.push('grayscale(1) contrast(140%)');
  ctx.filter = filters.length ? filters.join(' ') : 'none';
  ctx.drawImage(source.element, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  ctx.filter = 'none';

  if (effects.grain > 0) applyGrain(ctx, canvas.width, canvas.height, effects.grain);
  if (effects.halftone) applyHalftoneDots(ctx, canvas.width, canvas.height);
  if (effects.borderWidth > 0) {
    ctx.strokeStyle = effects.borderColor;
    ctx.lineWidth = effects.borderWidth;
    ctx.strokeRect(
      effects.borderWidth / 2,
      effects.borderWidth / 2,
      canvas.width - effects.borderWidth,
      canvas.height - effects.borderWidth,
    );
  }

  return canvas;
}

function applyGrain(ctx: CanvasRenderingContext2D, width: number, height: number, intensity: number) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const amount = (intensity / 100) * 60;
  for (let i = 0; i < data.length; i += 4) {
    const noise = (Math.random() - 0.5) * amount;
    data[i] = clamp(data[i] + noise, 0, 255);
    data[i + 1] = clamp(data[i + 1] + noise, 0, 255);
    data[i + 2] = clamp(data[i + 2] + noise, 0, 255);
  }
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Approximates a halftone print texture by overlaying a sparse dot grid in
 * multiply mode. This is a stylistic approximation, not a true frequency
 * halftone screen.
 */
function applyHalftoneDots(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const cell = Math.max(3, Math.round(Math.min(width, height) / 120));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(12,12,12,0.35)';
  for (let y = 0; y < height; y += cell) {
    for (let x = (y / cell) % 2 === 0 ? 0 : cell / 2; x < width; x += cell) {
      const r = cell * 0.28;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
