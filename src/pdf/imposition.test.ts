import { describe, expect, it } from 'vitest';
import {
  computeImposition,
  flattenImposition,
  validatePageCount,
} from './imposition';

/** Helper: collect every page number referenced across all sheets. */
function allPageNumbers(sheets: ReturnType<typeof computeImposition>): number[] {
  const nums: number[] = [];
  for (const sheet of sheets) {
    nums.push(
      sheet.front.left.pageNumber,
      sheet.front.right.pageNumber,
      sheet.back.left.pageNumber,
      sheet.back.right.pageNumber,
    );
  }
  return nums;
}

describe('validatePageCount', () => {
  it('accepts positive multiples of 4', () => {
    expect(() => validatePageCount(8)).not.toThrow();
    expect(() => validatePageCount(48)).not.toThrow();
  });

  it('rejects non-multiples of 4', () => {
    expect(() => validatePageCount(10)).toThrow();
    expect(() => validatePageCount(0)).toThrow();
    expect(() => validatePageCount(-4)).toThrow();
    expect(() => validatePageCount(7.5)).toThrow();
  });
});

describe('computeImposition — structural invariants', () => {
  for (const n of [8, 12, 16, 24, 48]) {
    it(`produces N/4 sheets and every page exactly once for N=${n}`, () => {
      const sheets = computeImposition(n);
      expect(sheets).toHaveLength(n / 4);

      const nums = allPageNumbers(sheets).sort((a, b) => a - b);
      expect(nums).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    });

    it(`outside sheet pairs page N with page 1, and 2 with N-1, for N=${n}`, () => {
      const sheets = computeImposition(n);
      const outer = sheets[0];
      expect(outer.front.left.pageNumber).toBe(n);
      expect(outer.front.right.pageNumber).toBe(1);
      expect(outer.back.left.pageNumber).toBe(2);
      expect(outer.back.right.pageNumber).toBe(n - 1);
    });

    it(`innermost sheet carries the two middle pages back-to-back for N=${n}`, () => {
      const sheets = computeImposition(n);
      const inner = sheets[sheets.length - 1];
      // The innermost sheet's back holds the middle two pages (N/2, N/2+1),
      // placed side by side across the centre spread.
      const backNums = [inner.back.left.pageNumber, inner.back.right.pageNumber].sort(
        (a, b) => a - b,
      );
      expect(backNums).toEqual([n / 2, n / 2 + 1]);
    });
  }
});

describe('computeImposition — worked example N=8', () => {
  it('matches the known-correct 8-page imposition plan', () => {
    const sheets = computeImposition(8);
    expect(sheets).toEqual([
      {
        sheetIndex: 0,
        front: {
          left: { pageNumber: 8, side: 'left', rotation: 0 },
          right: { pageNumber: 1, side: 'right', rotation: 0 },
        },
        back: {
          left: { pageNumber: 2, side: 'left', rotation: 0 },
          right: { pageNumber: 7, side: 'right', rotation: 0 },
        },
      },
      {
        sheetIndex: 1,
        front: {
          left: { pageNumber: 6, side: 'left', rotation: 0 },
          right: { pageNumber: 3, side: 'right', rotation: 0 },
        },
        back: {
          left: { pageNumber: 4, side: 'left', rotation: 0 },
          right: { pageNumber: 5, side: 'right', rotation: 0 },
        },
      },
    ]);
  });
});

describe('computeImposition — duplex modes', () => {
  it('short-edge duplex keeps slot positions and applies no rotation', () => {
    const sheets = computeImposition(12, { duplexMode: 'short-edge' });
    for (const sheet of sheets) {
      expect(sheet.front.left.rotation).toBe(0);
      expect(sheet.front.right.rotation).toBe(0);
      expect(sheet.back.left.rotation).toBe(0);
      expect(sheet.back.right.rotation).toBe(0);
    }
  });

  it('long-edge duplex swaps back slots and rotates them 180 degrees', () => {
    const shortEdge = computeImposition(12, { duplexMode: 'short-edge' });
    const longEdge = computeImposition(12, { duplexMode: 'long-edge' });

    for (let i = 0; i < shortEdge.length; i++) {
      // Front side is identical between duplex modes.
      expect(longEdge[i].front).toEqual(shortEdge[i].front);

      // Back side left/right page numbers are swapped...
      expect(longEdge[i].back.left.pageNumber).toBe(shortEdge[i].back.right.pageNumber);
      expect(longEdge[i].back.right.pageNumber).toBe(shortEdge[i].back.left.pageNumber);

      // ...and rotated 180 degrees.
      expect(longEdge[i].back.left.rotation).toBe(180);
      expect(longEdge[i].back.right.rotation).toBe(180);
    }
  });

  it('every page still appears exactly once under long-edge duplex', () => {
    for (const n of [8, 16, 24]) {
      const sheets = computeImposition(n, { duplexMode: 'long-edge' });
      const nums = allPageNumbers(sheets).sort((a, b) => a - b);
      expect(nums).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });
});

describe('flattenImposition', () => {
  it('produces sheets in front/back physical print order', () => {
    const sheets = computeImposition(8);
    const flat = flattenImposition(sheets);
    expect(flat).toHaveLength(4);
    expect(flat.map((f) => `${f.sheetIndex}-${f.side}`)).toEqual([
      '0-front',
      '0-back',
      '1-front',
      '1-back',
    ]);
  });
});
