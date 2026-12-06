import { describe, expect, it } from 'vitest';
import type { OcrLine } from '@/shared/types';
import { layoutToMarkdown, reconstructLayout } from '@/ocr/layout-reconstruction';

let counter = 0;
function line(text: string, x0: number, y0: number, x1: number, y1: number, confidence = 90): OcrLine {
  counter += 1;
  return {
    id: `line-${counter}`,
    text,
    bbox: { x0, y0, x1, y1 },
    confidence,
    blockIndex: 0,
    paragraphIndex: 0,
  };
}

describe('smart layout reconstruction', () => {
  it('detects a heading by font size and merges following paragraphs', () => {
    const layout = reconstructLayout([
      line('SCOPE', 20, 10, 190, 42),
      line('This is the body text', 20, 54, 300, 68),
      line('that continues here.', 20, 72, 260, 86),
    ]);
    expect(layout.blocks[0].type).toBe('heading');
    expect(layout.blocks[0].level).toBe(1);
    expect(layout.blocks[0].text).toBe('SCOPE');
    expect(layout.blocks[1].type).toBe('paragraph');
    expect(layout.blocks[1].text).toBe('This is the body text that continues here.');
  });

  it('groups consecutive list items into one list block', () => {
    const layout = reconstructLayout([
      line('• First item', 20, 10, 200, 24),
      line('• Second item', 20, 28, 210, 42),
      line('• Third item', 20, 46, 205, 60),
    ]);
    expect(layout.blocks).toHaveLength(1);
    expect(layout.blocks[0].type).toBe('list');
    expect(layout.blocks[0].text).toBe('- First item\n- Second item\n- Third item');
    expect(layout.markdown).toContain('- First item');
  });

  it('detects a simple three column table', () => {
    const layout = reconstructLayout([
      line('Name', 20, 10, 120, 24),
      line('Menge', 220, 10, 300, 24),
      line('Preis', 420, 10, 500, 24),
      line('Apfel', 20, 32, 120, 46),
      line('3', 220, 32, 260, 46),
      line('2,50 €', 420, 32, 500, 46),
      line('Birne', 20, 54, 120, 68),
      line('2', 220, 54, 260, 68),
      line('1,20 €', 420, 54, 500, 68),
    ]);
    const table = layout.blocks.find((block) => block.type === 'table');
    expect(table).toBeDefined();
    expect(table?.text.split('\n')).toHaveLength(3);
    expect(layout.markdown).toContain('| Name | Menge | Preis |');
    expect(layout.markdown).toContain('| Apfel | 3 | 2,50 € |');
  });

  it('detects two columns and reads them column by column', () => {
    const lines: OcrLine[] = [];
    for (let row = 0; row < 4; row += 1) {
      lines.push(line(`Left ${row}`, 20, row * 20, 280, row * 20 + 14));
      lines.push(line(`Right ${row}`, 340, row * 20, 600, row * 20 + 14));
    }
    const layout = reconstructLayout(lines);
    expect(layout.columns).toBe(2);
    const texts = layout.blocks.map((block) => block.text);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toBe('Left 0 Left 1 Left 2 Left 3');
    expect(texts[1]).toBe('Right 0 Right 1 Right 2 Right 3');
  });

  it('never invents text that is not in the OCR lines', () => {
    const input = [
      line('Kapitel Eins', 20, 10, 200, 34),
      line('Ein Satz mit Inhalt.', 20, 46, 260, 60),
      line('• Punkt A', 20, 66, 160, 80),
    ];
    const layout = reconstructLayout(input);
    const words = new Set(
      input.flatMap((item) => item.text.replace(/^•\s*/, '').split(/\s+/)),
    );
    for (const block of layout.blocks) {
      for (const word of block.text.replace(/^- /gm, '').split(/\s+/).filter(Boolean)) {
        expect(words.has(word)).toBe(true);
      }
    }
  });

  it('renders Markdown for every block type', () => {
    const markdown = layoutToMarkdown([
      { id: 'a', type: 'heading', level: 2, text: 'Titel', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 }, lineIds: [] },
      { id: 'b', type: 'paragraph', text: 'Absatz', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 }, lineIds: [] },
      { id: 'c', type: 'list', text: '- Eins\n- Zwei', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 }, lineIds: [] },
      { id: 'd', type: 'quote', text: 'Zitat', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 }, lineIds: [] },
    ]);
    expect(markdown).toContain('## Titel');
    expect(markdown).toContain('Absatz');
    expect(markdown).toContain('- Eins');
    expect(markdown).toContain('> Zitat');
  });

  it('falls back to a single paragraph when no boxes are available', () => {
    const layout = reconstructLayout([
      { ...line('ohne Box', 0, 0, 0, 0) },
    ]);
    expect(layout.blocks).toHaveLength(1);
    expect(layout.blocks[0].type).toBe('paragraph');
    expect(layout.blocks[0].text).toBe('ohne Box');
  });
});
