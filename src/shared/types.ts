/** Shared domain types for SCOPE. */

export type CaptureMode = 'rectangle' | 'freehand' | 'fullpage';

export type ThemeSetting = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type OcrLanguage = 'deu' | 'eng';
export type ImageQuality = 'original' | 'balanced' | 'compact';
export type OcrStatus = 'pending' | 'running' | 'done' | 'error';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  scrollX: number;
  scrollY: number;
}

/** Selection produced by the in-page overlay (CSS pixels, viewport relative). */
export interface SelectionPayload {
  mode: 'rectangle' | 'freehand';
  rect?: Rect;
  points?: Point[];
  viewport: ViewportMetrics;
}

export interface CaptureFrame {
  blob: Blob;
  /** Actual window.scrollY after the browser settled, CSS px. */
  scrollY: number;
  viewportHeight: number;
  dpr: number;
}

/** One viewport screenshot stored separately while a full page capture runs. */
export interface PendingFrame {
  key: string;
  pendingId: string;
  index: number;
  scrollY: number;
  viewportHeight: number;
  dpr: number;
  blob: Blob;
}

/** A capture that still needs cropping/stitching and OCR in the results tab. */
export interface PendingCapture {
  id: string;
  createdAt: number;
  mode: CaptureMode;
  url: string;
  title: string;
  /** Raw visible-tab screenshot for rectangle/freehand. */
  screenshot?: Blob;
  selection?: SelectionPayload;
  /** Viewport frames for full page captures, top to bottom. */
  frames?: CaptureFrame[];
  pageWidth: number;
  pageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  scrollX: number;
  scrollY: number;
  warnings?: string[];
}

export interface OcrLine {
  id: string;
  text: string;
  bbox: BBox;
  confidence: number;
  blockIndex: number;
  paragraphIndex: number;
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
  language: string;
  /** Character offsets of each OCR line inside `text`. */
  lineOffsets?: Array<{ lineId: string; start: number; end: number }>;
}

export type LayoutBlockType =
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'table'
  | 'quote'
  | 'caption'
  | 'text';

export interface LayoutBlock {
  id: string;
  type: LayoutBlockType;
  level?: number;
  text: string;
  bbox: BBox;
  lineIds: string[];
}

export interface LayoutDocument {
  blocks: LayoutBlock[];
  columns: number;
  markdown: string;
}

export interface CaptureRecord {
  id: string;
  createdAt: number;
  expiresAt: number;
  url: string;
  title: string;
  image: Blob;
  imageFormat: 'png' | 'jpeg';
  width: number;
  height: number;
  ocrText: string | null;
  editedText: string | null;
  smartLayout: LayoutDocument | null;
  ocrLines: OcrLine[];
  ocrStatus: OcrStatus;
  ocrError?: string;
  ocrLanguage: string;
  mode: CaptureMode;
  metadata: {
    domain: string;
    dpr: number;
    viewportWidth: number;
    viewportHeight: number;
    scrollX: number;
    scrollY: number;
    warnings?: string[];
  };
}

export interface CaptureSummary {
  id: string;
  createdAt: number;
  expiresAt: number;
  url: string;
  title: string;
  domain: string;
  mode: CaptureMode;
  width: number;
  height: number;
  byteSize: number;
  ocrStatus: OcrStatus;
  hasOcrText: boolean;
}

export interface Settings {
  theme: ThemeSetting;
  jpgQuality: number;
  jpegBackground: string;
  ocrLanguages: OcrLanguage[];
  imageQuality: ImageQuality;
}

export interface StorageInfo {
  captureCount: number;
  captureBytes: number;
  pendingBytes: number;
  quotaBytes?: number;
  usageBytes?: number;
}

export interface OcrProgress {
  status: string;
  progress: number;
}
