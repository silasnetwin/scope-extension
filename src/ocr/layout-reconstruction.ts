import type { BBox, LayoutBlock, LayoutBlockType, LayoutDocument, OcrLine } from '@/shared/types';

/**
 * Heuristic layout reconstruction from OCR line boxes.
 * It never invents text: every character in the output comes from a line.
 * Accuracy is best effort and explicitly not guaranteed.
 */

interface Row {
  lines: OcrLine[];
  y0: number;
  y1: number;
}

interface TableResult {
  blocks: LayoutBlock[];
  consumed: Set<string>;
}

interface BlockBuilder {
  lines: OcrLine[];
  type: LayoutBlockType;
  level?: number;
  column: number;
  fullWidth: boolean;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const BULLET_RE = /^([•·▪◦‣∙*\-–—]|\d{1,2}[.)])\s+/;

function lineHeight(line: OcrLine): number {
  return Math.max(0, line.bbox.y1 - line.bbox.y0);
}

function lineWidth(line: OcrLine): number {
  return Math.max(0, line.bbox.x1 - line.bbox.x0);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function unionBBox(lines: OcrLine[]): BBox {
  return lines.reduce<BBox>(
    (box, line) => ({
      x0: Math.min(box.x0, line.bbox.x0),
      y0: Math.min(box.y0, line.bbox.y0),
      x1: Math.max(box.x1, line.bbox.x1),
      y1: Math.max(box.y1, line.bbox.y1),
    }),
    { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity },
  );
}

function isBulletOnly(text: string): boolean {
  return /^([•·▪◦‣∙*\-–—]|\d{1,2}[.)])$/.test(text.trim());
}

function startsListItem(text: string): boolean {
  return BULLET_RE.test(text.trim());
}

function cleanCellText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function buildRows(lines: OcrLine[]): Row[] {
  const sorted = [...lines].sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows: Row[] = [];
  for (const line of sorted) {
    const center = (line.bbox.y0 + line.bbox.y1) / 2;
    const row = rows.find((candidate) => {
      const overlap = Math.min(candidate.y1, line.bbox.y1) - Math.max(candidate.y0, line.bbox.y0);
      const height = Math.min(candidate.y1 - candidate.y0, lineHeight(line)) || 1;
      return overlap / height > 0.4 || (center >= candidate.y0 && center <= candidate.y1);
    });
    if (row) {
      row.lines.push(line);
      row.y0 = Math.min(row.y0, line.bbox.y0);
      row.y1 = Math.max(row.y1, line.bbox.y1);
    } else {
      rows.push({ lines: [line], y0: line.bbox.y0, y1: line.bbox.y1 });
    }
  }
  return rows.sort((a, b) => a.y0 - b.y0);
}

function rowSegments(row: Row): OcrLine[] {
  const sorted = [...row.lines].sort((a, b) => a.bbox.x0 - b.bbox.x0);
  const merged: OcrLine[] = [];
  for (const line of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && isBulletOnly(prev.text)) {
      merged[merged.length - 1] = {
        ...line,
        text: `${prev.text.trim()} ${line.text}`,
        bbox: {
          x0: Math.min(prev.bbox.x0, line.bbox.x0),
          y0: Math.min(prev.bbox.y0, line.bbox.y0),
          x1: Math.max(prev.bbox.x1, line.bbox.x1),
          y1: Math.max(prev.bbox.y1, line.bbox.y1),
        },
      };
    } else {
      merged.push(line);
    }
  }
  return merged;
}

function detectTables(rows: Row[], medianHeight: number): TableResult {
  const consumed = new Set<string>();
  const blocks: LayoutBlock[] = [];
  let index = 0;
  while (index < rows.length) {
    const segments = rowSegments(rows[index]).filter((line) => line.text.trim());
    if (segments.length < 2) {
      index += 1;
      continue;
    }
    const run: OcrLine[][] = [segments];
    let next = index + 1;
    while (next < rows.length) {
      const candidate = rowSegments(rows[next]).filter((line) => line.text.trim());
      if (candidate.length !== segments.length) break;
      const verticalGap = rows[next].y0 - rows[next - 1].y1;
      if (verticalGap > medianHeight * 2.2) break;
      run.push(candidate);
      next += 1;
    }
    const columnCount = segments.length;
    const numericCells = run
      .flat()
      .filter((cell) => /[\d€$%.,:/-]{2,}/.test(cell.text)).length;
    const looksLikeTable =
      run.length >= 2 &&
      (columnCount >= 3 ||
        (columnCount === 2 && run.length >= 3 && numericCells / (run.length * columnCount) >= 0.4));
    if (looksLikeTable) {
      const allLines = run.flat();
      allLines.forEach((line) => consumed.add(line.id));
      const text = run
        .map((row) => row.map((cell) => cleanCellText(cell.text)).join(' | '))
        .join('\n');
      blocks.push({
        id: `table-${blocks.length}`,
        type: 'table',
        text,
        bbox: unionBBox(allLines),
        lineIds: allLines.map((line) => line.id),
      });
      index = next;
    } else {
      index += 1;
    }
  }
  return { blocks, consumed };
}

