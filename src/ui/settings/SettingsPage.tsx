import { useEffect, useRef, useState } from 'react';
import type { OcrLanguage, StorageInfo, ThemeSetting } from '@/shared/types';
import {
  APP_VERSION,
  JPEG_BACKGROUND_PRESETS,
  OCR_LANGUAGE_LABELS,
  RETENTION_DAYS,
} from '@/shared/constants';
import { errorMessage, formatBytes } from '@/shared/utils';
import { clearCaptures } from '@/storage/capture-repository';
import { getStorageInfo, runRetentionCleanup } from '@/storage/retention-manager';
import { ConfirmDialog } from '@/ui/shared/ConfirmDialog';
import { Icon } from '@/ui/shared/Icons';
import { PageContainer, TopNav } from '@/ui/shared/PageChrome';
import { useTheme } from '@/ui/shared/ThemeProvider';
import { useToast } from '@/ui/shared/Toast';
import { useSettings } from '@/ui/shared/useSettings';

const THEME_OPTIONS: Array<{ value: ThemeSetting; label: string; icon: 'monitor' | 'sun' | 'moon' }> = [
  { value: 'system', label: 'System', icon: 'monitor' },
  { value: 'light', label: 'Hell', icon: 'sun' },
  { value: 'dark', label: 'Dunkel', icon: 'moon' },
];

const QUALITY_OPTIONS = [
  { value: 'original', label: 'Original', description: 'Maximale Auflösung, größerer Speicherbedarf' },
  { value: 'balanced', label: 'Ausgewogen', description: 'Empfohlen für die meisten Seiten' },
  { value: 'compact', label: 'Kompakt', description: 'Kleinere Dateien für sehr lange Seiten' },
] as const;

