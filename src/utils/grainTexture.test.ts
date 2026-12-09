import { describe, expect, it } from 'vitest';
import { createGrainCanvas, createGrainTile } from './grainTexture';

describe('createGrainCanvas', () => {
  it('produces a canvas with the requested pixel dimensions', () => {
    const canvas = createGrainCanvas(100, 60);
    expect(canvas.width).toBe(100);
    expect(canvas.height).toBe(60);
  });

  it('rounds and clamps fractional/zero sizes to at least 1px', () => {
    const canvas = createGrainCanvas(0, -5);
    expect(canvas.width).toBeGreaterThanOrEqual(1);
    expect(canvas.height).toBeGreaterThanOrEqual(1);
  });
});

describe('createGrainTile', () => {
  it('returns a square tile usable as a repeating pattern source', () => {
    const tile = createGrainTile(64);
    expect(tile.width).toBe(64);
    expect(tile.height).toBe(64);
  });
});
