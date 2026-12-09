/**
 * Renders a lightweight visual preview of a zine page's actual content
 * (images, text, shapes) onto a small canvas, for use in page navigation
 * thumbnails. This is intentionally simplified compared to the full
 * editor/PDF renderers (no grain/halftone/photocopy pixel effects) since
 * it only needs to be legible at a few dozen pixels, not print-accurate.
 */
import { A5_HEIGHT_MM, A5_WIDTH_MM, type Page } from '../models/types';
import { computeImageFit } from './imageFit';

export type ThumbnailImageProvider = (assetId: string) => HTMLImageElement | undefined;

export function renderPageThumbnailDataUrl(
  page: Page,
  getImage: ThumbnailImageProvider,
  widthPx = 96,
): string | undefined {
  const heightPx = Math.round((widthPx * A5_HEIGHT_MM) / A5_WIDTH_MM);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const scale = widthPx / A5_WIDTH_MM;

  ctx.fillStyle = page.background.color || '#f2f0e9';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const sorted = [...page.elements].sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sorted) {
    const x = el.x * scale;
    const y = el.y * scale;
    const w = Math.max(0.5, el.width * scale);
    const h = Math.max(0.5, el.height * scale);

    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    if (el.rotation) ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);

    if (el.type === 'image') {
      const img = getImage(el.assetId);
      if (img && img.naturalWidth > 0) {
        const fit = computeImageFit(el.width, el.height, img.naturalWidth, img.naturalHeight, el.fitMode, {
          cropX: el.cropX,
          cropY: el.cropY,
          cropWidth: el.cropWidth,
          cropHeight: el.cropHeight,
        });
        const sx = fit.srcX * img.naturalWidth;
        const sy = fit.srcY * img.naturalHeight;
        const sw = Math.max(1, fit.srcW * img.naturalWidth);
        const sh = Math.max(1, fit.srcH * img.naturalHeight);
        if (el.effects.grayscale) ctx.filter = 'grayscale(1)';
        try {
          ctx.drawImage(
            img,
            sx,
            sy,
            sw,
            sh,
            fit.destX * scale,
            fit.destY * scale,
            Math.max(0.5, fit.destW * scale),
            Math.max(0.5, fit.destH * scale),
          );
        } catch {
          // Source not fully decoded yet — skip silently, a re-render will
          // pick it up once the shared image cache resolves.
        }
        ctx.filter = 'none';
      } else {
        ctx.fillStyle = '#3a3a38';
        ctx.fillRect(0, 0, w, h);
      }
    } else if (el.type === 'shape') {
      if (el.shapeKind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        if (el.fill !== 'transparent') {
          ctx.fillStyle = el.fill;
          ctx.fill();
        }
      } else if (el.shapeKind === 'line') {
        ctx.strokeStyle = el.stroke !== 'transparent' ? el.stroke : el.fill;
        ctx.lineWidth = Math.max(0.5, el.strokeWidth * scale);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, 0);
        ctx.stroke();
      } else if (el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fillRect(0, 0, w, h);
      }
    } else if (el.type === 'text') {
      ctx.fillStyle = el.color || '#0c0c0c';
      const fontSizePx = Math.max(3, el.fontSize * scale * 1.333);
      ctx.font = `${el.italic ? 'italic ' : ''}${el.fontWeight} ${fontSizePx}px ${el.fontFamily}, sans-serif`;
      ctx.textBaseline = 'top';
      const text = el.uppercase ? el.text.toUpperCase() : el.text;
      const lineHeightPx = fontSizePx * el.lineHeight;
      text.split('\n').forEach((line, i) => {
        if (i * lineHeightPx < h + lineHeightPx) ctx.fillText(line, 0, i * lineHeightPx, w);
      });
    }

    ctx.restore();
  }

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}
