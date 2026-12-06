import { describe, expect, it } from 'vitest';
import { buildMarkdownExport } from '@/export/markdown';
import { buildTxtExport } from '@/export/txt';
import { exportFilename } from '@/export';
import type { LayoutDocument } from '@/shared/types';

const layout: LayoutDocument = {
  columns: 1,
  markdown: '# Titel\n\nEin Absatz.\n\n- Eins\n- Zwei',
  blocks: [],
};

describe('text export', () => {
  it('normalizes line endings and preserves paragraphs', () => {
    expect(buildTxtExport('Zeile 1\r\nZeile 2  \n\n\n\nAbsatz 2')).toBe(
      'Zeile 1\nZeile 2\n\nAbsatz 2\n',
    );
  });

  it('keeps umlauts and list characters untouched', () => {
    expect(buildTxtExport('Über • Äpfel – Größe')).toBe('Über • Äpfel – Größe\n');
  });

  it('prefers the smart layout Markdown when available', () => {
    expect(buildMarkdownExport({ text: 'ignored', layout })).toBe(
      '# Titel\n\nEin Absatz.\n\n- Eins\n- Zwei\n',
    );
  });

  it('falls back to plain text Markdown with paragraphs and lists', () => {
    const markdown = buildMarkdownExport({
      text: 'Erster Absatz\nnoch eine Zeile\n\n- Eins\n- Zwei',
      layout: null,
    });
    expect(markdown).toBe('Erster Absatz noch eine Zeile\n\n- Eins\n- Zwei\n');
  });

  it('builds stable filenames per format', () => {
    const createdAt = new Date(2026, 0, 2, 3, 4).getTime();
    expect(exportFilename('Mein Screenshot: Test!', createdAt, 'png')).toBe(
      'mein-screenshot-test-20260102-0304.png',
    );
    expect(exportFilename('Mein Screenshot', createdAt, 'jpeg')).toBe(
      'mein-screenshot-20260102-0304.jpg',
    );
    expect(exportFilename('Mein Screenshot', createdAt, 'markdown')).toBe(
      'mein-screenshot-20260102-0304.md',
    );
    expect(exportFilename('Mein Screenshot', createdAt, 'txt')).toBe(
      'mein-screenshot-20260102-0304.txt',
    );
  });
});
