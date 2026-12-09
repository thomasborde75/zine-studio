import { describe, expect, it } from 'vitest';
import { computeSizeSnap, computeSnapPosition } from './snapping';

describe('computeSnapPosition', () => {
  const pageGuides = { v: [0, 150, 300], h: [0, 200, 400] };

  it('snaps left edge to a sibling left edge within threshold', () => {
    const moving = { left: 48, top: 50, width: 40, height: 40 };
    const siblings = [{ left: 50, top: 10, width: 40, height: 40 }];
    const result = computeSnapPosition(moving, siblings, pageGuides);
    expect(result.dx).toBe(2);
    expect(result.guides.v).toEqual([50]);
  });

  it('snaps center to page center', () => {
    const moving = { left: 143, top: 193, width: 10, height: 10 };
    const result = computeSnapPosition(moving, [], pageGuides);
    expect(result.dx).toBe(2);
    expect(result.dy).toBe(2);
    expect(result.guides.v).toEqual([150]);
    expect(result.guides.h).toEqual([200]);
  });

  it('does not snap when nothing is within threshold', () => {
    const moving = { left: 20, top: 20, width: 10, height: 10 };
    const siblings = [{ left: 100, top: 100, width: 10, height: 10 }];
    const result = computeSnapPosition(moving, siblings, pageGuides);
    expect(result.dx).toBe(0);
    expect(result.dy).toBe(0);
    expect(result.guides.v).toEqual([]);
    expect(result.guides.h).toEqual([]);
  });

  it('prefers the closest match when multiple targets are in range', () => {
    const moving = { left: 50, top: 0, width: 10, height: 10 };
    const siblings = [
      { left: 54, top: 0, width: 10, height: 10 },
      { left: 51, top: 0, width: 10, height: 10 },
    ];
    const result = computeSnapPosition(moving, siblings, pageGuides);
    expect(result.dx).toBe(1);
  });
});

describe('computeSizeSnap', () => {
  it('snaps to a nearby sibling size', () => {
    expect(computeSizeSnap(98, [100, 40])).toBe(100);
  });

  it('leaves size untouched when nothing is close enough', () => {
    expect(computeSizeSnap(98, [40, 20])).toBe(98);
  });
});
