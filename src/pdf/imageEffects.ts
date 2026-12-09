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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function renderEffectedImage(
  source: HTMLImageElement,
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
  ctx.imageSmoothingQuality = 'high';

  const sx = crop.cropX * source.naturalWidth;
  const sy = crop.cropY * source.naturalHeight;
  const sw = crop.cropWidth * source.naturalWidth;
  const sh = crop.cropHeight * source.naturalHeight;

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
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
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
