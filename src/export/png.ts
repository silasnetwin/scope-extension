/**
 * PNG export keeps the original lossless pixels (including transparency).
 * The capture is already a PNG blob, so it is returned untouched.
 */
export async function exportPng(source: Blob): Promise<Blob> {
  if (source.type === 'image/png') return source;
  return new Blob([await source.arrayBuffer()], { type: 'image/png' });
}
