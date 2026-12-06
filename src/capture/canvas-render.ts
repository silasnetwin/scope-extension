import type { Point, Rect } from '@/shared/types';
import type { Size } from './capture-types';

async function blobToBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Bild konnte nicht erzeugt werden.'))),
      type,
      quality,
    );
  });
}

/** Crops a screenshot to a device-pixel rectangle. */
export async function cropScreenshot(source: Blob, rect: Rect): Promise<Blob> {
  const bitmap = await blobToBitmap(source);
  try {
    const width = Math.max(1, Math.min(Math.round(rect.width), bitmap.width));
    const height = Math.max(1, Math.min(Math.round(rect.height), bitmap.height));
    const x = Math.max(0, Math.min(Math.round(rect.x), bitmap.width - width));
    const y = Math.max(0, Math.min(Math.round(rect.y), bitmap.height - height));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas ist nicht verfügbar.');
    ctx.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
    return await canvasToBlob(canvas, 'image/png');
  } finally {
    bitmap.close();
  }
}

export interface MaskOptions {
  /** Draws the selected polygon and leaves everything else transparent. */
  points: Point[];
  imageSize: Size;
  /** Optional fill behind transparent areas (e.g. for JPEG exports). */
  background?: string;
}

/** Masks a screenshot with a closed freehand polygon. */
export async function maskScreenshot(source: Blob, options: MaskOptions): Promise<Blob> {
  const bitmap = await blobToBitmap(source);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas ist nicht verfügbar.');
    if (options.background) {
      ctx.fillStyle = options.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const scaleX = bitmap.width / Math.max(1, options.imageSize.width);
    const scaleY = bitmap.height / Math.max(1, options.imageSize.height);
    ctx.save();
    ctx.beginPath();
    options.points.forEach((point, index) => {
      const x = point.x * scaleX;
      const y = point.y * scaleY;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(bitmap, 0, 0);
    ctx.restore();
    return await canvasToBlob(canvas, options.background ? 'image/jpeg' : 'image/png', 0.92);
  } finally {
    bitmap.close();
  }
}

/** Converts any image blob into a JPEG with a solid background. */
export async function flattenToJpeg(
  source: Blob,
  background: string,
  quality: number,
): Promise<Blob> {
  const bitmap = await blobToBitmap(source);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas ist nicht verfügbar.');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    return await canvasToBlob(canvas, 'image/jpeg', quality);
  } finally {
    bitmap.close();
  }
}

/** Resizes an image, preserving aspect ratio. */
export async function resizeImage(source: Blob, maxDimension: number): Promise<Blob> {
  const bitmap = await blobToBitmap(source);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1) return source;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas ist nicht verfügbar.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvasToBlob(canvas, 'image/png');
  } finally {
    bitmap.close();
  }
}
