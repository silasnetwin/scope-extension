import { describe, expect, it } from 'vitest';
import { toImageRect, validateRectangleSelection } from '@/capture/rectangle';

describe('rectangle capture geometry', () => {
  it('maps CSS pixels onto device pixels of the screenshot', () => {
    const rect = toImageRect(
      { x: 100, y: 50, width: 200, height: 100 },
      { width: 1000, height: 800 },
      { width: 2000, height: 1600 },
    );
    expect(rect).toEqual({ x: 200, y: 100, width: 400, height: 200 });
  });

  it('handles fractional device pixel ratios without losing the selection', () => {
    const rect = toImageRect(
      { x: 10, y: 10, width: 100, height: 50 },
      { width: 1200, height: 900 },
      { width: 1500, height: 1125 },
    );
    expect(rect.x).toBe(13);
    expect(rect.y).toBe(13);
    expect(rect.width).toBeGreaterThanOrEqual(124);
    expect(rect.height).toBeGreaterThanOrEqual(62);
  });

  it('clamps a selection to the image bounds', () => {
    const rect = toImageRect(
      { x: 900, y: 700, width: 500, height: 500 },
      { width: 1000, height: 800 },
      { width: 1000, height: 800 },
    );
    expect(rect.x + rect.width).toBeLessThanOrEqual(1000);
    expect(rect.y + rect.height).toBeLessThanOrEqual(800);
  });

  it('rejects selections that are too small', () => {
    expect(validateRectangleSelection({ x: 10, y: 10, width: 3, height: 100 }, { width: 800, height: 600 })).toMatch(
      /zu klein/,
    );
  });

  it('rejects selections outside the viewport', () => {
    expect(
      validateRectangleSelection({ x: 10, y: 10, width: 900, height: 100 }, { width: 800, height: 600 }),
    ).toMatch(/außerhalb/);
  });

  it('accepts a valid selection', () => {
    expect(validateRectangleSelection({ x: 10, y: 10, width: 200, height: 100 }, { width: 800, height: 600 })).toBeNull();
  });
});
