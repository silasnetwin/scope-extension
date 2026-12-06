import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CaptureRecord,
  LayoutBlock,
  OcrLine,
  OcrProgress,
} from '@/shared/types';
import { CAPTURE_MODE_META } from '@/shared/constants';
import {
  daysLeft,
  downloadBlob,
  errorMessage,
  formatBytes,
  formatDate,
} from '@/shared/utils';
import { buildExport, type ExportFormat } from '@/export';
import { recognizeImage } from '@/ocr/ocr-engine';
import { reconstructLayout } from '@/ocr/layout-reconstruction';
import { buildPlainText } from '@/ocr/parse-result';
import { deleteCapture, getCapture, updateCapture } from '@/storage/capture-repository';
import { getPendingCapture } from '@/storage/pending-repository';
import { Icon } from '@/ui/shared/Icons';
import { Logo } from '@/ui/shared/Logo';
import { ThemeToggle } from '@/ui/shared/ThemeToggle';
import { useToast } from '@/ui/shared/Toast';
import { useSettings } from '@/ui/shared/useSettings';
import { ExportMenu } from './ExportMenu';
import { materializePending } from './process-pending';
import { ScreenshotViewer } from './ScreenshotViewer';
import { SmartLayout } from './SmartLayout';

type Phase = 'loading' | 'processing' | 'ocr' | 'ready' | 'error';
type SaveState = 'idle' | 'saving' | 'saved';

const MODE_LABEL = CAPTURE_MODE_META;

