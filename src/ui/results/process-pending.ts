import type { CaptureRecord, PendingCapture, Settings } from '@/shared/types';
import { IMAGE_QUALITY_MAX_AREA } from '@/shared/constants';
import { domainOf } from '@/shared/utils';
import { cropScreenshot, maskScreenshot } from '@/capture/canvas-render';
import { stitchFrames } from '@/capture/image-stitcher';
import { toImageRect } from '@/capture/rectangle';
import { listPendingFrames, deletePendingCapture } from '@/storage/pending-repository';
import { saveCapture } from '@/storage/capture-repository';
import { computeExpiresAt } from '@/storage/retention-manager';

export type ProgressCallback = (label: string, value: number) => void;

export async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob);
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

/**
 * Turns a pending capture (raw viewport shots or selection) into a stored
 * capture record. This is where cropping, masking and stitching actually run.
 */
export async function materializePending(
  pending: PendingCapture,
  settings: Settings,
  onProgress: ProgressCallback,
): Promise<CaptureRecord> {
  let image: Blob;
  onProgress('Aufnahme wird vorbereitet', 0.05);

  if (pending.mode === 'fullpage') {
    const storedFrames = await listPendingFrames(pending.id);
    if (storedFrames.length === 0) {
      throw new Error('Es wurden keine Screenshots für diese Aufnahme gefunden.');
    }
    onProgress('Screenshots werden zusammengesetzt', 0.12);
    const stitched = await stitchFrames(
      storedFrames.map((frame) => ({
        blob: frame.blob,
        scrollY: frame.scrollY,
        viewportHeight: frame.viewportHeight,
        dpr: frame.dpr,
      })),
      {
        pageWidth: pending.viewportWidth || pending.pageWidth || 1,
        pageHeight: pending.pageHeight || 1,
        dpr: pending.dpr || 1,
        maxArea: IMAGE_QUALITY_MAX_AREA[settings.imageQuality],
        onProgress: (done, total) => {
          onProgress('Screenshots werden zusammengesetzt', 0.12 + 0.78 * (done / Math.max(1, total)));
        },
      },
    );
    image = stitched.blob;
  } else if (pending.mode === 'rectangle') {
    if (!pending.screenshot || !pending.selection?.rect) {
      throw new Error('Die Rechteck-Auswahl ist unvollständig.');
    }
    onProgress('Auswahl wird zugeschnitten', 0.35);
    const size = await imageSize(pending.screenshot);
    const pixelRect = toImageRect(pending.selection.rect, pending.selection.viewport, size);
    image = await cropScreenshot(pending.screenshot, pixelRect);
  } else {
    if (!pending.screenshot || !pending.selection?.points) {
      throw new Error('Die Freihand-Auswahl ist unvollständig.');
    }
    onProgress('Freihand-Auswahl wird maskiert', 0.35);
    // Points are CSS pixels relative to the viewport – not screenshot pixels.
    image = await maskScreenshot(pending.screenshot, {
      points: pending.selection.points,
      imageSize: {
        width: pending.selection.viewport.width,
        height: pending.selection.viewport.height,
      },
    });
  }

  onProgress('Aufnahme wird gespeichert', 0.94);
  const size = await imageSize(image);
  const record: CaptureRecord = {
    id: pending.id,
    createdAt: pending.createdAt,
    expiresAt: computeExpiresAt(pending.createdAt),
    url: pending.url,
    title: pending.title,
    image,
    imageFormat: 'png',
    width: size.width,
    height: size.height,
    ocrText: null,
    editedText: null,
    smartLayout: null,
    ocrLines: [],
    ocrStatus: 'pending',
    ocrLanguage: '',
    mode: pending.mode,
    metadata: {
      domain: domainOf(pending.url),
      dpr: pending.dpr,
      viewportWidth: pending.viewportWidth,
      viewportHeight: pending.viewportHeight,
      scrollX: pending.scrollX,
      scrollY: pending.scrollY,
      warnings: pending.warnings,
    },
  };
  await saveCapture(record);
  await deletePendingCapture(pending.id);
  onProgress('Fertig', 1);
  return record;
}
