import { flattenToJpeg } from '@/capture/canvas-render';

export interface JpegExportOptions {
  quality: number;
  background: string;
}

/** Re-encodes a capture as JPEG, applying quality and a background for transparency. */
export async function exportJpeg(source: Blob, options: JpegExportOptions): Promise<Blob> {
  return flattenToJpeg(source, options.background, options.quality);
}
