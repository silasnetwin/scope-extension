import type { BBox, OcrLine, OcrResult } from '@/shared/types';

interface RawLine {
  text?: string;
  bbox?: Partial<BBox> & { x0?: number; y0?: number; x1?: number; y1?: number };
  confidence?: number;
}

interface RawParagraph {
  lines?: RawLine[];
}

interface RawBlock {
  paragraphs?: RawParagraph[];
  lines?: RawLine[];
  blocktype?: string;
}

function toBBox(raw: RawLine['bbox']): BBox {
  const x0 = Number(raw?.x0);
  const y0 = Number(raw?.y0);
  const x1 = Number(raw?.x1);
  const y1 = Number(raw?.y1);
  if (![x0, y0, x1, y1].every(Number.isFinite)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.max(0, Math.min(x0, x1)),
    y0: Math.max(0, Math.min(y0, y1)),
    x1: Math.max(x0, x1),
    y1: Math.max(y0, y1),
  };
}

function cleanLineText(text: string): string {
  return text.replace(/\f/g, '').replace(/[ \t]+/g, ' ').trim();
}

/** Extracts line-level OCR data (text + coordinates) from a Tesseract result. */
export function parseOcrLines(blocks: unknown): OcrLine[] {
  const result: OcrLine[] = [];
  if (!Array.isArray(blocks)) return result;
  (blocks as RawBlock[]).forEach((block, blockIndex) => {
    if (!block) return;
    const paragraphs: RawParagraph[] = block.paragraphs?.length
      ? block.paragraphs
      : block.lines?.length
        ? [{ lines: block.lines }]
        : [];
    paragraphs.forEach((paragraph, paragraphIndex) => {
      (paragraph.lines ?? []).forEach((line, lineIndex) => {
        const text = cleanLineText(line.text ?? '');
        if (!text) return;
        const bbox = toBBox(line.bbox);
        result.push({
          id: `l-${blockIndex}-${paragraphIndex}-${lineIndex}`,
          text,
          bbox,
          confidence: Number.isFinite(line.confidence) ? Number(line.confidence) : 0,
          blockIndex,
          paragraphIndex,
        });
      });
    });
  });
  return result;
}

export interface PlainTextResult {
  text: string;
  lineOffsets: Array<{ lineId: string; start: number; end: number }>;
}

/**
 * Builds clean plain text from OCR lines while preserving paragraphs and
 * keeping exact character offsets for every line.
 */
export function buildPlainText(lines: OcrLine[]): PlainTextResult {
  let text = '';
  const lineOffsets: PlainTextResult['lineOffsets'] = [];
  let lastBlock = -1;
  let lastParagraph = -1;
  for (const line of lines) {
    if (lastBlock !== -1) {
      if (line.blockIndex !== lastBlock) text += '\n\n';
      else if (line.paragraphIndex !== lastParagraph) text += '\n\n';
      else text += '\n';
    }
    const start = text.length;
    text += line.text;
    lineOffsets.push({ lineId: line.id, start, end: text.length });
    lastBlock = line.blockIndex;
    lastParagraph = line.paragraphIndex;
  }
  return { text: text.replace(/\n{3,}/g, '\n\n').trimEnd(), lineOffsets };
}

export function parseOcrResult(data: { blocks?: unknown; confidence?: number }, language: string): OcrResult {
  const lines = parseOcrLines(data.blocks);
  const plain = buildPlainText(lines);
  return { text: plain.text, lines, language, lineOffsets: plain.lineOffsets };
}
