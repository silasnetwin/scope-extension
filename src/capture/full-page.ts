/**
 * Pure helpers for the full-page capture loop. The actual scrolling and
 * screenshotting lives in the content script and service worker.
 */

export function maxScrollFor(pageHeight: number, viewportHeight: number): number {
  return Math.max(0, pageHeight - viewportHeight);
}

/**
 * Next scroll target after a frame covered [0, coveredUntil).
 * Returns null when the page is fully covered or no progress is possible.
 */
export function planNextScroll(
  coveredUntil: number,
  viewportHeight: number,
  overlap: number,
  pageHeight: number,
  lastScrollY: number,
): number | null {
  if (coveredUntil >= pageHeight - 1) return null;
  const maxScroll = maxScrollFor(pageHeight, viewportHeight);
  const target = Math.min(Math.max(0, coveredUntil - overlap), maxScroll);
  if (target <= lastScrollY + 0.5 && coveredUntil < pageHeight - 1) {
    // Browser cannot scroll any further (or is stuck): stop instead of looping.
    return null;
  }
  return target;
}

export function estimateFrameCount(
  pageHeight: number,
  viewportHeight: number,
  overlap: number,
): number {
  if (pageHeight <= viewportHeight) return 1;
  const step = Math.max(1, viewportHeight - overlap);
  return Math.min(500, Math.ceil((pageHeight - viewportHeight) / step) + 1);
}

export function isDocumentFullyCovered(coveredUntil: number, pageHeight: number): boolean {
  return coveredUntil >= pageHeight - 1;
}
