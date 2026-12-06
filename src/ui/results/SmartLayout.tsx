import type { LayoutBlock, LayoutDocument } from '@/shared/types';
import { Icon, type IconName } from '@/ui/shared/Icons';

const BLOCK_ICONS: Record<LayoutBlock['type'], IconName> = {
  heading: 'heading',
  paragraph: 'text',
  list: 'list',
  table: 'table',
  quote: 'quote',
  caption: 'text',
  text: 'text',
};

function TableBlock({ text }: { text: string }) {
  const rows = text
    .split('\n')
    .map((row) => row.split('|').map((cell) => cell.trim()))
    .filter((row) => row.length > 0);
  if (rows.length === 0) return null;
  const header = rows[0];
  const body = rows.slice(1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[11.5px]">
        <thead>
          <tr>
            {header.map((cell, index) => (
              <th
                key={index}
                className="border-b border-[var(--border-strong)] px-2 py-1.5 text-left font-semibold text-[var(--text)]"
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="border-b border-[var(--border)] px-2 py-1.5 text-[var(--text-muted)]"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockContent({ block }: { block: LayoutBlock }) {
  switch (block.type) {
    case 'heading': {
      const level = block.level ?? 2;
      const sizes = ['text-[19px]', 'text-[16px]', 'text-[14px]', 'text-[13px]', 'text-[12.5px]', 'text-[12px]'];
      return (
        <span
          className={`block font-semibold tracking-[-0.01em] text-[var(--text)] ${sizes[Math.min(level - 1, sizes.length - 1)]}`}
        >
          {block.text}
        </span>
      );
    }
    case 'list':
      return (
        <ul className="flex list-none flex-col gap-1">
          {block.text.split('\n').map((item, index) => (
            <li key={index} className="flex gap-2 text-[12px] leading-relaxed text-[var(--text-muted)]">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>{item.replace(/^-\s*/, '')}</span>
            </li>
          ))}
        </ul>
      );
    case 'table':
      return <TableBlock text={block.text} />;
    case 'quote':
      return (
        <blockquote className="border-l-2 border-[var(--accent)] pl-3 text-[12px] italic leading-relaxed text-[var(--text-muted)]">
          {block.text}
        </blockquote>
      );
    case 'caption':
      return <span className="block text-[11px] italic text-[var(--text-faint)]">{block.text}</span>;
    default:
      return <span className="block text-[12px] leading-relaxed text-[var(--text-muted)]">{block.text}</span>;
  }
}

export interface SmartLayoutProps {
  layout: LayoutDocument;
  activeLineIds: string[];
  onActivate: (block: LayoutBlock) => void;
}

export function SmartLayout({ layout, activeLineIds, onActivate }: SmartLayoutProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="mb-1 flex items-center gap-2">
        <span className="chip chip-accent">
          <Icon name="layout" size={11} /> Smart Layout
        </span>
        {layout.columns > 1 && <span className="chip">{layout.columns} Spalten erkannt</span>}
        <span className="ml-auto text-[10px] text-[var(--text-faint)]">
          Heuristik · Genauigkeit nicht garantiert
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {layout.blocks.map((block) => {
          const active = block.lineIds.some((id) => activeLineIds.includes(id));
          return (
            <button
              key={block.id}
              type="button"
              onClick={() => onActivate(block)}
              className={`group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                active
                  ? 'border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[var(--accent-soft)]'
                  : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--surface-2)] text-[var(--text-faint)] group-hover:text-[var(--text-muted)]">
                <Icon name={BLOCK_ICONS[block.type]} size={12} />
              </span>
              <span className="min-w-0 flex-1">
                <BlockContent block={block} />
              </span>
            </button>
          );
        })}
        {layout.blocks.length === 0 && (
          <p className="py-6 text-center text-[11.5px] text-[var(--text-faint)]">
            Kein Layout erkannt.
          </p>
        )}
      </div>
    </div>
  );
}
