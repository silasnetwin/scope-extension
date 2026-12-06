import { useEffect, useMemo, useRef, useState } from 'react';
import type { CaptureMode, CaptureSummary, StorageInfo } from '@/shared/types';
import { CAPTURE_MODE_META, RETENTION_DAYS } from '@/shared/constants';
import {
  daysLeft,
  errorMessage,
  formatBytes,
  formatRelative,
} from '@/shared/utils';
import { deleteCapture, getCapture, listCaptureSummaries } from '@/storage/capture-repository';
import { getStorageInfo, runRetentionCleanup } from '@/storage/retention-manager';
import { ConfirmDialog } from '@/ui/shared/ConfirmDialog';
import { Icon, type IconName } from '@/ui/shared/Icons';
import {
  EmptyState,
  PageContainer,
  SectionTitle,
  TopNav,
} from '@/ui/shared/PageChrome';
import { useToast } from '@/ui/shared/Toast';

const MODE_ICONS: Record<CaptureMode, IconName> = {
  rectangle: 'rectangle',
  freehand: 'freehand',
  fullpage: 'fullpage',
};

type SortKey = 'newest' | 'oldest' | 'largest' | 'title';

function openCapture(id: string) {
  window.open(chrome.runtime.getURL(`results.html?captureId=${encodeURIComponent(id)}`), '_blank');
}

function CaptureThumb({ id, alt }: { id: string; alt: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void getCapture(id)
          .then((record) => {
            if (cancelled || !record) return;
            objectUrl = URL.createObjectURL(record.image);
            setUrl(objectUrl);
          })
          .catch(() => setFailed(true));
      },
      { rootMargin: '240px' },
    );
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  return (
    <div ref={ref} className="absolute inset-0 flex items-center justify-center">
      {url ? (
        <img src={url} alt={alt} className="h-full w-full object-cover object-top" loading="lazy" />
      ) : failed ? (
        <Icon name="image" size={26} className="text-[var(--text-faint)]" />
      ) : (
        <div className="skeleton absolute inset-0 rounded-none" />
      )}
    </div>
  );
}

