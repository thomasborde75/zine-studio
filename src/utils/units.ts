/** Pixels-per-millimetre used for on-screen rendering at zoom = 1. */
export const PX_PER_MM = 4;

export function mmToPx(mm: number, zoom = 1): number {
  return mm * PX_PER_MM * zoom;
}

export function pxToMm(px: number, zoom = 1): number {
  return px / (PX_PER_MM * zoom);
}
