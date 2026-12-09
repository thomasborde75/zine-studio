/** Millimetres <-> PDF points (1pt = 1/72in, 1in = 25.4mm). */
export const MM_TO_PT = 72 / 25.4;

export function mmToPt(mm: number): number {
  return mm * MM_TO_PT;
}
