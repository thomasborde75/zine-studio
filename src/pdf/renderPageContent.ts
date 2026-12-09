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
import { renderEffectedImage } from './imageEffects';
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
      await drawImageElement(pdfDoc, pdfPage, el, toAbsoluteRect, effRotation, imageProvider);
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

  // Rasterize at ~300dpi for crisp print output.
  const dpi = 300;
  const outWidthPx = Math.round((fit.destW / 25.4) * dpi);
  const outHeightPx = Math.round((fit.destH / 25.4) * dpi);
  const canvas = renderEffectedImage(
    source.htmlImage,
    { cropX: fit.srcX, cropY: fit.srcY, cropWidth: fit.srcW, cropHeight: fit.srcH },
    el.effects,
    outWidthPx,
    outHeightPx,
  );
  const pngBytes = await canvasToPngBytes(canvas);
  if (!pngBytes) return; // no usable Canvas 2D backend in this environment
  const embedded = await pdfDoc.embedPng(pngBytes);

  pdfPage.drawImage(embedded, {
    x: rect.xPt,
    y: rect.yPt,
    width: rect.widthPt,
    height: rect.heightPt,
    rotate: rotationDeg ? degrees(rotationDeg) : undefined,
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

  lines.forEach((line, i) => {
    const lineWidth = font.widthOfTextAtSize(line, fontSizePt);
    let xOffset = 0;
    if (el.align === 'center') xOffset = (rect.widthPt - lineWidth) / 2;
    else if (el.align === 'right') xOffset = rect.widthPt - lineWidth;

    pdfPage.drawText(line, {
      x: rect.xPt + Math.max(0, xOffset),
      y: rect.yPt + rect.heightPt - (i + 1) * lineHeightPt,
      size: fontSizePt,
      font,
      color,
      rotate: rotationDeg ? degrees(rotationDeg) : undefined,
    });
  });
}

function drawShapeElement(
  pdfPage: PDFPage,
  el: ShapeElement,
  rect: { xPt: number; yPt: number; widthPt: number; heightPt: number },
  rotationDeg: number,
) {
  const rotate = rotationDeg ? degrees(rotationDeg) : undefined;
  if (el.shapeKind === 'ellipse') {
    pdfPage.drawEllipse({
      x: rect.xPt + rect.widthPt / 2,
      y: rect.yPt + rect.heightPt / 2,
      xScale: rect.widthPt / 2,
      yScale: rect.heightPt / 2,
      color: el.fill !== 'transparent' ? hexToRgb(el.fill) : undefined,
      borderColor: el.stroke !== 'transparent' ? hexToRgb(el.stroke) : undefined,
      borderWidth: el.strokeWidth,
    });
  } else if (el.shapeKind === 'line') {
    pdfPage.drawLine({
      start: { x: rect.xPt, y: rect.yPt },
      end: { x: rect.xPt + rect.widthPt, y: rect.yPt },
      thickness: Math.max(0.5, el.strokeWidth),
      color: hexToRgb(el.stroke !== 'transparent' ? el.stroke : el.fill),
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
      rotate,
    });
  }
}

export function getPageByReadingNumber(pages: Page[], pageNumber: number): Page | undefined {
  return pages[pageNumber - 1];
}

export type { ZineElement };
