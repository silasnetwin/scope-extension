import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ResolvedTheme, ThemeSetting } from '@/shared/types';
import { applyTheme, resolveTheme, systemTheme, watchSystemTheme } from '@/shared/theme';
import { getSettings, saveSettings } from '@/storage/settings-repository';

interface ThemeContextValue {
  theme: ResolvedTheme;
  setting: ThemeSetting;
  setSetting: (setting: ThemeSetting) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [setting, setSettingState] = useState<ThemeSetting>('system');
  const [theme, setTheme] = useState<ResolvedTheme>(() => systemTheme());

  useEffect(() => {
    let active = true;
    void getSettings().then((settings) => {
      if (active) setSettingState(settings.theme);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const resolved = resolveTheme(setting);
    setTheme(resolved);
    applyTheme(resolved);
    if (setting !== 'system') return;
    return watchSystemTheme((next) => {
      setTheme(next);
      applyTheme(next);
    });
  }, [setting]);

  const setSetting = useCallback(async (next: ThemeSetting) => {
    setSettingState(next);
    await saveSettings({ theme: next });
  }, []);

  const value = useMemo(() => ({ theme, setting, setSetting }), [theme, setting, setSetting]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