export function LibraryPage() {
  const [items, setItems] = useState<CaptureSummary[] | null>(null);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'all' | CaptureMode>('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [visible, setVisible] = useState(24);
  const [deleteTarget, setDeleteTarget] = useState<CaptureSummary | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const toast = useToast();

  const refresh = async () => {
    try {
      setError(null);
      const [list, info] = await Promise.all([listCaptureSummaries(), getStorageInfo()]);
      setItems(list);
      setStorage(info);
    } catch (loadError) {
      setError(errorMessage(loadError));
      setItems([]);
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await runRetentionCleanup();
      } catch (cleanupError) {
        console.warn('[SCOPE] Bereinigung fehlgeschlagen', cleanupError);
      }
      if (active) await refresh();
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (!items) return [];
    const needle = query.trim().toLowerCase();
    const result = items.filter((item) => {
      if (mode !== 'all' && item.mode !== mode) return false;
      if (!needle) return true;
      return `${item.title} ${item.url} ${item.domain}`.toLowerCase().includes(needle);
    });
    switch (sort) {
      case 'oldest':
        return result.sort((a, b) => a.createdAt - b.createdAt);
      case 'largest':
        return result.sort((a, b) => b.byteSize - a.byteSize);
      case 'title':
        return result.sort((a, b) => (a.title || a.url).localeCompare(b.title || b.url, 'de'));
      default:
        return result.sort((a, b) => b.createdAt - a.createdAt);
    }
  }, [items, query, mode, sort]);

  useEffect(() => {
    setVisible(24);
  }, [query, mode, sort]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteCapture(target.id);
      setItems((current) => current?.filter((item) => item.id !== target.id) ?? null);
      setStorage(await getStorageInfo());
      toast.push('Aufnahme wurde gelöscht.', 'success');
    } catch (deleteError) {
      toast.push(`Löschen fehlgeschlagen: ${errorMessage(deleteError)}`, 'error');
    }
  };

  const cleanupNow = async () => {
    setCleaning(true);
    try {
      const report = await runRetentionCleanup();
      await refresh();
      toast.push(
        report.capturesDeleted > 0
          ? `${report.capturesDeleted} abgelaufene Aufnahme(n) wurden gelöscht.`
          : 'Keine abgelaufenen Aufnahmen gefunden.',
        report.failed > 0 ? 'error' : 'success',
      );
    } catch (cleanupError) {
      toast.push(`Bereinigung fehlgeschlagen: ${errorMessage(cleanupError)}`, 'error');
    } finally {
      setCleaning(false);
    }
  };

  const counts = useMemo(() => {
    const base: Record<string, number> = { all: items?.length ?? 0 };
    for (const item of items ?? []) base[item.mode] = (base[item.mode] ?? 0) + 1;
    return base;
  }, [items]);

  const usage = storage?.usageBytes ?? storage?.captureBytes ?? 0;
  const quota = storage?.quotaBytes ?? 0;
  const usagePercent = quota > 0 ? Math.min(100, (usage / quota) * 100) : 0;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <TopNav active="library" />
      <PageContainer>
        <div className="mb-6 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              Lokal &amp; privat
            </p>
            <h1 className="mt-1.5 text-[28px] font-semibold tracking-[-0.03em] text-[var(--text)]">
              Bibliothek
            </h1>
            <p className="mt-1 max-w-[440px] text-[12.5px] leading-relaxed text-[var(--text-muted)]">
              Alle Aufnahmen bleiben auf diesem Gerät. Nach {RETENTION_DAYS} Tagen werden sie
              automatisch gelöscht.
            </p>
          </div>

          <div className="card w-full max-w-[330px] p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                <Icon name="database" size={13} /> Lokaler Speicher
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={cleaning}
                onClick={() => void cleanupNow()}
              >
                {cleaning ? <span className="spinner" /> : <Icon name="refresh" size={13} />}
                Bereinigen
              </button>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[21px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                {formatBytes(storage?.captureBytes ?? 0)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                · {storage?.captureCount ?? 0} Aufnahme(n)
              </span>
            </div>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500"
                style={{ width: `${quota > 0 ? Math.max(2, usagePercent) : Math.min(100, (storage?.captureBytes ?? 0) / 1_000_000)}%` }}
              />
            </div>
            <p className="mt-1.5 text-[10px] text-[var(--text-faint)]">
              {quota > 0
                ? `${formatBytes(usage)} von ${formatBytes(quota)} belegt`
                : `${formatBytes(storage?.pendingBytes ?? 0)} ausstehend`}
            </p>
          </div>
        </div>

        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full max-w-[360px]">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]"
            />
            <input
              className="input pl-9"
              placeholder="Titel, Domain oder URL suchen …"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
              {(['all', 'rectangle', 'freehand', 'fullpage'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    mode === value
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {value === 'all' ? 'Alle' : CAPTURE_MODE_META[value].short}
                  <span className="ml-1 opacity-60">{counts[value] ?? 0}</span>
                </button>
              ))}
            </div>
            <select
              className="select w-[150px]"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              aria-label="Sortierung"
            >
              <option value="newest">Neueste zuerst</option>
              <option value="oldest">Älteste zuerst</option>
              <option value="largest">Größte zuerst</option>
              <option value="title">Titel A–Z</option>
            </select>
          </div>
        </div>

        {items === null ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                <div className="skeleton aspect-[16/10] rounded-none" />
                <div className="space-y-2 p-3.5">
                  <div className="skeleton h-3 w-3/4" />
                  <div className="skeleton h-2.5 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon="alert"
            title="Bibliothek nicht verfügbar"
            description={error}
            action={
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refresh()}>
                Erneut versuchen
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon="library"
            title="Noch keine Aufnahmen"
            description="Erfasse eine Website über das SCOPE-Symbol in der Symbolleiste. Aufnahmen erscheinen hier und werden nach 30 Tagen automatisch gelöscht."
            action={
              <a href="settings.html" className="btn btn-secondary btn-sm">
                Einstellungen prüfen
              </a>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="search"
            title="Keine Treffer"
            description="Für diese Suche oder diesen Filter gibt es keine Aufnahmen. Passe Suche oder Filter an."
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setQuery('');
                  setMode('all');
                }}
              >
                Filter zurücksetzen
              </button>
            }
          />
        ) : (
          <>
            <SectionTitle
              title={`${filtered.length} Aufnahme(n)`}
              subtitle="Klick auf eine Karte öffnet das Ergebnis-Workspace."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.slice(0, visible).map((item) => (
                <article
                  key={item.id}
                  className="group overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition-all hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-soft)]"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-[var(--surface-2)]">
                    <button
                      type="button"
                      className="absolute inset-0 z-10"
                      onClick={() => openCapture(item.id)}
                      aria-label={`${item.title} öffnen`}
                    />
                    <CaptureThumb id={item.id} alt={item.title} />
                    <div className="pointer-events-none absolute left-2 top-2 z-20 flex gap-1">
                      <span className="chip bg-[rgba(23,27,26,0.72)] text-white backdrop-blur-sm">
                        <Icon name={MODE_ICONS[item.mode]} size={11} />
                        {CAPTURE_MODE_META[item.mode].short}
                      </span>
                      {item.ocrStatus === 'done' && item.hasOcrText && (
                        <span className="chip chip-accent bg-[rgba(66,184,137,0.18)] backdrop-blur-sm">
                          OCR
                        </span>
                      )}
                    </div>
                    <div className="absolute bottom-2 right-2 z-20 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          title="Original-Website öffnen"
                          className="icon-btn bg-[rgba(23,27,26,0.72)] text-white backdrop-blur-sm hover:bg-[rgba(23,27,26,0.9)]"
                        >
                          <Icon name="external" size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        title="Aufnahme löschen"
                        className="icon-btn bg-[rgba(23,27,26,0.72)] text-white backdrop-blur-sm hover:bg-[var(--danger)]"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="block w-full px-3.5 py-3 text-left"
                    onClick={() => openCapture(item.id)}
                  >
                    <h3 className="truncate text-[12.5px] font-semibold text-[var(--text)]">
                      {item.title || item.url}
                    </h3>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)]">
                      <span className="truncate">{item.domain}</span>
                      <span className="shrink-0">{formatBytes(item.byteSize)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-[var(--text-faint)]">
                      <span>{formatRelative(item.createdAt)}</span>
                      <span>noch {daysLeft(item.expiresAt)} Tage</span>
                    </div>
                  </button>
                </article>
              ))}
            </div>
            {visible < filtered.length && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setVisible((value) => value + 24)}
                >
                  Mehr laden ({filtered.length - visible})
                </button>
              </div>
            )}
          </>
        )}
      </PageContainer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Aufnahme löschen?"
        description={
          deleteTarget
            ? `„${deleteTarget.title || deleteTarget.url}“ wird dauerhaft von diesem Gerät entfernt. Exportierte Dateien außerhalb von SCOPE bleiben erhalten.`
            : ''
        }
        confirmLabel="Löschen"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
      {toast.element}
    </div>
  );
}
