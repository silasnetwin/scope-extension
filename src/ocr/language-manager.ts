import type { OcrLanguage } from '@/shared/types';
import { OCR_LANGUAGE_LABELS } from '@/shared/constants';

export const BUNDLED_LANGUAGES: OcrLanguage[] = ['deu', 'eng'];

export function normalizeLanguages(languages: OcrLanguage[]): OcrLanguage[] {
  const filtered = BUNDLED_LANGUAGES.filter((lang) => languages.includes(lang));
  return filtered.length > 0 ? filtered : ['eng'];
}

/** Tesseract language string, e.g. "deu+eng". */
export function languageString(languages: OcrLanguage[]): string {
  return normalizeLanguages(languages).join('+');
}

export function languageLabel(languages: OcrLanguage[]): string {
  return normalizeLanguages(languages)
    .map((lang) => OCR_LANGUAGE_LABELS[lang])
    .join(' + ');
}

export function languageAssetPath(lang: OcrLanguage): string {
  return `tessdata/${lang}.traineddata.gz`;
}

export interface LanguageCheck {
  ok: boolean;
  missing: OcrLanguage[];
}

/** Verifies that the bundled language files exist before starting OCR. */
export async function verifyLanguageAssets(languages: OcrLanguage[]): Promise<LanguageCheck> {
  const missing: OcrLanguage[] = [];
  for (const lang of normalizeLanguages(languages)) {
    try {
      const url = chrome.runtime.getURL(languageAssetPath(lang));
      const response = await fetch(url, { method: 'HEAD' });
      if (!response.ok) missing.push(lang);
    } catch {
      missing.push(lang);
    }
  }
  return { ok: missing.length === 0, missing };
}
