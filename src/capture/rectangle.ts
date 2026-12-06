import { clamp, isRectUsable } from '@/shared/utils';
import type { Rect } from '@/shared/types';
import type { Size } from './capture-types';

/**
 * Maps a CSS-pixel selection rectangle (viewport relative) onto the actual
 * screenshot pixels. captureVisibleTab returns device pixels, so the scale is
 * derived from the real image size instead of assuming a devicePixelRatio.
 */
export function toImageRect(rect: Rect, viewport: Size, image: Size): Rect {
  const scaleX = viewport.width > 0 ? image.width / viewport.width : 1;
  const scaleY = viewport.height > 0 ? image.height / viewport.height : 1;
  const left = clamp(Math.round(rect.x * scaleX), 0, image.width);
  const top = clamp(Math.round(rect.y * scaleY), 0, image.height);
  const right = clamp(Math.round((rect.x + rect.width) * scaleX), 0, image.width);
  const bottom = clamp(Math.round((rect.y + rect.height) * scaleY), 0, image.height);
  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

export function validateRectangleSelection(rect: Rect, viewport: Size): string | null {
  if (!isRectUsable(rect)) return 'Die Auswahl ist zu klein. Bitte einen größeren Bereich wählen.';
  if (rect.x < -1 || rect.y < -1) return 'Die Auswahl liegt außerhalb des sichtbaren Bereichs.';
  if (rect.x + rect.width > viewport.width + 1 || rect.y + rect.height > viewport.height + 1) {
    return 'Die Auswahl liegt außerhalb des sichtbaren Bereichs.';
  }
  return null;
}
