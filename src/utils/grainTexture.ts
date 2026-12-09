/**
 * Generates a speckled, semi-transparent noise texture used to simulate a
 * gritty photocopy / film-grain "zine" look across an entire page — the
 * dark flecks over a transparent background can be layered over anything
 * (photos, text, flat colour) both on-screen (as a tiled Konva pattern)
 * and in exported PDFs (as a single embedded overlay image).
 */
export function createGrainCanvas(
  widthPx: number,
  heightPx: number,
  density = 0.35,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(widthPx));
  canvas.height = Math.max(1, Math.round(heightPx));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const imageData = ctx.createImageData(canvas.width, canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const isSpeck = Math.random() < density;
    if (!isSpeck) continue;
    const gray = Math.round(Math.random() * 50);
    const alpha = Math.round(60 + Math.random() * 140);
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
    data[i + 3] = alpha;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/** Small reusable tile for on-screen rendering via a repeating Konva pattern. */
export function createGrainTile(size = 180, density = 0.3): HTMLCanvasElement {
  return createGrainCanvas(size, size, density);
}

/**
 * Same as `createGrainTile`, but resolved as a fully-loaded `HTMLImageElement`.
 * Konva's `fillPatternImage` is most reliably recognised when given a real
 * (loaded) image rather than a bare canvas, so UI code should prefer this.
 */
export function createGrainTileImage(size = 180, density = 0.3): Promise<HTMLImageElement> {
  const canvas = createGrainTile(size, density);
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = canvas.toDataURL('image/png');
  });
}
