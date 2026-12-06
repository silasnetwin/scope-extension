import { describe, expect, it } from 'vitest';
import {
  estimateFrameCount,
  isDocumentFullyCovered,
  maxScrollFor,
  planNextScroll,
} from '@/capture/full-page';

describe('full page scroll loop', () => {
  it('computes the maximum scroll offset', () => {
    expect(maxScrollFor(5000, 800)).toBe(4200);
    expect(maxScrollFor(600, 800)).toBe(0);
  });

  it('scrolls with overlap until the page is covered', () => {
    let covered = 800;
    let last = 0;
    const targets: number[] = [];
    for (let i = 0; i < 20; i += 1) {
      const next = planNextScroll(covered, 800, 24, 3000, last);
      if (next === null) break;
      targets.push(next);
      last = next;
      covered = Math.max(covered, next + 800);
    }
    expect(targets[0]).toBe(776);
    expect(targets.at(-1)).toBe(2200);
    expect(isDocumentFullyCovered(covered, 3000)).toBe(true);
  });

  it('stops when the page is fully covered', () => {
    expect(planNextScroll(3000, 800, 24, 3000, 2200)).toBeNull();
  });

  it('stops instead of looping when the browser cannot scroll further', () => {
    expect(planNextScroll(1500, 800, 24, 4000, 1476)).toBeNull();
  });

  it('estimates a frame count', () => {
    expect(estimateFrameCount(800, 800, 24)).toBe(1);
    expect(estimateFrameCount(10_000, 800, 24)).toBeGreaterThan(10);
  });
});
