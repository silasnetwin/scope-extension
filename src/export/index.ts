import type { LayoutDocument } from '@/shared/types';
import { slugify } from '@/shared/utils';
import type { ImageQuality, Settings } from '@/shared/types';
import { exportJpeg } from './jpeg';
import { buildMarkdownExport } from './markdown';
import { exportPng } from './png';
import { buildTxtExport } from './txt';

export type ExportFormat = 'png' | 'jpeg' | 'txt' | 'markdown';

export interface ExportInput {
  image: Blob;
  text: string;
  layout?: LayoutDocument | null;
  title: string;
  createdAt: number;
  settings: Pick<Settings, 'jpgQuality' | 'jpegBackground'>;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function timestamp(date: number): string {
  const d = new Date(date);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes(),
  )}`;
}

export function exportFilename(title: string, createdAt: number, format: ExportFormat): string {
  const extension = format === 'jpeg' ? 'jpg' : format === 'markdown' ? 'md' : format;
  return `${slugify(title)}-${timestamp(createdAt)}.${extension}`;
}

/** Applies real image processing for JPEG; PNG stays lossless and original. */
export async function buildExport(format: ExportFormat, input: ExportInput): Promise<ExportResult> {
  const filename = exportFilename(input.title, input.createdAt, format);
  switch (format) {
    case 'png':
      return { blob: await exportPng(input.image), filename, mimeType: 'image/png' };
    case 'jpeg':
      return {
        blob: await exportJpeg(input.image, {
          quality: input.settings.jpgQuality,
          background: input.settings.jpegBackground,
        }),
        filename,
        mimeType: 'image/jpeg',
      };
    case 'txt': {
      const content = buildTxtExport(input.text);
      return {
        blob: new Blob([content], { type: 'text/plain;charset=utf-8' }),
        filename,
        mimeType: 'text/plain',
      };
    }
    case 'markdown': {
      const content = buildMarkdownExport({ text: input.text, layout: input.layout });
      return {
        blob: new Blob([content], { type: 'text/markdown;charset=utf-8' }),
        filename,
        mimeType: 'text/markdown',
      };
    }
    default:
      throw new Error(`Unbekanntes Exportformat: ${String(format)}`);
  }
}

export function maxAreaForQuality(quality: ImageQuality): number {
  switch (quality) {
    case 'original':
      return 180_000_000;
    case 'balanced':
      return 64_000_000;
    case 'compact':
      return 24_000_000;
    default:
      return 64_000_000;
  }
}
