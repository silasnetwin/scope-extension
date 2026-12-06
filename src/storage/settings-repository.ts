import { DEFAULT_SETTINGS } from '@/shared/constants';
import type { OcrLanguage, Settings, ThemeSetting } from '@/shared/types';

const STORAGE_KEY = 'scope:settings';
const FALLBACK_KEY = 'scope.settings';

type Listener = (settings: Settings) => void;

function hasChromeStorage(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage?.local)
  );
}

function sanitize(raw: unknown): Settings {
  const value = (raw ?? {}) as Partial<Settings>;
  const languages = Array.isArray(value.ocrLanguages)
    ? value.ocrLanguages.filter((lang): lang is OcrLanguage => lang === 'deu' || lang === 'eng')
    : DEFAULT_SETTINGS.ocrLanguages;
  return {
    theme:
      value.theme === 'light' || value.theme === 'dark' || value.theme === 'system'
        ? (value.theme as ThemeSetting)
        : DEFAULT_SETTINGS.theme,
    jpgQuality:
      typeof value.jpgQuality === 'number' && value.jpgQuality > 0 && value.jpgQuality <= 1
        ? value.jpgQuality
        : DEFAULT_SETTINGS.jpgQuality,
    jpegBackground:
      typeof value.jpegBackground === 'string' && /^#[0-9a-f]{6}$/i.test(value.jpegBackground)
        ? value.jpegBackground
        : DEFAULT_SETTINGS.jpegBackground,
    ocrLanguages: languages.length > 0 ? languages : DEFAULT_SETTINGS.ocrLanguages,
    imageQuality:
      value.imageQuality === 'original' ||
      value.imageQuality === 'balanced' ||
      value.imageQuality === 'compact'
        ? value.imageQuality
        : DEFAULT_SETTINGS.imageQuality,
  };
}

export async function getSettings(): Promise<Settings> {
  try {
    if (hasChromeStorage()) {
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      return sanitize(stored?.[STORAGE_KEY]);
    }
    if (typeof localStorage !== 'undefined') {
      return sanitize(JSON.parse(localStorage.getItem(FALLBACK_KEY) ?? 'null'));
    }
  } catch (error) {
    console.warn('[SCOPE] Einstellungen konnten nicht gelesen werden', error);
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings();
  const next = sanitize({ ...current, ...patch });
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  } else if (typeof localStorage !== 'undefined') {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
  }
  return next;
}

export async function resetSettings(): Promise<Settings> {
  return saveSettings(DEFAULT_SETTINGS);
}

export function onSettingsChanged(listener: Listener): () => void {
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    const handler = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === 'local' && changes[STORAGE_KEY]) {
        listener(sanitize(changes[STORAGE_KEY].newValue));
      }
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }
  return () => {};
}
