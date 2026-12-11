import { describe, expect, it } from 'vitest';
import { computeElementBoundsMm, isElementOverflowingPage } from './elementBounds';

describe('computeElementBoundsMm', () => {
  it('returns the plain frame rect when unrotated', () => {
    const b = computeElementBoundsMm({ x: 10, y: 20, width: 30, height: 40, rotation: 0 });
    expect(b).toEqual({ minX: 10, minY: 20, maxX: 40, maxY: 60 });
  });

  it('grows the axis-aligned box for a 45deg rotated square', () => {
    const b = computeElementBoundsMm({ x: 0, y: 0, width: 10, height: 10, rotation: 45 });
    // A 10x10 square rotated 45deg has an AABB diagonal of 10*sqrt(2) ~= 14.14mm.
    expect(b.maxX - b.minX).toBeCloseTo(10 * Math.sqrt(2), 1);
    expect(b.maxY - b.minY).toBeCloseTo(10 * Math.sqrt(2), 1);
  });
});

describe('isElementOverflowingPage', () => {
  it('is false for an element fully inside the A5 page', () => {
    expect(isElementOverflowingPage({ x: 10, y: 10, width: 50, height: 50, rotation: 0 })).toBe(false);
  });

  it('is true for an element crossing the right/bottom edge', () => {
    expect(isElementOverflowingPage({ x: 140, y: 10, width: 50, height: 50, rotation: 0 })).toBe(true);
  });

  it('is true for an element with a negative position', () => {
    expect(isElementOverflowingPage({ x: -5, y: 10, width: 20, height: 20, rotation: 0 })).toBe(true);
  });

  it('ignores floating point drift of a fraction of a millimetre', () => {
    expect(isElementOverflowingPage({ x: -0.05, y: 0, width: 50, height: 50, rotation: 0 })).toBe(false);
  });

  it('accounts for rotation pushing a corner past the edge', () => {
    // Sits flush against the right edge unrotated, but a 45deg rotation
    // pushes a corner well past it.
    expect(isElementOverflowingPage({ x: 98, y: 80, width: 50, height: 50, rotation: 0 })).toBe(false);
    expect(isElementOverflowingPage({ x: 98, y: 80, width: 50, height: 50, rotation: 45 })).toBe(true);
  });
});
