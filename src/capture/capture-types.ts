import type { Point, Rect } from '@/shared/types';

export interface Size {
  width: number;
  height: number;
}

export interface StitchFrameInput {
  scrollY: number;
  viewportHeight: number;
}

export interface StitchPlacement {
  frameIndex: number;
  /** Source rectangle inside the viewport screenshot, device px. */
  sourceY: number;
  sourceHeight: number;
  /** Destination rectangle inside the stitched canvas, device px. */
  destY: number;
  destHeight: number;
}

export interface StitchGap {
  start: number;
  end: number;
}

export interface StitchPlan {
  width: number;
  height: number;
  scale: number;
  sourceDpr: number;
  effectiveDpr: number;
  placements: StitchPlacement[];
  gaps: StitchGap[];
  uncoveredTail: number;
}

export interface StitchPlanInput {
  frames: StitchFrameInput[];
  pageWidth: number;
  pageHeight: number;
  dpr: number;
  maxDimension?: number;
  maxArea?: number;
  minScale?: number;
}

export interface CaptureGeometry {
  rect?: Rect;
  points?: Point[];
  viewport: Size;
}
