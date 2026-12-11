/**
 * Shared renderer that draws a single zine Page's elements onto a region of
 * a PDF page, used by both the reading and print export engines so visual
 * output stays consistent between the two.
 */
import { PDFDocument, PDFPage, degrees, rgb } from 'pdf-lib';
import type { ImageElement, Page, ShapeElement, TextElement, ZineElement } from '../models/types';
import { A5_HEIGHT_MM, A5_WIDTH_MM } from '../models/types';
import { mmToPt } from './geometry';
import { resolveFont } from './fonts';
import { renderEffectedImage, prepareEffectSource } from './imageEffects';
import { createGrainCanvas } from '../utils/grainTexture';
import { computeImageFit } from '../utils/imageFit';

export interface ImageSource {
  htmlImage: HTMLImageElement;
}

export type ImageProvider = (assetId: string) => ImageSource | undefined;

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const bigint = parseInt(
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean,
    16,
  );
  return rgb(((bigint >> 16) & 255) / 255, ((bigint >> 8) & 255) / 255, (bigint & 255) / 255);
}

export interface RenderQualityOptions {
  /** Rasterization resolution for photos, in pixels per inch at their final printed size. */
  imageDpi?: number;
  /** JPEG quality (0-1) used when encoding rasterized photos. */
  jpegQuality?: number;
}

const DEFAULT_IMAGE_DPI = 300;
const DEFAULT_JPEG_QUALITY = 0.88;

/**
 * Draws `page` (an A5, 148x210mm, zine page) into a rectangular region of
 * `pdfPage`. `regionTopLeftMm` is given in a top-left-origin coordinate
 * space matching `sheetHeightMm`; `rotation` of 180 flips element placement
 * within the A5 bounding box (used for print imposition), content remains
 * true-size (no scaling) to preserve exact print dimensions.
 */
export async function drawZinePageIntoRegion(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  page: Page,
  sheetHeightMm: number,
  regionTopLeftMm: { x: number; y: number },
  rotation: 0 | 180,
  imageProvider: ImageProvider,
  quality: RenderQualityOptions = {},
): Promise<void> {
  const W = A5_WIDTH_MM;
  const H = A5_HEIGHT_MM;

  const toAbsoluteRect = (x: number, y: number, width: number, height: number) => {
    const ex = rotation === 180 ? W - x - width : x;
    const ey = rotation === 180 ? H - y - height : y;
    const absXmm = regionTopLeftMm.x + ex;
    const absYmmFromTop = regionTopLeftMm.y + ey;
    const absYFromBottomPt = mmToPt(sheetHeightMm - absYmmFromTop - height);
    return { xPt: mmToPt(absXmm), yPt: absYFromBottomPt, widthPt: mmToPt(width), heightPt: mmToPt(height) };
  };

  // Page background.
  const bgRect = toAbsoluteRect(0, 0, W, H);
  pdfPage.drawRectangle({
    x: bgRect.xPt,
    y: bgRect.yPt,
    width: bgRect.widthPt,
    height: bgRect.heightPt,
    color: hexToRgb(page.background.color),
  });

  const sorted = [...page.elements].sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sorted) {
    const effRotation = (el.rotation + (rotation === 180 ? 180 : 0)) % 360;

    if (el.type === 'image') {
      await drawImageElement(pdfDoc, pdfPage, el, toAbsoluteRect, effRotation, imageProvider, quality);
    } else if (el.type === 'text') {
      const rect = toAbsoluteRect(el.x, el.y, el.width, el.height);
      await drawTextElement(pdfDoc, pdfPage, el, rect, effRotation);
    } else {
      const rect = toAbsoluteRect(el.x, el.y, el.width, el.height);
      drawShapeElement(pdfPage, el as ShapeElement, rect, effRotation);
    }
  }

  if (page.background.grain) {
    await drawGrainOverlay(pdfDoc, pdfPage, bgRect, page.background.grainIntensity);
  }
}


/** Converts a canvas to PNG bytes via the fast binary `toBlob` path, with a
 * `toDataURL`+`fetch` fallback for environments where `toBlob` isn't
 * available/working (some test/headless environments never invoke the
 * `toBlob` callback at all, so this races it against a short timeout
 * rather than awaiting it unconditionally). Avoids the base64 encode/
 * decode round-trip that `toDataURL` otherwise requires, which matters a
 * lot when exporting pages with many large rasterized images. */
async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<ArrayBuffer | undefined> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await Promise.race([
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
    ]);
    if (blob) return blob.arrayBuffer();
  }
  const dataUrl = canvas.toDataURL('image/png');
  if (!dataUrl || !dataUrl.startsWith('data:')) return undefined;
  return fetch(dataUrl).then((r) => r.arrayBuffer());
}

