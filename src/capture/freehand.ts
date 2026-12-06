import { clamp, polygonArea, polygonBounds } from '@/shared/utils';
import type { Point } from '@/shared/types';
import type { Size } from './capture-types';

/** Removes duplicate/near-duplicate consecutive points. */
export function normalizePolygon(points: Point[], minDistance = 1.5): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= minDistance) {
      result.push({ x: point.x, y: point.y });
    }
  }
  if (result.length > 2) {
    const first = result[0];
    const last = result[result.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < minDistance) result.pop();
  }
  return result;
}

export function isPolygonUsable(points: Point[], minArea = 48, minSpan = 6): boolean {
  if (points.length < 3) return false;
  const bounds = polygonBounds(points);
  return bounds.width >= minSpan && bounds.height >= minSpan && polygonArea(points) >= minArea;
}

/** Maps freehand points from CSS pixels to screenshot pixels. */
export function toImagePoints(points: Point[], viewport: Size, image: Size): Point[] {
  const scaleX = viewport.width > 0 ? image.width / viewport.width : 1;
  const scaleY = viewport.height > 0 ? image.height / viewport.height : 1;
  return points.map((point) => ({
    x: clamp(Math.round(point.x * scaleX), 0, image.width),
    y: clamp(Math.round(point.y * scaleY), 0, image.height),
  }));
}

/** Builds a closed SVG path string for a polygon (used for previews). */
export function polygonToPath(points: Point[]): string {
  if (points.length === 0) return '';
  return `${points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')} Z`;
}
