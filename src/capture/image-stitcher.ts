import {
  MAX_CANVAS_AREA,
  MAX_CANVAS_DIMENSION,
  MIN_STITCH_SCALE,
} from '@/shared/constants';
import type {
  StitchFrameInput,
  StitchGap,
  StitchPlacement,
  StitchPlan,
  StitchPlanInput,
} from './capture-types';

export class StitchLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StitchLimitError';
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Plans how viewport screenshots are composed into one full-page image.
 * Pure function: no canvas, fully unit-testable.
 */
export function planStitch(input: StitchPlanInput): StitchPlan {
  const maxDimension = input.maxDimension ?? MAX_CANVAS_DIMENSION;
  const maxArea = input.maxArea ?? MAX_CANVAS_AREA;
  const minScale = input.minScale ?? MIN_STITCH_SCALE;
  const dpr = input.dpr > 0 ? input.dpr : 1;
  const pageWidth = Math.max(1, input.pageWidth);
  const pageHeight = Math.max(1, input.pageHeight);
  const rawWidth = pageWidth * dpr;
  const rawHeight = pageHeight * dpr;
  const areaScale = Math.sqrt(maxArea / Math.max(1, rawWidth * rawHeight));
  const scale = Math.min(
    1,
    maxDimension / Math.max(1, rawWidth),
    maxDimension / Math.max(1, rawHeight),
    areaScale,
  );
  if (!Number.isFinite(scale) || scale < minScale) {
    throw new StitchLimitError(
      'Die Seite ist zu groß für eine einzelne Aufnahme. Bitte einen kleineren Bereich erfassen.',
    );
  }

  const ordered = input.frames
    .map((frame, index) => ({ ...frame, index }))
    .sort((a, b) => a.scrollY - b.scrollY);

  const placements: StitchPlacement[] = [];
  const gaps: StitchGap[] = [];
  let coveredUntil = 0;

  for (const frame of ordered) {
    const frameTop = clamp(frame.scrollY, 0, pageHeight);
    const frameBottom = clamp(frame.scrollY + frame.viewportHeight, 0, pageHeight);
    if (frameBottom <= frameTop) continue;
    if (frameTop > coveredUntil + 0.5) {
      gaps.push({ start: coveredUntil, end: frameTop });
    }
    const top = Math.max(frameTop, coveredUntil);
    const bottom = frameBottom;
    if (bottom - top <= 0.5) continue;
    placements.push({
      frameIndex: frame.index,
      sourceY: (top - frameTop) * dpr,
      sourceHeight: (bottom - top) * dpr,
      destY: top * dpr * scale,
      destHeight: (bottom - top) * dpr * scale,
    });
    coveredUntil = Math.max(coveredUntil, bottom);
  }

  return {
    width: Math.max(1, Math.floor(rawWidth * scale)),
    height: Math.max(1, Math.floor(rawHeight * scale)),
    scale,
    sourceDpr: dpr,
    effectiveDpr: dpr * scale,
    placements,
    gaps,
    uncoveredTail: Math.max(0, pageHeight - coveredUntil),
  };
}

export interface StitchFrame extends StitchFrameInput {
  blob: Blob;
}

export interface StitchOptions {
  pageWidth: number;
  pageHeight: number;
  dpr: number;
  maxDimension?: number;
  maxArea?: number;
  minScale?: number;
  background?: string;
  onProgress?: (done: number, total: number) => void;
}

export interface StitchResult {
  blob: Blob;
  width: number;
  height: number;
  scale: number;
  plan: StitchPlan;
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Das zusammengesetzte Bild konnte nicht erzeugt werden.'));
    }, 'image/png');
  });
}

/** Composes viewport frames on a canvas. Browser context only. */
export async function stitchFrames(frames: StitchFrame[], options: StitchOptions): Promise<StitchResult> {
  const plan = planStitch({
    frames,
    pageWidth: options.pageWidth,
    pageHeight: options.pageHeight,
    dpr: options.dpr,
    maxDimension: options.maxDimension,
    maxArea: options.maxArea,
    minScale: options.minScale,
  });
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new StitchLimitError('Canvas ist in diesem Browser nicht verfügbar.');
  ctx.fillStyle = options.background ?? '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const total = plan.placements.length;
  let done = 0;
  try {
    for (const placement of plan.placements) {
      const frame = frames[placement.frameIndex];
      if (!frame) continue;
      const bitmap = await createImageBitmap(frame.blob);
      try {
        const sourceY = Math.min(placement.sourceY, bitmap.height);
        const sourceHeight = Math.max(0, Math.min(placement.sourceHeight, bitmap.height - sourceY));
        if (sourceHeight > 0) {
          ctx.drawImage(
            bitmap,
            0,
            sourceY,
            bitmap.width,
            sourceHeight,
            0,
            placement.destY,
            canvas.width,
            (sourceHeight / plan.sourceDpr) * plan.scale,
          );
        }
      } finally {
        bitmap.close();
      }
      done += 1;
      options.onProgress?.(done, total);
    }
  } catch (error) {
    throw new StitchLimitError(
      `Die Aufnahme konnte nicht zusammengesetzt werden: ${
        error instanceof Error ? error.message : 'unbekannter Fehler'
      }`,
    );
  }

  if (plan.gaps.length > 0 || plan.uncoveredTail > 1) {
    console.warn('[SCOPE] Lücken beim Zusammensetzen', plan.gaps, plan.uncoveredTail);
  }
  return { blob: await canvasToPng(canvas), width: canvas.width, height: canvas.height, scale: plan.scale, plan };
}