/**
 * Same as `canvasToPngBytes` but encodes as JPEG instead. Photos never need
 * an alpha channel in this renderer (see renderEffectedImage — the canvas
 * is always fully opaque), so using lossy JPEG instead of lossless PNG for
 * rasterized photos cuts both encode time and final PDF file size by
 * roughly an order of magnitude for photographic content — this matters a
 * lot for projects with dozens of full-resolution photos, where PNG
 * encoding every one of them was the main source of slow/heavy exports.
 */
async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<ArrayBuffer | undefined> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await Promise.race([
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
    ]);
    if (blob) return blob.arrayBuffer();
  }
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!dataUrl || !dataUrl.startsWith('data:')) return undefined;
  return fetch(dataUrl).then((r) => r.arrayBuffer());
}

/**
 * Overlays a baked photocopy/film-grain noise texture across the whole
 * page region at a given opacity — the print/export equivalent of the
 * on-screen "zine grain" effect in PageCanvas.
 */
async function drawGrainOverlay(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  rect: { xPt: number; yPt: number; widthPt: number; heightPt: number },
  intensity: number,
) {
  try {
    const dpi = 150;
    const widthPx = Math.round((rect.widthPt / 72) * dpi);
    const heightPx = Math.round((rect.heightPt / 72) * dpi);
    const canvas = createGrainCanvas(widthPx, heightPx, 0.35);
    const pngBytes = await canvasToPngBytes(canvas);
    if (!pngBytes) return; // no usable Canvas 2D backend in this environment
    const embedded = await pdfDoc.embedPng(pngBytes);
    pdfPage.drawImage(embedded, {
      x: rect.xPt,
      y: rect.yPt,
      width: rect.widthPt,
      height: rect.heightPt,
      opacity: Math.max(0, Math.min(1, intensity / 100)),
    });
  } catch {
    // Canvas 2D rasterization isn't available in this environment (e.g. a
    // headless test runner without a Canvas backend) — skip the grain
    // overlay rather than failing the whole export.
  }
}

async function drawImageElement(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  el: ImageElement,
  toAbsoluteRect: (
    x: number,
    y: number,
    width: number,
    height: number,
  ) => { xPt: number; yPt: number; widthPt: number; heightPt: number },
  rotationDeg: number,
  imageProvider: ImageProvider,
  quality: RenderQualityOptions = {},
) {
  const source = imageProvider(el.assetId);
  if (!source) return;

  // Object-fit-style placement (contain/cover) — see computeImageFit. This
  // determines both the sub-rect of the frame the image actually occupies
  // (contain may letterbox, leaving the frame smaller than el.width/height)
  // and the source crop rect (cover auto-crops to the frame's aspect ratio
  // unless the user picked a manual crop), matching the on-screen renderer
  // exactly so PDF export never stretches or over-crops a photo.
  const fit = computeImageFit(
    el.width,
    el.height,
    source.htmlImage.naturalWidth,
    source.htmlImage.naturalHeight,
    el.fitMode,
    { cropX: el.cropX, cropY: el.cropY, cropWidth: el.cropWidth, cropHeight: el.cropHeight },
  );
  const rect = toAbsoluteRect(el.x + fit.destX, el.y + fit.destY, fit.destW, fit.destH);

  // Rasterize at the frame's actual printed size and a resolution matched
  // to its target DPI — never the source photo's full native resolution.
  // A 24MP+ camera photo (e.g. a Ricoh GR) placed at a few centimeters on
  // the page previously still got rasterized and PNG-encoded at its full
  // native pixel count on every export, which is both unnecessary (prints
  // indistinguishably past ~300dpi) and the main reason heavy projects
  // with many photos were slow or memory-hungry to export.
  const dpi = quality.imageDpi ?? DEFAULT_IMAGE_DPI;
  const outWidthPx = Math.round((fit.destW / 25.4) * dpi);
  const outHeightPx = Math.round((fit.destH / 25.4) * dpi);
  // Source crop fractions are normalized (0-1 of the full image), so they
  // apply identically whether measured against the original photo or a
  // pre-downscaled bitmap of the same aspect ratio — see prepareEffectSource.
  const effectSource = await prepareEffectSource(source.htmlImage, outWidthPx / fit.srcW, outHeightPx / fit.srcH);
  const canvas = renderEffectedImage(
    effectSource,
    { cropX: fit.srcX, cropY: fit.srcY, cropWidth: fit.srcW, cropHeight: fit.srcH },
    el.effects,
    outWidthPx,
    outHeightPx,
  );
  // Lossy JPEG instead of lossless PNG: the canvas is always fully opaque
  // (see renderEffectedImage), and JPEG is typically 5-15x smaller for
  // photographic content at a visually-lossless quality setting.
  const jpegBytes = await canvasToJpegBytes(canvas, quality.jpegQuality ?? DEFAULT_JPEG_QUALITY);
  if (!jpegBytes) return; // no usable Canvas 2D backend in this environment
  const embedded = await pdfDoc.embedJpg(jpegBytes);

  pdfPage.drawImage(embedded, {
    x: rect.xPt,
    y: rect.yPt,
    width: rect.widthPt,
    height: rect.heightPt,
    rotate: rotationDeg ? degrees(rotationDeg) : undefined,
    opacity: el.opacity ?? 1,
  });
}


