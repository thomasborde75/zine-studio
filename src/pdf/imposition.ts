/**
 * Saddle-stitch imposition algorithm.
 *
 * Given N reading-order pages (N multiple of 4), compute how pages are
 * paired onto physical sheets for double-sided printing on A4 landscape,
 * such that after printing, folding in half and stapling at the spine,
 * pages appear in correct reading order.
 *
 * Each physical sheet has a FRONT side and a BACK side. Each side holds two
 * A5 slots placed side by side on an A4 landscape sheet: a LEFT slot and a
 * RIGHT slot.
 *
 * For sheet index s (0-based), out of S = N / 4 total sheets:
 *   front: left = N - 2s,     right = 1 + 2s
 *   back:  left = 2 + 2s,     right = N - 1 - 2s
 *
 * This matches the standard saddle-stitch rule: the outermost sheet carries
 * the last page and the first page on one side, and pages 2 and N-1 on the
 * other side; subsequent sheets continue inward symmetrically.
 */

export type SlotSide = 'left' | 'right';

export interface ImpositionSlot {
  /** 1-based reading order page number occupying this slot. */
  pageNumber: number;
  side: SlotSide;
  /** Rotation (degrees) to apply to this page image/content before printing. */
  rotation: 0 | 180;
}

export interface ImpositionSheet {
  /** 0-based sheet index. */
  sheetIndex: number;
  front: { left: ImpositionSlot; right: ImpositionSlot };
  back: { left: ImpositionSlot; right: ImpositionSlot };
}

export interface ImpositionOptions {
  /**
   * Duplex flipping axis used by the printer:
   * - 'short-edge' (a.k.a. "flip on short edge" / "booklet" duplex): no
   *   extra rotation is required, back-side slots line up directly behind
   *   the front-side slots once physically flipped.
   * - 'long-edge': the sheet is effectively mirrored left/right when
   *   flipped, so the back side must be printed with slots swapped and
   *   rotated 180° to compensate, keeping reading order correct once bound.
   */
  duplexMode?: 'short-edge' | 'long-edge';
}

export function validatePageCount(n: number): void {
  if (!Number.isInteger(n) || n < 4 || n % 4 !== 0) {
    throw new Error(`Page count must be a positive multiple of 4, received ${n}.`);
  }
}

/**
 * Compute the full imposition plan (one entry per physical sheet) for an
 * N-page booklet.
 */
export function computeImposition(
  pageCount: number,
  options: ImpositionOptions = {},
): ImpositionSheet[] {
  validatePageCount(pageCount);
  const { duplexMode = 'short-edge' } = options;
  const sheetCount = pageCount / 4;
  const sheets: ImpositionSheet[] = [];

  for (let s = 0; s < sheetCount; s++) {
    const frontLeft = pageCount - 2 * s;
    const frontRight = 1 + 2 * s;
    const backLeft = 2 + 2 * s;
    const backRight = pageCount - 1 - 2 * s;

    if (duplexMode === 'long-edge') {
      // Long-edge duplex flips the sheet so that, physically, left/right
      // are mirrored on the back side. Swap slot positions and rotate the
      // content 180 degrees to keep each page upright and in the correct
      // left/right position once folded.
      sheets.push({
        sheetIndex: s,
        front: {
          left: { pageNumber: frontLeft, side: 'left', rotation: 0 },
          right: { pageNumber: frontRight, side: 'right', rotation: 0 },
        },
        back: {
          left: { pageNumber: backRight, side: 'left', rotation: 180 },
          right: { pageNumber: backLeft, side: 'right', rotation: 180 },
        },
      });
    } else {
      sheets.push({
        sheetIndex: s,
        front: {
          left: { pageNumber: frontLeft, side: 'left', rotation: 0 },
          right: { pageNumber: frontRight, side: 'right', rotation: 0 },
        },
        back: {
          left: { pageNumber: backLeft, side: 'left', rotation: 0 },
          right: { pageNumber: backRight, side: 'right', rotation: 0 },
        },
      });
    }
  }

  return sheets;
}

/**
 * Flattened list of every printed side in physical print order
 * (sheet 0 front, sheet 0 back, sheet 1 front, sheet 1 back, ...),
 * convenient for sequential PDF page generation.
 */
export interface ImpositionPrintSide {
  sheetIndex: number;
  side: 'front' | 'back';
  left: ImpositionSlot;
  right: ImpositionSlot;
}

export function flattenImposition(sheets: ImpositionSheet[]): ImpositionPrintSide[] {
  const out: ImpositionPrintSide[] = [];
  for (const sheet of sheets) {
    out.push({ sheetIndex: sheet.sheetIndex, side: 'front', ...sheet.front });
    out.push({ sheetIndex: sheet.sheetIndex, side: 'back', ...sheet.back });
  }
  return out;
}
