import type { LayoutDocument } from '@/shared/types';

function plainTextToMarkdown(text: string): string {
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  return paragraphs
    .map((paragraph) => {
      const lines = paragraph.split('\n');
      if (lines.length > 1 && lines.every((line) => /^[-•*]\s+/.test(line))) {
        return lines.map((line) => `- ${line.replace(/^[-•*]\s+/, '')}`).join('\n');
      }
      return lines.join(' ');
    })
    .join('\n\n');
}

export interface MarkdownOptions {
  text: string;
  layout?: LayoutDocument | null;
}

/** Builds Markdown from the smart layout when available, else from plain text. */
export function buildMarkdownExport({ text, layout }: MarkdownOptions): string {
  const body = layout?.markdown?.trim() ? layout.markdown.trim() : plainTextToMarkdown(text);
  return `${body}\n`;
}