async function drawTextElement(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  el: TextElement,
  rect: { xPt: number; yPt: number; widthPt: number; heightPt: number },
  rotationDeg: number,
) {
  const font = await resolveFont(pdfDoc, el.fontFamily, el.fontWeight, el.italic);
  const text = el.uppercase ? el.text.toUpperCase() : el.text;
  const fontSizePt = el.fontSize * 1.333; // pt-ish sizing consistent with on-screen render
  const lineHeightPt = fontSizePt * el.lineHeight;
  const lines = text.split('\n');
  const color = hexToRgb(el.color);
  const opacity = el.opacity ?? 1;
  const rotate = rotationDeg ? degrees(rotationDeg) : undefined;

  if (el.backgroundColor && el.backgroundColor !== 'transparent') {
    pdfPage.drawRectangle({
      x: rect.xPt,
      y: rect.yPt,
      width: rect.widthPt,
      height: rect.heightPt,
      color: hexToRgb(el.backgroundColor),
      opacity,
      rotate,
    });
  }

  const hasShadow = !!el.shadowColor && el.shadowColor !== 'transparent';
  const hasOutline = (el.outlineWidth ?? 0) > 0;
  const shadowColor = hasShadow ? hexToRgb(el.shadowColor!) : undefined;
  const shadowOffsetXPt = mmToPt(el.shadowOffsetX ?? 0);
  const shadowOffsetYPt = mmToPt(el.shadowOffsetY ?? 0);
  const outlineColor = hasOutline ? hexToRgb(el.outlineColor ?? '#0c0c0c') : undefined;
  const outlineOffsetPt = mmToPt(el.outlineWidth ?? 0);

  lines.forEach((line, i) => {
    const lineWidth = font.widthOfTextAtSize(line, fontSizePt);
    let xOffset = 0;
    if (el.align === 'center') xOffset = (rect.widthPt - lineWidth) / 2;
    else if (el.align === 'right') xOffset = rect.widthPt - lineWidth;
    const x = rect.xPt + Math.max(0, xOffset);
    const y = rect.yPt + rect.heightPt - (i + 1) * lineHeightPt;

    // Drop shadow / overprint: a single offset duplicate behind the main
    // glyphs (pdf-lib has no native text shadow/blur support, so this is
    // a flat approximation rather than a soft blur).
    if (hasShadow && shadowColor) {
      pdfPage.drawText(line, {
        x: x + shadowOffsetXPt,
        // PDF y grows upward; a positive on-screen Y offset (down) means
        // subtracting here to match the editor's downward-positive axis.
        y: y - shadowOffsetYPt,
        size: fontSizePt,
        font,
        color: shadowColor,
        opacity,
        rotate,
      });
    }

    // Faux-stroke outline: pdf-lib's drawText has no native glyph stroke,
    // so approximate one by stamping the outline color at several small
    // offsets around each line before the real fill text on top — a
    // standard trick for "stroked text" without true vector outlines.
    if (hasOutline && outlineColor) {
      const offsets = [
        [outlineOffsetPt, 0],
        [-outlineOffsetPt, 0],
        [0, outlineOffsetPt],
        [0, -outlineOffsetPt],
        [outlineOffsetPt, outlineOffsetPt],
        [-outlineOffsetPt, outlineOffsetPt],
        [outlineOffsetPt, -outlineOffsetPt],
        [-outlineOffsetPt, -outlineOffsetPt],
      ];
      for (const [dx, dy] of offsets) {
        pdfPage.drawText(line, {
          x: x + dx,
          y: y + dy,
          size: fontSizePt,
          font,
          color: outlineColor,
          opacity,
          rotate,
        });
      }
    }

    pdfPage.drawText(line, {
      x,
      y,
      size: fontSizePt,
      font,
      color,
      opacity,
      rotate,
    });
  });
}

/** Builds an SVG rounded-rectangle path (top-down y, origin at top-left)
 * sized widthPt x heightPt, for use with PDFPage.drawSvgPath. */
function roundedRectSvgPath(widthPt: number, heightPt: number, radiusPt: number): string {
  const r = Math.max(0, Math.min(radiusPt, widthPt / 2, heightPt / 2));
  const w = widthPt;
  const h = heightPt;
  return [
    `M ${r},0`,
    `L ${w - r},0`,
    `Q ${w},0 ${w},${r}`,
    `L ${w},${h - r}`,
    `Q ${w},${h} ${w - r},${h}`,
    `L ${r},${h}`,
    `Q 0,${h} 0,${h - r}`,
    `L 0,${r}`,
    `Q 0,0 ${r},0`,
    'Z',
  ].join(' ');
}

