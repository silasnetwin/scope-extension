import { describe, expect, it } from 'vitest';
import { planStitch, StitchLimitError } from '@/capture/image-stitcher';

describe('full page stitching plan', () => {
  it('covers a single viewport', () => {
    const plan = planStitch({
      frames: [{ scrollY: 0, viewportHeight: 800 }],
      pageWidth: 1000,
      pageHeight: 700,
      dpr: 1,
    });
    expect(plan.width).toBe(1000);
    expect(plan.height).toBe(700);
    expect(plan.placements).toHaveLength(1);
    expect(plan.placements[0].sourceHeight).toBe(700);
    expect(plan.uncoveredTail).toBe(0);
  });

  it('removes overlaps and keeps every pixel covered exactly once', () => {
    const plan = planStitch({
      frames: [
        { scrollY: 0, viewportHeight: 800 },
        { scrollY: 760, viewportHeight: 800 },
        { scrollY: 1200, viewportHeight: 800 },
      ],
      pageWidth: 1000,
      pageHeight: 2000,
      dpr: 1,
    });
    expect(plan.placements).toHaveLength(3);
    expect(plan.placements[0].destY).toBe(0);
    expect(plan.placements[0].destHeight).toBe(800);
    expect(plan.placements[1].sourceY).toBe(40);
    expect(plan.placements[1].destY).toBe(800);
    expect(plan.placements[2].destY).toBe(1560);
    expect(plan.placements[2].destY + plan.placements[2].destHeight).toBe(2000);
    expect(plan.uncoveredTail).toBe(0);
  });

  it('scales device pixels down when the page exceeds canvas limits', () => {
    const plan = planStitch({
      frames: [{ scrollY: 0, viewportHeight: 800 }],
      pageWidth: 2000,
      pageHeight: 60_000,
      dpr: 2,
      maxDimension: 32767,
      maxArea: 180_000_000,
    });
    expect(plan.height).toBeLessThanOrEqual(32767);
    expect(plan.width).toBeLessThanOrEqual(32767);
    expect(plan.scale).toBeLessThan(1);
    expect(plan.effectiveDpr).toBeCloseTo(plan.sourceDpr * plan.scale, 5);
  });

  it('records gaps instead of silently duplicating content', () => {
    const plan = planStitch({
      frames: [
        { scrollY: 0, viewportHeight: 800 },
        { scrollY: 900, viewportHeight: 800 },
      ],
      pageWidth: 1000,
      pageHeight: 2000,
      dpr: 1,
    });
    expect(plan.gaps).toEqual([{ start: 800, end: 900 }]);
    expect(plan.uncoveredTail).toBe(300);
  });

  it('rejects pages that are far too large', () => {
    expect(() =>
      planStitch({
        frames: [{ scrollY: 0, viewportHeight: 800 }],
        pageWidth: 1000,
        pageHeight: 2_000_000,
        dpr: 2,
        maxDimension: 32767,
        maxArea: 180_000_000,
      }),
    ).toThrow(StitchLimitError);
  });

  it('ignores frames entirely below the document height', () => {
    const plan = planStitch({
      frames: [
        { scrollY: 0, viewportHeight: 800 },
        { scrollY: 5000, viewportHeight: 800 },
      ],
      pageWidth: 800,
      pageHeight: 1000,
      dpr: 1,
    });
    expect(plan.placements).toHaveLength(1);
  });
});
