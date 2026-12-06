import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import type { Settings } from '@/shared/types';
import { getSettings, saveSettings } from '@/storage/settings-repository';

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void getSettings().then((value) => {
      if (active) {
        setSettings(value);
        setReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const update = async (patch: Partial<Settings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
    return next;
  };

  return { settings, ready, update };
}
