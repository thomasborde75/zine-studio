/**
 * Shared "object-fit" style image placement logic, used identically by the
 * on-screen Konva renderer, PDF export, and page thumbnails so every
 * surface agrees on how a photo is placed within its element frame.
 *
 * Two modes, mirroring CSS `object-fit`:
 *  - 'contain': the whole photograph is shown, respecting its original
 *    aspect ratio, letterboxed (centered, with blank space) inside the
 *    frame if the frame's aspect ratio differs. Never stretches, never
 *    crops. This is the default for every new image.
 *  - 'cover': the frame is filled edge-to-edge; the photo is cropped (not
 *    stretched) to match the frame's aspect ratio. If the element's stored
 *    crop rectangle is still the untouched default (the full image), the
 *    crop is auto-centered to match the current frame aspect ratio; once
 *    the user manually adjusts the crop (e.g. via the pan/zoom controls),
 *    their exact values are used as-is.
 */
export type ImageFitMode = 'contain' | 'cover';

export interface NormalizedCrop {
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
}

export interface ImageFitResult {
  /** Destination rect, in the same units as frameWidth/frameHeight, relative to the frame's top-left corner. */
  destX: number;
  destY: number;
  destW: number;
  destH: number;
  /** Source crop rect, normalized 0..1 within the original image. */
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
}

const DEFAULT_FULL_CROP: NormalizedCrop = { cropX: 0, cropY: 0, cropWidth: 1, cropHeight: 1 };

function isDefaultCrop(crop: NormalizedCrop): boolean {
  return crop.cropX === 0 && crop.cropY === 0 && crop.cropWidth === 1 && crop.cropHeight === 1;
}

export function computeImageFit(
  frameWidth: number,
  frameHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  fitMode: ImageFitMode,
  crop: NormalizedCrop = DEFAULT_FULL_CROP,
): ImageFitResult {
  if (!naturalWidth || !naturalHeight || frameWidth <= 0 || frameHeight <= 0) {
    // No usable image dimensions yet (e.g. still decoding) — fill the
    // frame with the stored/default crop rather than producing NaNs.
    return {
      destX: 0,
      destY: 0,
      destW: frameWidth,
      destH: frameHeight,
      srcX: crop.cropX,
      srcY: crop.cropY,
      srcW: crop.cropWidth,
      srcH: crop.cropHeight,
    };
  }

  if (fitMode === 'contain') {
    // Show the whole photo, preserving its aspect ratio, letterboxed and
    // centered within the frame. Crop is always the full image.
    const scale = Math.min(frameWidth / naturalWidth, frameHeight / naturalHeight);
    const destW = naturalWidth * scale;
    const destH = naturalHeight * scale;
    return {
      destX: (frameWidth - destW) / 2,
      destY: (frameHeight - destH) / 2,
      destW,
      destH,
      srcX: 0,
      srcY: 0,
      srcW: 1,
      srcH: 1,
    };
  }

  // 'cover': fill the frame completely, cropping instead of stretching.
  if (!isDefaultCrop(crop)) {
    // The user has manually picked a crop/pan/zoom — respect it exactly.
    return {
      destX: 0,
      destY: 0,
      destW: frameWidth,
      destH: frameHeight,
      srcX: crop.cropX,
      srcY: crop.cropY,
      srcW: crop.cropWidth,
      srcH: crop.cropHeight,
    };
  }

  // No manual crop yet — auto-center a crop matching the frame's aspect
  // ratio so the image fills the frame without distortion.
  const frameAspect = frameWidth / frameHeight;
  const imageAspect = naturalWidth / naturalHeight;
  let srcX = 0;
  let srcY = 0;
  let srcW = 1;
  let srcH = 1;
  if (imageAspect > frameAspect) {
    // Image is relatively wider than the frame — crop its left/right edges.
    srcW = frameAspect / imageAspect;
    srcX = (1 - srcW) / 2;
  } else {
    // Image is relatively taller than the frame — crop its top/bottom edges.
    srcH = imageAspect / frameAspect;
    srcY = (1 - srcH) / 2;
  }
  return { destX: 0, destY: 0, destW: frameWidth, destH: frameHeight, srcX, srcY, srcW, srcH };
}
