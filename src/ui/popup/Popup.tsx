import { useEffect, useState } from 'react';
import type { CaptureMode, CaptureSummary } from '@/shared/types';
import { CAPTURE_MODE_META, APP_VERSION } from '@/shared/constants';
import type { ExtMessage } from '@/shared/messages';
import { formatBytes, formatRelative } from '@/shared/utils';
import { listCaptureSummaries } from '@/storage/capture-repository';
import { Icon, type IconName } from '@/ui/shared/Icons';
import { Logo } from '@/ui/shared/Logo';
import { ThemeToggle } from '@/ui/shared/ThemeToggle';

const SHORTCUTS: Record<CaptureMode, string> = {
  rectangle: 'Alt+Shift+A',
  freehand: 'Alt+Shift+F',
  fullpage: 'Alt+Shift+P',
};

const ICONS: Record<CaptureMode, IconName> = {
  rectangle: 'rectangle',
  freehand: 'freehand',
  fullpage: 'fullpage',
};

async function send<T>(message: ExtMessage): Promise<T | undefined> {
  return (await chrome.runtime.sendMessage(message)) as T | undefined;
}

export function Popup() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<CaptureMode | null>(null);
  const [recent, setRecent] = useState<CaptureSummary[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const items = await listCaptureSummaries();
        if (!active) return;
        setRecent(items.slice(0, 3));
        setTotalBytes(items.reduce((sum, item) => sum + item.byteSize, 0));
      } catch (loadError) {
        console.warn('[SCOPE] Letzte Aufnahmen konnten nicht geladen werden', loadError);
      }
      try {
        const stored = await chrome.storage.session.get('scope:lastError');
        const lastError = stored?.['scope:lastError'] as { message?: string } | undefined;
        if (lastError?.message && active) {
          setError(lastError.message);
          await chrome.storage.session.remove('scope:lastError');
          await chrome.action.setBadgeText({ text: '' });
        }
      } catch {
        // session storage is optional
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const start = async (mode: CaptureMode) => {
    setBusy(mode);
    setError(null);
    try {
      const result = await send<{ ok: boolean; error?: string }>({
        type: 'scope:start-capture',
        mode,
      });
      if (result?.ok) {
        window.close();
        return;
      }
      setError(result?.error ?? 'Die Aufnahme konnte nicht gestartet werden.');
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Unbekannter Fehler');
    } finally {
      setBusy(null);
    }
  };

  const openPage = async (page: 'library' | 'settings' | 'results', captureId?: string) => {
    await send({ type: 'scope:open-page', page, captureId });
    window.close();
  };

  return (
    <div className="flex min-h-[480px] flex-col bg-[var(--bg)]">
      <header className="flex items-start justify-between px-5 pb-4 pt-5">
        <Logo />
        <ThemeToggle compact />
      </header>

      <main className="flex-1 px-5 pb-4">
        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--text)] animate-fade-in">
            <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {(Object.keys(CAPTURE_MODE_META) as CaptureMode[]).map((mode) => {
            const meta = CAPTURE_MODE_META[mode];
            return (
              <button
                key={mode}
                type="button"
                disabled={busy !== null}
                onClick={() => void start(mode)}
                className="group flex w-full items-center gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-left transition-all hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] hover:bg-[var(--surface-2)] disabled:cursor-wait disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] transition-transform group-hover:scale-[1.04]">
                  {busy === mode ? <span className="spinner" /> : <Icon name={ICONS[mode]} size={20} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold text-[var(--text)]">
                    {meta.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-[var(--text-muted)]">
                    {meta.description}
                  </span>
                </span>
                <span className="kbd shrink-0">{SHORTCUTS[mode]}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--text-faint)]">
            Zuletzt
          </span>
          <button
            type="button"
            className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
            onClick={() => void openPage('library')}
          >
            Alle anzeigen
          </button>
        </div>

        <div className="mt-2 flex flex-col gap-1.5">
          {recent.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] px-4 py-4 text-center text-[11.5px] text-[var(--text-faint)]">
              Noch keine Aufnahmen. Starte mit einer Erfassung.
            </div>
          ) : (
            recent.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void openPage('results', item.id)}
                className="flex items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-colors hover:border-[var(--border)] hover:bg-[var(--surface)]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)]">
                  <Icon name={ICONS[item.mode]} size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-[var(--text)]">
                    {item.title || item.url}
                  </span>
                  <span className="block truncate text-[10.5px] text-[var(--text-faint)]">
                    {item.domain} · {formatRelative(item.createdAt)}
                  </span>
                </span>
                <Icon name="chevron-down" size={13} className="shrink-0 -rotate-90 text-[var(--text-faint)]" />
              </button>
            ))
          )}
        </div>
        {recent.length > 0 && (
          <p className="mt-2 px-1 text-[10px] text-[var(--text-faint)]">
            {formatBytes(totalBytes)} lokal gespeichert · automatische Löschung nach 30 Tagen
          </p>
        )}
      </main>

      <footer className="flex items-center justify-between border-t border-[var(--border)] px-4 py-2.5">
        <div className="flex items-center gap-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openPage('library')}>
            <Icon name="library" size={15} /> Bibliothek
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openPage('settings')}>
            <Icon name="settings" size={15} /> Einstellungen
          </button>
        </div>
        <span className="pr-1 text-[10px] font-medium text-[var(--text-faint)]">v{APP_VERSION}</span>
      </footer>
    </div>
  );
}
