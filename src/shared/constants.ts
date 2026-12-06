import type { CaptureMode, ImageQuality, OcrLanguage, Settings } from './types';

export const APP_NAME = 'SCOPE';
export const APP_VERSION = '1.0.0';
export const APP_TAGLINE = 'Capture. Read. Keep.';

export const DB_NAME = 'scope-db';
export const DB_VERSION = 1;
export const STORE_CAPTURES = 'captures';
export const STORE_CAPTURE_META = 'capture-meta';
export const STORE_PENDING = 'pending';
export const STORE_PENDING_FRAMES = 'pending-frames';

export const RETENTION_DAYS = 30;
export const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const RETENTION_ALARM = 'scope-retention-cleanup';
export const RETENTION_ALARM_PERIOD_MINUTES = 60;

/** Canvas limits: stay below the hard Chrome limits with headroom. */
export const MAX_CANVAS_DIMENSION = 32767;
export const MAX_CANVAS_AREA = 180_000_000;
export const MIN_STITCH_SCALE = 0.15;

export const MIN_SELECTION_SIZE = 6;
export const CAPTURE_SETTLE_MS = 160;
export const SCROLL_SETTLE_MS = 140;
export const LAZY_LOAD_STEP_MS = 110;
export const LAZY_LOAD_SETTLE_MS = 320;
export const CAPTURE_FRAME_DELAY_MS = 520;
export const FULLPAGE_OVERLAP = 24;
export const MAX_FULLPAGE_FRAMES = 120;

export const IMAGE_QUALITY_MAX_AREA: Record<ImageQuality, number> = {
  original: MAX_CANVAS_AREA,
  balanced: 64_000_000,
  compact: 24_000_000,
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  jpgQuality: 0.9,
  jpegBackground: '#ffffff',
  ocrLanguages: ['deu', 'eng'],
  imageQuality: 'balanced',
};

export const OCR_LANGUAGE_LABELS: Record<OcrLanguage, string> = {
  deu: 'Deutsch',
  eng: 'Englisch',
};

export const CAPTURE_MODE_META: Record<
  CaptureMode,
  { label: string; short: string; description: string }
> = {
  rectangle: {
    label: 'Rechteck',
    short: 'Rechteck',
    description: 'Bereich mit einem Rahmen auswählen',
  },
  freehand: {
    label: 'Freihand',
    short: 'Freihand',
    description: 'Beliebige Form frei zeichnen',
  },
  fullpage: {
    label: 'Ganze Seite',
    short: 'Full Page',
    description: 'Komplette Website erfassen und zusammensetzen',
  },
};

export const JPEG_BACKGROUND_PRESETS = ['#ffffff', '#171b1a', '#42b889', '#f6f3ec'];

export const COMMAND_LABELS: Record<string, string> = {
  'open-scope': 'SCOPE öffnen',
  'capture-rectangle': 'Rechteck-Auswahl',
  'capture-freehand': 'Freihand-Auswahl',
  'capture-fullpage': 'Ganze Seite erfassen',
};
