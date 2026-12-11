/**
 * Geometry helpers for detecting when an element's frame extends past its
 * own page — used by the page-containment/overflow-indicator feature in
 * PageCanvas. Rotation is accounted for by rotating the frame's four
 * corners around its center and taking their axis-aligned bounding box,
 * so a rotated element that visually pokes out of the page is still
 * flagged even though its unrotated x/y/width/height might fit.
 */
import { A5_HEIGHT_MM, A5_WIDTH_MM, type ZineElement } from '../models/types';

export interface AxisAlignedBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function computeElementBoundsMm(el: Pick<ZineElement, 'x' | 'y' | 'width' | 'height' | 'rotation'>): AxisAlignedBounds {
  const { x, y, width, height, rotation } = el;
  if (!rotation) return { minX: x, minY: y, maxX: x + width, maxY: y + height };

  const cx = x + width / 2;
  const cy = y + height / 2;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    { x: -width / 2, y: -height / 2 },
    { x: width / 2, y: -height / 2 },
    { x: width / 2, y: height / 2 },
    { x: -width / 2, y: height / 2 },
  ].map((p) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  }));

  return {
    minX: Math.min(...corners.map((p) => p.x)),
    minY: Math.min(...corners.map((p) => p.y)),
    maxX: Math.max(...corners.map((p) => p.x)),
    maxY: Math.max(...corners.map((p) => p.y)),
  };
}

/** A small epsilon avoids flagging elements that are only a fraction of a
 * millimetre over due to floating point drift from drag/resize math. */
const OVERFLOW_EPSILON_MM = 0.25;

export function isElementOverflowingPage(
  el: Pick<ZineElement, 'x' | 'y' | 'width' | 'height' | 'rotation'>,
): boolean {
  const b = computeElementBoundsMm(el);
  return (
    b.minX < -OVERFLOW_EPSILON_MM ||
    b.minY < -OVERFLOW_EPSILON_MM ||
    b.maxX > A5_WIDTH_MM + OVERFLOW_EPSILON_MM ||
    b.maxY > A5_HEIGHT_MM + OVERFLOW_EPSILON_MM
  );
}
