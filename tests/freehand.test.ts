import { describe, expect, it } from 'vitest';
import {
  isPolygonUsable,
  normalizePolygon,
  polygonToPath,
  toImagePoints,
} from '@/capture/freehand';
import { polygonArea, polygonBounds } from '@/shared/utils';

describe('freehand selection', () => {
  it('removes duplicate consecutive points and a duplicated closing point', () => {
    const points = normalizePolygon([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 0 },
    ]);
    expect(points).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
  });

  it('computes polygon bounds and area', () => {
    const points = [
      { x: 5, y: 5 },
      { x: 25, y: 5 },
      { x: 25, y: 20 },
      { x: 5, y: 20 },
    ];
    expect(polygonBounds(points)).toEqual({ x: 5, y: 5, width: 20, height: 15 });
    expect(polygonArea(points)).toBe(300);
  });

  it('rejects degenerate freehand selections', () => {
    expect(isPolygonUsable([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toBe(false);
    expect(isPolygonUsable([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }])).toBe(true);
  });

  it('maps freehand points to screenshot pixels', () => {
    const mapped = toImagePoints(
      [
        { x: 10, y: 10 },
        { x: 100, y: 50 },
      ],
      { width: 500, height: 400 },
      { width: 1000, height: 800 },
    );
    expect(mapped).toEqual([
      { x: 20, y: 20 },
      { x: 200, y: 100 },
    ]);
  });

  it('builds a closed SVG path', () => {
    expect(
      polygonToPath([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toBe('M0 0 L10 0 L10 10 Z');
  });
});
