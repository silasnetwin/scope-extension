import { useEffect, useRef, useState } from 'react';
import type { OcrLine } from '@/shared/types';
import { Icon } from '@/ui/shared/Icons';

export interface ScreenshotViewerProps {
  imageUrl: string;
  width: number;
  height: number;
  lines: OcrLine[];
  activeLineIds: string[];
  onLineClick: (line: OcrLine) => void;
}

export function ScreenshotViewer({
  imageUrl,
  width,
  height,
  lines,
  activeLineIds,
  onLineClick,
}: ScreenshotViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [showBoxes, setShowBoxes] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeLineIds.length === 0 || !scrollRef.current) return;
    const container = scrollRef.current;
    const target = [...container.querySelectorAll<HTMLElement>('[data-line]')].find(
      (element) => element.dataset.line === activeLineIds[0],
    );
    if (target) {
      const top = target.offsetTop - container.clientHeight / 2 + target.offsetHeight / 2;
      const left = target.offsetLeft - container.clientWidth / 2 + target.offsetWidth / 2;
      container.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: 'smooth' });
    }
  }, [activeLineIds]);

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--text-faint)]">
          <Icon name="image" size={13} /> Screenshot
          <span className="ml-1 font-normal normal-case tracking-normal text-[var(--text-faint)]">
            {width} × {height}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowBoxes((value) => !value)}
            title={showBoxes ? 'OCR-Bereiche ausblenden' : 'OCR-Bereiche einblenden'}
          >
            <Icon name={showBoxes ? 'eye' : 'eye-off'} size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.25).toFixed(2))))}
            title="Verkleinern"
          >
            <Icon name="zoom-out" size={15} />
          </button>
          <button
            type="button"
            className="min-w-[42px] rounded-md px-1 py-1 text-[10.5px] font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
            onClick={() => setZoom(1)}
            title="Auf Breite einpassen"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))}
            title="Vergrößern"
          >
            <Icon name="zoom-in" size={15} />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="relative max-h-[calc(100vh-230px)] min-h-[180px] overflow-auto bg-[var(--bg-elevated)] p-3"
      >
        <div className="relative mx-auto" style={{ width: `${zoom * 100}%` }}>
          <img
            src={imageUrl}
            alt="Aufnahme"
            className="block h-auto w-full select-none rounded-md"
            draggable={false}
          />
          {showBoxes && (
            <div className="absolute inset-0">
              {lines.map((line) => {
                const active = activeLineIds.includes(line.id);
                if (line.bbox.x1 <= line.bbox.x0) return null;
                const style = {
                  left: `${(line.bbox.x0 / width) * 100}%`,
                  top: `${(line.bbox.y0 / height) * 100}%`,
                  width: `${((line.bbox.x1 - line.bbox.x0) / width) * 100}%`,
                  height: `${((line.bbox.y1 - line.bbox.y0) / height) * 100}%`,
                };
                return (
                  <button
                    key={line.id}
                    type="button"
                    data-line={line.id}
                    style={style}
                    onClick={() => onLineClick(line)}
                    title={`${line.text}${line.confidence ? ` · ${Math.round(line.confidence)}%` : ''}`}
                    className={`absolute rounded-[2px] border transition-colors ${
                      active
                        ? 'z-10 border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_28%,transparent)]'
                        : line.confidence > 0 && line.confidence < 55
                          ? 'border-dashed border-[color-mix(in_srgb,var(--warning)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]'
                          : 'border-transparent hover:border-[color-mix(in_srgb,var(--accent)_70%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
      {lines.length > 0 && (
        <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-1.5 text-[9.5px] text-[var(--text-faint)]">
          <span>Klick auf einen Bereich markiert den Text.</span>
          <span>{lines.length} Zeilen erkannt</span>
        </div>
      )}
    </div>
  );
}
