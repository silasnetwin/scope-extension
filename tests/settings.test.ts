import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import { getSettings, onSettingsChanged, saveSettings } from '@/storage/settings-repository';

describe('settings persistence', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists the theme across reads', async () => {
    await saveSettings({ theme: 'light' });
    expect((await getSettings()).theme).toBe('light');
    await saveSettings({ theme: 'dark' });
    expect((await getSettings()).theme).toBe('dark');
  });

  it('sanitizes invalid values', async () => {
    await saveSettings({ jpgQuality: 4, jpegBackground: 'not-a-color', theme: 'neon' as never });
    const settings = await getSettings();
    expect(settings.jpgQuality).toBe(DEFAULT_SETTINGS.jpgQuality);
    expect(settings.jpegBackground).toBe(DEFAULT_SETTINGS.jpegBackground);
    expect(settings.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('only accepts bundled OCR languages', async () => {
    await saveSettings({ ocrLanguages: ['deu', 'fra', 'eng'] as never });
    expect((await getSettings()).ocrLanguages).toEqual(['deu', 'eng']);
  });

  it('notifies subscribers when settings change', async () => {
    let received: string | null = null;
    const unsubscribe = onSettingsChanged((settings) => {
      received = settings.theme;
    });
    await saveSettings({ theme: 'dark' });
    unsubscribe();
    expect(received).toBe('dark');
  });
});