export function SettingsPage() {
  const { settings, ready, update } = useSettings();
  const { setting: themeSetting, setSetting: setThemeSetting } = useTheme();
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [commands, setCommands] = useState<Array<{ name: string; description: string; shortcut: string }>>([]);
  const [quality, setQuality] = useState(90);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saved, setSaved] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const qualityTimer = useRef<number | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (ready) setQuality(Math.round(settings.jpgQuality * 100));
  }, [ready, settings.jpgQuality]);

  const refreshStorage = async () => {
    try {
      setStorage(await getStorageInfo());
    } catch (error) {
      toast.push(`Speicherinformationen nicht verfügbar: ${errorMessage(error)}`, 'error');
    }
  };

  useEffect(() => {
    void refreshStorage();
    if (chrome.commands?.getAll) {
      void chrome.commands.getAll().then((items) => {
        setCommands(
          items.map((item) => ({
            name: item.name ?? '',
            description: item.description ?? '',
            shortcut: item.shortcut ?? '',
          })),
        );
      });
    }
  }, []);

  useEffect(
    () => () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      if (qualityTimer.current) window.clearTimeout(qualityTimer.current);
    },
    [],
  );

  const flashSaved = () => {
    setSaved(true);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setSaved(false), 1600);
  };

  const updateSetting = async (patch: Parameters<typeof update>[0]) => {
    try {
      await update(patch);
      flashSaved();
    } catch (error) {
      toast.push(`Einstellung konnte nicht gespeichert werden: ${errorMessage(error)}`, 'error');
    }
  };

  const changeQuality = (value: number) => {
    setQuality(value);
    if (qualityTimer.current) window.clearTimeout(qualityTimer.current);
    qualityTimer.current = window.setTimeout(() => {
      void updateSetting({ jpgQuality: value / 100 });
    }, 320);
  };

  const toggleLanguage = (lang: OcrLanguage) => {
    const current = settings.ocrLanguages;
    const next = current.includes(lang) ? current.filter((item) => item !== lang) : [...current, lang];
    if (next.length === 0) {
      toast.push('Mindestens eine OCR-Sprache muss aktiv bleiben.', 'error');
      return;
    }
    void updateSetting({ ocrLanguages: next });
  };

  const cleanup = async () => {
    try {
      const report = await runRetentionCleanup();
      await refreshStorage();
      toast.push(
        report.capturesDeleted > 0
          ? `${report.capturesDeleted} abgelaufene Aufnahme(n) gelöscht.`
          : 'Keine abgelaufenen Aufnahmen gefunden.',
        report.failed > 0 ? 'error' : 'success',
      );
    } catch (error) {
      toast.push(`Bereinigung fehlgeschlagen: ${errorMessage(error)}`, 'error');
    }
  };

  const clearAll = async () => {
    setConfirmClear(false);
    try {
      const count = await clearCaptures();
      await refreshStorage();
      toast.push(`${count} Aufnahme(n) wurden gelöscht.`, 'success');
    } catch (error) {
      toast.push(`Löschen fehlgeschlagen: ${errorMessage(error)}`, 'error');
    }
  };

  const copyShortcutsUrl = async () => {
    try {
      await navigator.clipboard.writeText('chrome://extensions/shortcuts');
      toast.push('Link kopiert. In die Adresszeile von Chrome einfügen.', 'success');
    } catch {
      toast.push('Konnte nicht kopiert werden. Öffne chrome://extensions/shortcuts manuell.', 'error');
    }
  };

  const usage = storage?.usageBytes ?? 0;
  const quota = storage?.quotaBytes ?? 0;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <TopNav active="settings" />
      <PageContainer className="max-w-[920px]">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              Konfiguration
            </p>
            <h1 className="mt-1.5 text-[28px] font-semibold tracking-[-0.03em] text-[var(--text)]">
              Einstellungen
            </h1>
            <p className="mt-1 text-[12.5px] text-[var(--text-muted)]">
              Alle Einstellungen werden lokal in diesem Browser gespeichert.
            </p>
          </div>
          <span
            className={`chip transition-opacity ${saved ? 'chip-accent opacity-100' : 'opacity-0'}`}
            aria-live="polite"
          >
            <Icon name="check" size={11} /> Gespeichert
          </span>
        </div>

        <div className="flex flex-col gap-4">
          <section className="card p-5">
            <div className="mb-4">
              <h2 className="text-[14px] font-semibold text-[var(--text)]">Darstellung</h2>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                Dunkles oder helles Theme – folgt standardmäßig dem System.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void setThemeSetting(option.value)}
                  className={`flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-[11.5px] font-semibold transition-all ${
                    themeSetting === option.value
                      ? 'border-[color-mix(in_srgb,var(--accent)_55%,var(--border))] bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                      : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon name={option.icon} size={19} />
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className="card p-5">
            <div className="mb-4">
              <h2 className="text-[14px] font-semibold text-[var(--text)]">Bild &amp; Export</h2>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                Diese Werte werden beim Export und beim Zusammensetzen langer Seiten tatsächlich angewendet.
              </p>
            </div>

            <div className="flex flex-col gap-5">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="jpg-quality" className="text-[12px] font-medium text-[var(--text)]">
                    JPG-Qualität
                  </label>
                  <span className="chip">{quality}%</span>
                </div>
                <input
                  id="jpg-quality"
                  type="range"
                  min={20}
                  max={100}
                  step={1}
                  value={quality}
                  onChange={(event) => changeQuality(Number(event.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--surface-2)] accent-[var(--accent)]"
                />
                <p className="mt-1.5 text-[10.5px] text-[var(--text-faint)]">
                  Höhere Qualität = größere Dateien. PNG-Exporte bleiben immer verlustfrei.
                </p>
              </div>

              <div>
                <span className="mb-2 block text-[12px] font-medium text-[var(--text)]">
                  Hintergrund für transparente Bereiche (JPG)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {JPEG_BACKGROUND_PRESETS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Hintergrund ${color}`}
                      onClick={() => void updateSetting({ jpegBackground: color })}
                      className={`h-8 w-8 rounded-lg border-2 transition-transform hover:scale-105 ${
                        settings.jpegBackground.toLowerCase() === color
                          ? 'border-[var(--accent)]'
                          : 'border-[var(--border)]'
                      }`}
                      style={{ background: color }}
                    />
                  ))}
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
                    <input
                      type="color"
                      value={settings.jpegBackground}
                      onChange={(event) => void updateSetting({ jpegBackground: event.target.value })}
                      className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    Eigene Farbe
                  </label>
                  <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                    {settings.jpegBackground}
                  </span>
                </div>
              </div>

              <div>
                <span className="mb-2 block text-[12px] font-medium text-[var(--text)]">
                  Bildqualität für Full-Page-Aufnahmen
                </span>
                <div className="grid gap-2 sm:grid-cols-3">
                  {QUALITY_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => void updateSetting({ imageQuality: option.value })}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        settings.imageQuality === option.value
                          ? 'border-[color-mix(in_srgb,var(--accent)_55%,var(--border))] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="block text-[12px] font-semibold text-[var(--text)]">
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                        {option.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <div className="mb-4">
              <h2 className="text-[14px] font-semibold text-[var(--text)]">OCR</h2>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                Tesseract läuft vollständig lokal. Es werden keine Texte oder Bilder an Server gesendet.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {(Object.keys(OCR_LANGUAGE_LABELS) as OcrLanguage[]).map((lang) => {
                const active = settings.ocrLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                      active
                        ? 'border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[var(--accent-soft)]'
                        : 'border-[var(--border)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-strong)] text-transparent'
                        }`}
                      >
                        <Icon name="check" size={12} />
                      </span>
                      <span className="text-[12px] font-medium text-[var(--text)]">
                        {OCR_LANGUAGE_LABELS[lang]}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[var(--text-faint)]">{lang}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-[var(--text-faint)]">
              Deutsch und Englisch sind als lokale Sprachdateien im Paket enthalten und funktionieren offline.
            </p>
          </section>

          <section className="card p-5">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text)]">Speicher &amp; Aufbewahrung</h2>
                <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                  Aufnahmen werden {RETENTION_DAYS} Tage aufbewahrt und danach automatisch gelöscht.
                </p>
              </div>
              <span className="chip chip-accent shrink-0">{RETENTION_DAYS} Tage</span>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-[var(--text-muted)]">Aufnahmen</span>
                <span className="font-medium text-[var(--text)]">
                  {storage?.captureCount ?? 0} · {formatBytes(storage?.captureBytes ?? 0)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{
                    width: quota > 0 ? `${Math.min(100, Math.max(2, (usage / quota) * 100))}%` : '2%',
                  }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] text-[var(--text-faint)]">
                <span>{quota > 0 ? `${formatBytes(usage)} belegt` : 'Browser-Speicher'}</span>
                <span>{quota > 0 ? `${formatBytes(quota)} verfügbar` : ''}</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void cleanup()}>
                <Icon name="refresh" size={14} /> Abgelaufene löschen
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmClear(true)}>
                <Icon name="trash" size={14} /> Alle Aufnahmen löschen
              </button>
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-[var(--text-faint)]">
              Bereits exportierte Dateien außerhalb der Extension werden nicht automatisch gelöscht.
            </p>
          </section>

          <section className="card p-5">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text)]">Tastenkürzel</h2>
                <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                  Kürzel lassen sich in Chrome jederzeit anpassen.
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={() => void copyShortcutsUrl()}>
                <Icon name="copy" size={13} /> Link kopieren
              </button>
            </div>
            <div className="flex flex-col divide-y divide-[var(--border)]">
              {(commands.length > 0
                ? commands
                : [
                    { name: 'open-scope', description: 'SCOPE öffnen', shortcut: 'Alt+Shift+S' },
                    { name: 'capture-rectangle', description: 'Rechteck-Auswahl', shortcut: 'Alt+Shift+A' },
                    { name: 'capture-freehand', description: 'Freihand-Auswahl', shortcut: 'Alt+Shift+F' },
                    { name: 'capture-fullpage', description: 'Ganze Seite erfassen', shortcut: 'Alt+Shift+P' },
                  ]
              ).map((command) => (
                <div key={command.name} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="text-[11.5px] text-[var(--text-muted)]">{command.description || command.name}</span>
                  <span className="kbd">{command.shortcut || 'Nicht belegt'}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-[var(--text-faint)]">
              Falls ein Kürzel bereits von einer anderen Erweiterung belegt ist, zeigt Chrome es als „nicht belegt“ an.
              Öffne <span className="font-mono">chrome://extensions/shortcuts</span> zum Ändern.
            </p>
          </section>

          <section className="card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text)]">Über SCOPE</h2>
                <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                  Version {APP_VERSION} · Manifest V3 · Tesseract OCR lokal
                </p>
                <ul className="mt-3 flex flex-col gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <li className="flex items-center gap-2">
                    <Icon name="check" size={13} className="text-[var(--accent)]" /> Keine Cloud, keine Analytics
                  </li>
                  <li className="flex items-center gap-2">
                    <Icon name="check" size={13} className="text-[var(--accent)]" /> Nur aktive Tab-Berechtigung
                  </li>
                  <li className="flex items-center gap-2">
                    <Icon name="check" size={13} className="text-[var(--accent)]" /> OCR funktioniert offline
                  </li>
                  <li className="flex items-center gap-2">
                    <Icon name="check" size={13} className="text-[var(--accent)]" /> Automatische Löschung nach {RETENTION_DAYS} Tagen
                  </li>
                </ul>
              </div>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Icon name="sparkle" size={22} />
              </span>
            </div>
          </section>
        </div>
      </PageContainer>

      <ConfirmDialog
        open={confirmClear}
        title="Alle Aufnahmen löschen?"
        description={`${storage?.captureCount ?? 0} Aufnahme(n) und alle zugehörigen OCR-Daten werden dauerhaft entfernt. Dies kann nicht rückgängig gemacht werden.`}
        confirmLabel="Alle löschen"
        danger
        onConfirm={() => void clearAll()}
        onCancel={() => setConfirmClear(false)}
      />
      {toast.element}
    </div>
  );
}