function detectColumns(rows: Row[], pageWidth: number): { count: number; boundaries: number[] } {
  const clusters: Array<{ center: number; votes: number }> = [];
  for (const row of rows) {
    const segments = rowSegments(row).filter((line) => line.text.trim() && !isBulletOnly(line.text));
    if (segments.length < 2 || segments.length > 4) continue;
    for (let i = 1; i < segments.length; i += 1) {
      const gap = segments[i].bbox.x0 - segments[i - 1].bbox.x1;
      if (gap < pageWidth * 0.07) continue;
      const center = (segments[i].bbox.x0 + segments[i - 1].bbox.x1) / 2;
      const cluster = clusters.find((item) => Math.abs(item.center - center) < pageWidth * 0.06);
      if (cluster) {
        cluster.center = (cluster.center * cluster.votes + center) / (cluster.votes + 1);
        cluster.votes += 1;
      } else {
        clusters.push({ center, votes: 1 });
      }
    }
  }
  const boundaries = clusters
    .filter((cluster) => cluster.votes >= 3)
    .sort((a, b) => a.center - b.center)
    .slice(0, 2)
    .map((cluster) => cluster.center);
  return { count: boundaries.length + 1, boundaries };
}

function columnOf(line: OcrLine, boundaries: number[]): number {
  const center = (line.bbox.x0 + line.bbox.x1) / 2;
  return boundaries.filter((boundary) => center > boundary).length;
}

function headingLevel(line: OcrLine, medianHeight: number): number | null {
  if (medianHeight <= 0) return null;
  const ratio = lineHeight(line) / medianHeight;
  if (line.text.trim().length > 140) return null;
  if (ratio >= 1.9) return 1;
  if (ratio >= 1.5) return 2;
  if (ratio >= 1.22) return 3;
  return null;
}

function joinParagraphText(previous: string, next: string): string {
  if (previous.endsWith('-') && /^[a-zäöüß]/.test(next.trim())) {
    return `${previous.slice(0, -1)}${next.trim()}`;
  }
  return `${previous} ${next.trim()}`;
}

function blockTypeFor(line: OcrLine, medianHeight: number): { type: LayoutBlockType; level?: number } {
  const level = headingLevel(line, medianHeight);
  if (level) return { type: 'heading', level };
  if (startsListItem(line.text)) return { type: 'list' };
  if (lineHeight(line) > 0 && lineHeight(line) < medianHeight * 0.78) return { type: 'caption' };
  if (line.text.trim().startsWith('>')) return { type: 'quote' };
  return { type: 'paragraph' };
}

function canAppend(builder: BlockBuilder, line: OcrLine, column: number, medianHeight: number): boolean {
  if (builder.fullWidth) return false;
  if (builder.column !== column) return false;
  if (builder.type === 'heading' || builder.type === 'caption') return false;
  if (builder.type === 'list' && !startsListItem(line.text)) return false;
  if (builder.type !== 'list' && startsListItem(line.text)) return false;
  const last = builder.lines[builder.lines.length - 1];
  const gap = line.bbox.y0 - last.bbox.y1;
  if (gap > Math.max(medianHeight * 1.5, 12)) return false;
  const heightRatio = lineHeight(last) > 0 ? lineHeight(line) / lineHeight(last) : 1;
  if (heightRatio > 1.45 || heightRatio < 0.69) return false;
  if (headingLevel(line, medianHeight)) return false;
  const overlap = Math.min(builder.x1, line.bbox.x1) - Math.max(builder.x0, line.bbox.x0);
  const minWidth = Math.min(builder.x1 - builder.x0, lineWidth(line)) || 1;
  if (overlap / minWidth < 0.25) return false;
  return true;
}

function builderToBlock(builder: BlockBuilder, index: number): LayoutBlock {
  const text = builder.lines
    .map((line) => line.text.trim())
    .reduce((acc, value) => (acc ? joinParagraphText(acc, value) : value), '');
  let finalText = text;
  if (builder.type === 'list') {
    finalText = builder.lines
      .map((line) => `- ${line.text.trim().replace(BULLET_RE, '')}`)
      .join('\n');
  } else if (builder.type === 'quote') {
    finalText = text.replace(/^>\s*/, '');
  }
  return {
    id: `b-${index}`,
    type: builder.type,
    level: builder.level,
    text: finalText,
    bbox: unionBBox(builder.lines),
    lineIds: builder.lines.map((line) => line.id),
  };
}

