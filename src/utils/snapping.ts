/**
 * Canva-style snapping helpers for the page editor: while dragging an
 * element, its edges/center can magnetically snap to the edges/center of
 * sibling elements or the page itself; while resizing, its width/height
 * can snap to match a sibling's size exactly. All math happens in the
 * same page-local pixel space the editor already uses for drag/transform
 * (mm * 4 * zoom), so the snap threshold is a constant screen-pixel
 * distance regardless of zoom level.
 */

export interface SnapRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SnapGuides {
  v: number[];
  h: number[];
}

export interface SnapPositionResult {
  dx: number;
  dy: number;
  guides: SnapGuides;
}

const DEFAULT_THRESHOLD_PX = 6;

function closestTarget(edges: number[], targets: number[], threshold: number): { delta: number; target: number } | undefined {
  let best: { delta: number; target: number } | undefined;
  for (const edge of edges) {
    for (const target of targets) {
      const delta = target - edge;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, target };
      }
    }
  }
  return best;
}

/**
 * Given the moving element's current rect and a list of candidate rects
 * (sibling elements already placed on the page) plus page-level guide
 * positions (edges + center), returns the offset to apply so the moving
 * rect's left/center/right (and top/center/bottom) align with the nearest
 * match within `threshold` pixels, along with the guide line position(s)
 * to visually render.
 */
export function computeSnapPosition(
  moving: SnapRect,
  siblings: SnapRect[],
  pageGuides: SnapGuides,
  threshold = DEFAULT_THRESHOLD_PX,
): SnapPositionResult {
  const xTargets = [...pageGuides.v];
  const yTargets = [...pageGuides.h];
  for (const s of siblings) {
    xTargets.push(s.left, s.left + s.width / 2, s.left + s.width);
    yTargets.push(s.top, s.top + s.height / 2, s.top + s.height);
  }

  const movingX = [moving.left, moving.left + moving.width / 2, moving.left + moving.width];
  const movingY = [moving.top, moving.top + moving.height / 2, moving.top + moving.height];

  const xMatch = closestTarget(movingX, xTargets, threshold);
  const yMatch = closestTarget(movingY, yTargets, threshold);

  return {
    dx: xMatch?.delta ?? 0,
    dy: yMatch?.delta ?? 0,
    guides: {
      v: xMatch ? [xMatch.target] : [],
      h: yMatch ? [yMatch.target] : [],
    },
  };
}

/**
 * Snaps a size (width or height, in the same px/mm unit as the inputs) to
 * the closest matching sibling size within `threshold`, so resizing two
 * elements to the exact same size is effortless ("sticks" like Canva's
 * size-match guides) instead of requiring pixel-perfect manual dragging.
 */
export function computeSizeSnap(size: number, siblingSizes: number[], threshold = DEFAULT_THRESHOLD_PX): number {
  let best: number | undefined;
  let bestDist = threshold;
  for (const candidate of siblingSizes) {
    const dist = Math.abs(candidate - size);
    if (dist <= bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best ?? size;
}
