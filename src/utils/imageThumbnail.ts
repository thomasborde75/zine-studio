/**
 * Generates a small, optimized thumbnail for a source image file/blob —
 * used only for fast library grid/recently-used rendering. The original
 * file is always kept untouched and used for canvas placement and PDF
 * export; only the thumbnail is a lossy, downscaled copy.
 */
export interface ThumbnailResult {
  blob: Blob;
  width: number;
  height: number;
}

const THUMBNAIL_MAX_DIMENSION = 480;
const THUMBNAIL_QUALITY = 0.82;

export async function createThumbnail(
  source: Blob,
  maxDimension = THUMBNAIL_MAX_DIMENSION,
  quality = THUMBNAIL_QUALITY,
): Promise<ThumbnailResult> {
  const bitmap = await decodeToBitmapLike(source);
  const sourceWidth = 'naturalWidth' in bitmap ? bitmap.naturalWidth : bitmap.width;
  const sourceHeight = 'naturalHeight' in bitmap ? bitmap.naturalHeight : bitmap.height;

  const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight || 1));
  const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
  const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap as CanvasImageSource, 0, 0, targetWidth, targetHeight);
  }
  if ('close' in bitmap && typeof bitmap.close === 'function') bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Thumbnail encoding failed'))),
      'image/jpeg',
      quality,
    );
  });

  return { blob, width: sourceWidth, height: sourceHeight };
}

/**
 * Decodes a source blob into something drawable onto a canvas, preferring
 * `createImageBitmap` (off-main-thread-friendly, avoids a second decode
 * pass for dimensions) and falling back to a plain `HTMLImageElement` in
 * environments where it isn't available.
 */
async function decodeToBitmapLike(
  source: Blob,
): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(source);
    } catch {
      // fall through to the <img> based path below
    }
  }
  const url = URL.createObjectURL(source);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