export function layoutToMarkdown(blocks: LayoutBlock[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        parts.push(`${'#'.repeat(Math.min(6, Math.max(1, block.level ?? 2)))} ${block.text}`);
        break;
      case 'list':
        parts.push(block.text);
        break;
      case 'table': {
        const rows = block.text
          .split('\n')
          .map((row) => row.split('|').map((cell) => cleanCellText(cell).replace(/\|/g, '\\|')));
        if (rows.length > 0) {
          const header = `| ${rows[0].join(' | ')} |`;
          const divider = `| ${rows[0].map(() => '---').join(' | ')} |`;
          const body = rows.slice(1).map((row) => `| ${row.join(' | ')} |`);
          parts.push([header, divider, ...body].join('\n'));
        }
        break;
      }
      case 'quote':
        parts.push(
          block.text
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n'),
        );
        break;
      case 'caption':
        parts.push(`*${block.text}*`);
        break;
      default:
        parts.push(block.text);
    }
  }
  return parts.filter(Boolean).join('\n\n');
}

export function reconstructLayout(lines: OcrLine[]): LayoutDocument {
  const usable = lines.filter((line) => line.text.trim());
  const withBox = usable.filter(
    (line) => line.bbox.x1 > line.bbox.x0 && line.bbox.y1 > line.bbox.y0,
  );
  if (withBox.length === 0) {
    const text = usable.map((line) => line.text).join('\n');
    const blocks: LayoutBlock[] = text
      ? [
          {
            id: 'b-0',
            type: 'paragraph',
            text,
            bbox: { x0: 0, y0: 0, x1: 0, y1: 0 },
            lineIds: usable.map((line) => line.id),
          },
        ]
      : [];
    return { blocks, columns: 1, markdown: layoutToMarkdown(blocks) };
  }

  const medianHeight = median(withBox.map(lineHeight)) || 10;
  const pageWidth = Math.max(...withBox.map((line) => line.bbox.x1)) || 1;
  const rows = buildRows(withBox);
  const tables = detectTables(rows, medianHeight);
  const remainingRows = rows
    .map((row) => ({ ...row, lines: row.lines.filter((line) => !tables.consumed.has(line.id)) }))
    .filter((row) => row.lines.length > 0);
  const columns = detectColumns(remainingRows, pageWidth);

  const builders: BlockBuilder[] = [];
  const open = new Map<number, BlockBuilder>();

  const close = (column: number) => {
    const builder = open.get(column);
    if (builder) {
      builders.push(builder);
      open.delete(column);
    }
  };
  const closeAll = () => {
    for (const column of [...open.keys()]) close(column);
  };

  for (const row of remainingRows) {
    const segments = rowSegments(row).filter((line) => line.text.trim());
    for (const line of segments) {
      const column = columnOf(line, columns.boundaries);
      const fullWidth = columns.count > 1 && lineWidth(line) > pageWidth * 0.68;
      if (fullWidth) closeAll();
      const current = fullWidth ? undefined : open.get(column);
      if (current && canAppend(current, line, column, medianHeight)) {
        current.lines.push(line);
        current.x0 = Math.min(current.x0, line.bbox.x0);
        current.x1 = Math.max(current.x1, line.bbox.x1);
        current.y1 = Math.max(current.y1, line.bbox.y1);
      } else {
        if (current) close(column);
        const kind = blockTypeFor(line, medianHeight);
        const builder: BlockBuilder = {
          lines: [line],
          type: kind.type,
          level: kind.level,
          column,
          fullWidth,
          x0: line.bbox.x0,
          x1: line.bbox.x1,
          y0: line.bbox.y0,
          y1: line.bbox.y1,
        };
        if (fullWidth) builders.push(builder);
        else open.set(column, builder);
      }
    }
  }
  closeAll();

  const blockObjects = builders.map((builder, index) => builderToBlock(builder, index));
  const all = [...tables.blocks, ...blockObjects];

  // Reading order: header/footer full-width blocks stay in place, columns are
  // read column by column inside the multi-column zone.
  if (columns.count <= 1) {
    all.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  } else {
    const fullWidthBlocks = all.filter((block) => block.bbox.x1 - block.bbox.x0 > pageWidth * 0.68);
    const bandOf = (block: LayoutBlock): number =>
      fullWidthBlocks.filter((full) => full.bbox.y0 < block.bbox.y0).length;
    const columnIndexOfBlock = (block: LayoutBlock): number => {
      const center = (block.bbox.x0 + block.bbox.x1) / 2;
      return columns.boundaries.filter((boundary) => center > boundary).length;
    };
    all.sort((a, b) => {
      const aFull = fullWidthBlocks.includes(a);
      const bFull = fullWidthBlocks.includes(b);
      const bandA = bandOf(a);
      const bandB = bandOf(b);
      if (bandA !== bandB) return bandA - bandB;
      if (aFull !== bFull) return aFull ? -1 : 1;
      if (!aFull && !bFull) {
        const columnDelta = columnIndexOfBlock(a) - columnIndexOfBlock(b);
        if (columnDelta !== 0) return columnDelta;
      }
      return a.bbox.y0 - b.bbox.y0;
    });
  }

  const ordered = all.map((block, index) => ({ ...block, id: `b-${index}` }));
  return {
    blocks: ordered,
    columns: columns.count,
    markdown: layoutToMarkdown(ordered),
  };
}
