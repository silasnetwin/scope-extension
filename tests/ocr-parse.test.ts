import { describe, expect, it } from 'vitest';
import { buildPlainText, parseOcrLines, parseOcrResult } from '@/ocr/parse-result';

const blocks = [
  {
    paragraphs: [
      {
        lines: [
          { text: 'Hello world', bbox: { x0: 10, y0: 10, x1: 110, y1: 24 }, confidence: 92 },
          { text: 'Second line', bbox: { x0: 10, y0: 28, x1: 100, y1: 42 }, confidence: 80 },
        ],
      },
      {
        lines: [{ text: 'Second paragraph', bbox: { x0: 10, y0: 60, x1: 140, y1: 74 }, confidence: 88 }],
      },
    ],
  },
  {
    lines: [{ text: 'Next block', bbox: { x0: 10, y0: 100, x1: 90, y1: 114 }, confidence: 75 }],
  },
];

describe('OCR result parsing', () => {
  it('extracts every line with text, bbox and confidence', () => {
    const lines = parseOcrLines(blocks);
    expect(lines).toHaveLength(4);
    expect(lines[0].text).toBe('Hello world');
    expect(lines[0].bbox).toEqual({ x0: 10, y0: 10, x1: 110, y1: 24 });
    expect(lines[0].confidence).toBe(92);
    expect(lines[0].blockIndex).toBe(0);
    expect(lines[2].paragraphIndex).toBe(1);
    expect(lines[3].blockIndex).toBe(1);
  });

  it('builds clean plain text with exact line offsets', () => {
    const lines = parseOcrLines(blocks);
    const plain = buildPlainText(lines);
    expect(plain.text).toBe(
      'Hello world\nSecond line\n\nSecond paragraph\n\nNext block',
    );
    for (const offset of plain.lineOffsets) {
      const line = lines.find((item) => item.id === offset.lineId)!;
      expect(plain.text.slice(offset.start, offset.end)).toBe(line.text);
    }
  });

  it('ignores empty lines and malformed blocks', () => {
    const lines = parseOcrLines([
      { paragraphs: [{ lines: [{ text: '   ' }, { text: 'Kept', bbox: { x0: 1, y0: 2, x1: 3, y1: 4 } }] }] },
      null,
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Kept']);
    expect(lines[0].bbox).toEqual({ x0: 1, y0: 2, x1: 3, y1: 4 });
  });

  it('returns a complete OCR result', () => {
    const result = parseOcrResult({ blocks }, 'deu+eng');
    expect(result.language).toBe('deu+eng');
    expect(result.lines).toHaveLength(4);
    expect(result.text).toContain('Second paragraph');
    expect(result.lineOffsets).toHaveLength(4);
  });

  it('handles a result without blocks gracefully', () => {
    const result = parseOcrResult({}, 'eng');
    expect(result.text).toBe('');
    expect(result.lines).toEqual([]);
  });
});