export function ResultsPage() {
  const { settings, ready: settingsReady } = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const toast = useToast();

  const [record, setRecord] = useState<CaptureRecord | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState<{ label: string; value: number }>({
    label: 'Aufnahme wird geladen',
    value: 0,
  });
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [editedText, setEditedText] = useState('');
  const [view, setView] = useState<'text' | 'layout'>('text');
  const [activeLineIds, setActiveLineIds] = useState<string[]>([]);
  const [pendingSelection, setPendingSelection] = useState<OcrLine | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [copied, setCopied] = useState<'text' | 'image' | null>(null);

  const bootRef = useRef(false);
  const ocrRunning = useRef(false);
  const editTimer = useRef<number | null>(null);
  const savedTimer = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const plain = useMemo(() => buildPlainText(record?.ocrLines ?? []), [record?.ocrLines]);
  const rawOffsetByLine = useMemo(
    () => new Map(plain.lineOffsets.map((entry) => [entry.lineId, entry.start])),
    [plain],
  );

  const selectLineInText = (line: OcrLine) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const rawStart = rawOffsetByLine.get(line.id) ?? 0;
    const text = textarea.value;
    if (!line.text) return;
    const occurrences: number[] = [];
    let index = text.indexOf(line.text);
    while (index !== -1 && occurrences.length < 50) {
      occurrences.push(index);
      index = text.indexOf(line.text, index + Math.max(1, line.text.length));
    }
    if (occurrences.length === 0) return;
    const best = occurrences.reduce((a, b) =>
      Math.abs(b - rawStart) < Math.abs(a - rawStart) ? b : a,
    );
    textarea.focus();
    textarea.setSelectionRange(best, best + line.text.length);
    const ratio = best / Math.max(1, text.length);
    textarea.scrollTop = Math.max(0, ratio * textarea.scrollHeight - textarea.clientHeight / 2);
  };

  useEffect(() => {
    if (!pendingSelection) return;
    selectLineInText(pendingSelection);
    setPendingSelection(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSelection, view]);

  useEffect(() => {
    if (!record) return;
    const url = URL.createObjectURL(record.image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [record?.image]);

  useEffect(
    () => () => {
      if (editTimer.current) window.clearTimeout(editTimer.current);
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    },
    [],
  );

  async function runOcr(target: CaptureRecord) {
    if (ocrRunning.current) return;
    ocrRunning.current = true;
    setPhase('ocr');
    setError(null);
    setOcrProgress({ status: 'OCR wird vorbereitet', progress: 0 });
    try {
      await updateCapture(target.id, { ocrStatus: 'running', ocrError: undefined });
      const result = await recognizeImage(target.image, settingsRef.current.ocrLanguages, (value) =>
        setOcrProgress(value),
      );
      const layout = reconstructLayout(result.lines);
      const updated = await updateCapture(target.id, {
        ocrText: result.text,
        ocrLines: result.lines,
        smartLayout: layout,
        ocrStatus: 'done',
        ocrLanguage: result.language,
        ocrError: undefined,
      });
      if (updated) {
        setRecord(updated);
        setEditedText((current) => (current.trim() ? current : updated.ocrText ?? ''));
      }
      setPhase('ready');
    } catch (ocrError) {
      const message = errorMessage(ocrError);
      setError(message);
      setPhase('error');
      await updateCapture(target.id, { ocrStatus: 'error', ocrError: message }).catch(() => undefined);
    } finally {
      ocrRunning.current = false;
      setOcrProgress(null);
    }
  }

  useEffect(() => {
    if (!settingsReady || bootRef.current) return;
    bootRef.current = true;
    let active = true;
    void (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const pendingId = params.get('pending');
        if (pendingId) {
          const pending = await getPendingCapture(pendingId);
          if (!pending) throw new Error('Die ausstehende Aufnahme wurde nicht gefunden.');
          setPhase('processing');
          const created = await materializePending(pending, settingsRef.current, (label, value) =>
            setProgress({ label, value }),
          );
          if (!active) return;
          window.history.replaceState(null, '', `results.html?captureId=${encodeURIComponent(created.id)}`);
          setRecord(created);
          setEditedText(created.editedText ?? created.ocrText ?? '');
          setPhase('ready');
          void runOcr(created);
          return;
        }
        const captureId = params.get('captureId');
        if (!captureId) throw new Error('Es wurde keine Aufnahme angegeben.');
        const existing = await getCapture(captureId);
        if (!existing) throw new Error('Diese Aufnahme wurde nicht gefunden oder bereits gelöscht.');
        if (existing.expiresAt <= Date.now()) {
          await deleteCapture(existing.id);
          if (active) {
            setExpired(true);
            setError('Diese Aufnahme ist abgelaufen und wurde gelöscht.');
            setPhase('error');
          }
          return;
        }
        if (!active) return;
        setRecord(existing);
        setEditedText(existing.editedText ?? existing.ocrText ?? '');
        if (existing.ocrStatus === 'error') {
          setError(existing.ocrError ?? 'Die Texterkennung ist fehlgeschlagen.');
          setPhase('error');
        } else {
          setPhase('ready');
          if (!existing.ocrText) void runOcr(existing);
        }
      } catch (loadError) {
        if (active) {
          setError(errorMessage(loadError));
          setPhase('error');
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady]);

  const handleEdit = (value: string) => {
    setEditedText(value);
    if (!record) return;
    setSaveState('saving');
    if (editTimer.current) window.clearTimeout(editTimer.current);
    editTimer.current = window.setTimeout(() => {
      void updateCapture(record.id, { editedText: value })
        .then(() => {
          setSaveState('saved');
          if (savedTimer.current) window.clearTimeout(savedTimer.current);
          savedTimer.current = window.setTimeout(() => setSaveState('idle'), 1600);
        })
        .catch((saveError) => {
          setSaveState('idle');
          toast.push(`Text konnte nicht gespeichert werden: ${errorMessage(saveError)}`, 'error');
        });
    }, 700);
  };

  const handleLineClick = (line: OcrLine) => {
    setActiveLineIds([line.id]);
    setPendingSelection(line);
  };

  const handleBlockActivate = (block: LayoutBlock) => {
    setActiveLineIds(block.lineIds);
  };

  const syncActiveFromCaret = () => {
    const textarea = textareaRef.current;
    if (!textarea || !record) return;
    const caret = textarea.selectionStart;
    const text = textarea.value;
    let best: OcrLine | null = null;
    for (const line of record.ocrLines) {
      if (!line.text) continue;
      let index = text.indexOf(line.text);
      while (index !== -1) {
        if (caret >= index && caret <= index + line.text.length) {
          best = line;
          break;
        }
        index = text.indexOf(line.text, index + Math.max(1, line.text.length));
      }
      if (best) break;
    }
    setActiveLineIds(best ? [best.id] : []);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(editedText);
      setCopied('text');
      setTimeout(() => setCopied(null), 1500);
      toast.push('Text in die Zwischenablage kopiert.', 'success');
    } catch (copyError) {
      toast.push(`Kopieren fehlgeschlagen: ${errorMessage(copyError)}`, 'error');
    }
  };

  const copyImage = async () => {
    if (!record) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': record.image })]);
      setCopied('image');
      setTimeout(() => setCopied(null), 1500);
      toast.push('Screenshot in die Zwischenablage kopiert.', 'success');
    } catch (copyError) {
      toast.push(`Bild konnte nicht kopiert werden: ${errorMessage(copyError)}`, 'error');
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!record) return;
    setExporting(format);
    try {
      const result = await buildExport(format, {
        image: record.image,
        text: editedText,
        layout: record.smartLayout,
        title: record.title,
        createdAt: record.createdAt,
        settings: settingsRef.current,
      });
      downloadBlob(result.blob, result.filename);
      toast.push(`${format === 'markdown' ? 'Markdown' : format.toUpperCase()} wurde exportiert.`, 'success');
    } catch (exportError) {
      toast.push(`Export fehlgeschlagen: ${errorMessage(exportError)}`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const restoreOriginal = () => {
    if (!record?.ocrText) return;
    handleEdit(record.ocrText);
    setActiveLineIds([]);
  };

  const retry = () => {
    if (!record) {
      window.location.reload();
      return;
    }
    void runOcr(record);
  };

  if (phase === 'loading' || phase === 'processing') {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--bg)]">
        <Header record={record} />
        <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col items-center justify-center px-5 pb-20">
          <div className="card w-full p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <span className="spinner" />
              </span>
              <div>
                <h1 className="text-[14px] font-semibold text-[var(--text)]">
                  {phase === 'processing' ? 'Aufnahme wird verarbeitet' : 'Ergebnis wird geladen'}
                </h1>
                <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">{progress.label} …</p>
              </div>
            </div>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                style={{ width: `${Math.max(4, progress.value * 100)}%` }}
              />
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-[var(--text-faint)]">
              Bei langen Seiten kann das Zusammensetzen und die Texterkennung einige Sekunden dauern.
              Alles läuft lokal auf diesem Gerät.
            </p>
          </div>
        </div>
        {toast.element}
      </div>
    );
  }

  if (!record) {
    return (
      <div className="flex min-h-screen flex-col bg-[var(--bg)]">
        <Header record={null} />
        <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center px-5 pb-20 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--danger-soft)] text-[var(--danger)]">
            <Icon name={expired ? 'clock' : 'alert'} size={26} />
          </span>
          <h1 className="mt-4 text-[18px] font-semibold text-[var(--text)]">
            {expired ? 'Aufnahme abgelaufen' : 'Ergebnis nicht verfügbar'}
          </h1>
          <p className="mt-1.5 max-w-[360px] text-[12px] leading-relaxed text-[var(--text-muted)]">
            {error ?? 'Unbekannter Fehler'}
          </p>
          <div className="mt-5 flex gap-2">
            <a href="library.html" className="btn btn-primary btn-sm">
              <Icon name="library" size={14} /> Zur Bibliothek
            </a>
            {!expired && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
                <Icon name="refresh" size={14} /> Erneut versuchen
              </button>
            )}
          </div>
        </div>
        {toast.element}
      </div>
    );
  }

  const isOcrRunning = phase === 'ocr';
  const ocrFailed = phase === 'error';

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Header record={record} />

      <main className="mx-auto w-full max-w-[1500px] px-4 pb-14 pt-4 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="chip chip-accent">
            <Icon name={record.mode === 'fullpage' ? 'fullpage' : record.mode === 'freehand' ? 'freehand' : 'rectangle'} size={11} />
            {MODE_LABEL[record.mode].label}
          </span>
          <span className="chip">{record.metadata.domain}</span>
          <span className="chip">
            <Icon name="clock" size={11} /> {formatDate(record.createdAt)}
          </span>
          <span className="chip">noch {daysLeft(record.expiresAt)} Tage</span>
          <span className="chip">{formatBytes(record.image.size)}</span>
          {record.ocrLanguage && <span className="chip chip-accent">OCR {record.ocrLanguage.replace('+', ' + ')}</span>}
          {record.metadata.warnings?.map((warning) => (
            <span key={warning} className="chip chip-danger" title={warning}>
              <Icon name="alert" size={11} /> {warning}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <div className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-[84px] xl:self-start">
            {imageUrl ? (
              <ScreenshotViewer
                imageUrl={imageUrl}
                width={record.width}
                height={record.height}
                lines={record.ocrLines}
                activeLineIds={activeLineIds}
                onLineClick={handleLineClick}
              />
            ) : (
              <div className="card aspect-[4/3] animate-pulse bg-[var(--surface-2)]" />
            )}

            <details className="card group px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between text-[11.5px] font-semibold text-[var(--text)]">
                <span className="flex items-center gap-2">
                  <Icon name="database" size={14} className="text-[var(--text-muted)]" />
                  Aufnahmeinformationen
                </span>
                <Icon
                  name="chevron-down"
                  size={14}
                  className="text-[var(--text-faint)] transition-transform group-open:rotate-180"
                />
              </summary>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[10.5px]">
                <div>
                  <dt className="text-[var(--text-faint)]">Modus</dt>
                  <dd className="text-[var(--text-muted)]">{MODE_LABEL[record.mode].label}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-faint)]">Auflösung</dt>
                  <dd className="text-[var(--text-muted)]">
                    {record.width} × {record.height} px
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-faint)]">Erstellt</dt>
                  <dd className="text-[var(--text-muted)]">{formatDate(record.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-faint)]">Löschung</dt>
                  <dd className="text-[var(--text-muted)]">{formatDate(record.expiresAt)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-faint)]">OCR-Sprache</dt>
                  <dd className="text-[var(--text-muted)]">{record.ocrLanguage || '–'}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-faint)]">Zeilen</dt>
                  <dd className="text-[var(--text-muted)]">{record.ocrLines.length}</dd>
                </div>
                {record.url && (
                  <div className="col-span-2 min-w-0">
                    <dt className="text-[var(--text-faint)]">Quelle</dt>
                    <dd className="truncate">
                      <a
                        href={record.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent-strong)] hover:underline"
                        title={record.url}
                      >
                        {record.url}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </details>
          </div>

          <div className="card flex min-w-0 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2.5">
              <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] p-1">
                <button
                  type="button"
                  onClick={() => setView('text')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    view === 'text'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon name="text" size={13} /> Text
                </button>
                <button
                  type="button"
                  onClick={() => setView('layout')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    view === 'layout'
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon name="layout" size={13} /> Smart Layout
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span
                  className={`mr-1 flex items-center gap-1 text-[10px] transition-opacity ${
                    saveState === 'idle' ? 'opacity-0' : 'opacity-100'
                  } ${saveState === 'saved' ? 'text-[var(--accent)]' : 'text-[var(--text-faint)]'}`}
                >
                  {saveState === 'saving' ? <span className="spinner !h-3 !w-3" /> : <Icon name="check" size={11} />}
                  {saveState === 'saving' ? 'Speichert …' : 'Gespeichert'}
                </span>
                <button type="button" className="icon-btn" onClick={() => void copyText()} title="Text kopieren">
                  <Icon name={copied === 'text' ? 'check' : 'copy'} size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => void copyImage()} title="Bild kopieren">
                  <Icon name={copied === 'image' ? 'check' : 'image'} size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={retry}
                  disabled={isOcrRunning}
                  title="OCR erneut ausführen"
                >
                  <Icon name="refresh" size={15} />
                </button>
                <ExportMenu onExport={(format) => void handleExport(format)} busy={exporting} />
              </div>
            </div>

            {(isOcrRunning || ocrFailed) && (
              <div className="border-b border-[var(--border)] px-3 py-2.5">
                {isOcrRunning ? (
                  <div>
                    <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                      <span className="flex items-center gap-1.5">
                        <span className="spinner !h-3 !w-3" />
                        {ocrProgress?.status ?? 'Texterkennung läuft'} · lokal mit Tesseract
                      </span>
                      <span>{Math.round((ocrProgress?.progress ?? 0) * 100)}%</span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
                        style={{ width: `${Math.max(3, (ocrProgress?.progress ?? 0) * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 text-[11px] text-[var(--text-muted)]">
                    <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-[var(--danger)]" />
                    <span className="flex-1">{error ?? 'Die Texterkennung ist fehlgeschlagen.'}</span>
                    <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={retry}>
                      <Icon name="refresh" size={12} /> Erneut
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="min-h-[420px] flex-1 p-3">
              <textarea
                ref={textareaRef}
                value={editedText}
                onChange={(event) => handleEdit(event.target.value)}
                onSelect={syncActiveFromCaret}
                onClick={syncActiveFromCaret}
                onKeyUp={syncActiveFromCaret}
                spellCheck={false}
                placeholder={
                  isOcrRunning ? 'Text wird erkannt …' : 'Noch kein Text erkannt. Starte die OCR erneut.'
                }
                className={`textarea h-full min-h-[420px] resize-none border-0 bg-transparent px-1 font-normal leading-[1.7] focus:bg-transparent ${
                  view === 'text' ? '' : 'hidden'
                }`}
              />
              {view === 'layout' && (
                <div className="h-full overflow-auto">
                  {record.smartLayout ? (
                    <SmartLayout
                      layout={record.smartLayout}
                      activeLineIds={activeLineIds}
                      onActivate={handleBlockActivate}
                    />
                  ) : (
                    <div className="flex h-full min-h-[380px] flex-col items-center justify-center gap-2 text-center text-[11.5px] text-[var(--text-faint)]">
                      <Icon name="layout" size={22} />
                      Smart Layout erscheint nach der Texterkennung.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-3 py-2 text-[10px] text-[var(--text-faint)]">
              <span>
                {editedText.length} Zeichen · {editedText.split('\n').length} Zeilen
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
                  disabled={!record.ocrText || editedText === record.ocrText}
                  onClick={restoreOriginal}
                >
                  Original wiederherstellen
                </button>
                <a href="library.html" className="text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]">
                  Bibliothek
                </a>
              </div>
            </div>
          </div>
        </div>
      </main>
      {toast.element}
    </div>
  );
}

function Header({ record }: { record: CaptureRecord | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a href="library.html" className="flex shrink-0 items-center gap-2 no-underline">
            <Logo compact />
          </a>
          <span className="hidden h-5 w-px bg-[var(--border)] sm:block" />
          <span className="hidden truncate text-[11.5px] font-medium text-[var(--text-muted)] sm:block">
            Ergebnis{record ? ` · ${record.title}` : ''}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {record?.url && (
            <a
              href={record.url}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
              title="Original-Website öffnen"
            >
              <Icon name="external" size={14} />
              <span className="hidden sm:inline">Website</span>
            </a>
          )}
          <a href="library.html" className="icon-btn" title="Bibliothek">
            <Icon name="library" size={16} />
          </a>
          <a href="settings.html" className="icon-btn" title="Einstellungen">
            <Icon name="settings" size={16} />
          </a>
          <ThemeToggle compact />
        </div>
      </div>
    </header>
  );
}
