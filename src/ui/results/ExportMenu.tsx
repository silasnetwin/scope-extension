import { useEffect, useRef, useState } from 'react';
import type { ExportFormat } from '@/export';
import { Icon, type IconName } from '@/ui/shared/Icons';

const FORMATS: Array<{
  format: ExportFormat;
  label: string;
  description: string;
  icon: IconName;
}> = [
  { format: 'png', label: 'PNG', description: 'Verlustfrei, Transparenz erhalten', icon: 'image' },
  { format: 'jpeg', label: 'JPG', description: 'Qualität aus den Einstellungen', icon: 'image' },
  { format: 'txt', label: 'TXT', description: 'Bearbeiteter Text', icon: 'text' },
  { format: 'markdown', label: 'Markdown', description: 'Smart-Layout-Struktur', icon: 'layout' },
];

export interface ExportMenuProps {
  onExport: (format: ExportFormat) => void;
  busy: ExportFormat | null;
  disabled?: boolean;
}

export function ExportMenu({ onExport, busy, disabled }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || busy !== null}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {busy ? <span className="spinner" /> : <Icon name="download" size={14} />}
        Exportieren
        <Icon name="chevron-down" size={12} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          className="absolute right-0 z-50 mt-1.5 w-[238px] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[var(--shadow)] animate-rise-in"
          role="menu"
        >
          {FORMATS.map((item) => (
            <button
              key={item.format}
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-2)]"
              onClick={() => {
                setOpen(false);
                onExport(item.format);
              }}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)]">
                <Icon name={item.icon} size={14} />
              </span>
              <span className="min-w-0">
                <span className="block text-[11.5px] font-semibold text-[var(--text)]">{item.label}</span>
                <span className="block truncate text-[10px] text-[var(--text-faint)]">{item.description}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