/** Builds an SVG regular-polygon path (top-down y, origin at top-left of
 * its bounding box), matching the thumbnail renderer's vertex layout. */
function regularPolygonSvgPath(widthPt: number, heightPt: number, sides: number): string {
  const cx = widthPt / 2;
  const cy = heightPt / 2;
  const r = Math.min(widthPt, heightPt) / 2;
  const points: string[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    points.push(`${i === 0 ? 'M' : 'L'} ${x},${y}`);
  }
  return `${points.join(' ')} Z`;
}

function drawShapeElement(
  pdfPage: PDFPage,
  el: ShapeElement,
  rect: { xPt: number; yPt: number; widthPt: number; heightPt: number },
  rotationDeg: number,
) {
  const rotate = rotationDeg ? degrees(rotationDeg) : undefined;
  const opacity = el.opacity ?? 1;
  if (el.shapeKind === 'ellipse') {
    pdfPage.drawEllipse({
      x: rect.xPt + rect.widthPt / 2,
      y: rect.yPt + rect.heightPt / 2,
      xScale: rect.widthPt / 2,
      yScale: rect.heightPt / 2,
      color: el.fill !== 'transparent' ? hexToRgb(el.fill) : undefined,
      borderColor: el.stroke !== 'transparent' ? hexToRgb(el.stroke) : undefined,
      borderWidth: el.strokeWidth,
      opacity,
      borderOpacity: opacity,
      rotate,
    });
  } else if (el.shapeKind === 'line') {
    pdfPage.drawLine({
      start: { x: rect.xPt, y: rect.yPt },
      end: { x: rect.xPt + rect.widthPt, y: rect.yPt },
      thickness: Math.max(0.5, el.strokeWidth),
      color: hexToRgb(el.stroke !== 'transparent' ? el.stroke : el.fill),
      opacity,
    });
  } else if (el.shapeKind === 'arrow') {
    const headSizePt = Math.max(mmToPt(4), rect.widthPt * 0.08);
    const color = hexToRgb(el.stroke !== 'transparent' ? el.stroke : el.fill);
    pdfPage.drawLine({
      start: { x: rect.xPt, y: rect.yPt },
      end: { x: rect.xPt + rect.widthPt - headSizePt, y: rect.yPt },
      thickness: Math.max(0.5, el.strokeWidth),
      color,
      opacity,
    });
    // Arrowhead triangle via a small SVG path anchored at the shaft's end.
    pdfPage.drawSvgPath(`M 0,0 L ${-headSizePt},${-headSizePt / 2} L ${-headSizePt},${headSizePt / 2} Z`, {
      x: rect.xPt + rect.widthPt,
      y: rect.yPt,
      color,
      opacity,
    });
  } else if (el.shapeKind === 'roundRect') {
    pdfPage.drawSvgPath(roundedRectSvgPath(rect.widthPt, rect.heightPt, mmToPt(el.cornerRadius ?? 0)), {
      x: rect.xPt,
      y: rect.yPt + rect.heightPt,
      color: el.fill !== 'transparent' ? hexToRgb(el.fill) : undefined,
      borderColor: el.stroke !== 'transparent' ? hexToRgb(el.stroke) : undefined,
      borderWidth: el.strokeWidth,
      opacity,
      borderOpacity: opacity,
      rotate,
    });
  } else if (el.shapeKind === 'polygon') {
    const sides = Math.max(3, Math.min(12, el.polygonSides ?? 5));
    pdfPage.drawSvgPath(regularPolygonSvgPath(rect.widthPt, rect.heightPt, sides), {
      x: rect.xPt,
      y: rect.yPt + rect.heightPt,
      color: el.fill !== 'transparent' ? hexToRgb(el.fill) : undefined,
      borderColor: el.stroke !== 'transparent' ? hexToRgb(el.stroke) : undefined,
      borderWidth: el.strokeWidth,
      opacity,
      borderOpacity: opacity,
      rotate,
    });
  } else {
    pdfPage.drawRectangle({
      x: rect.xPt,
      y: rect.yPt,
      width: rect.widthPt,
      height: rect.heightPt,
      color: el.fill !== 'transparent' ? hexToRgb(el.fill) : undefined,
      borderColor: el.stroke !== 'transparent' ? hexToRgb(el.stroke) : undefined,
      borderWidth: el.strokeWidth,
      opacity,
      borderOpacity: opacity,
      rotate,
    });
  }
}

export function getPageByReadingNumber(pages: Page[], pageNumber: number): Page | undefined {
  return pages[pageNumber - 1];
}

export type { ZineElement };
