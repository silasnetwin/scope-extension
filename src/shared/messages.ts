import type { CaptureMode, SelectionPayload } from './types';

/** Messages between popup / background / content script. */

export type StartCaptureMessage = {
  type: 'scope:start-capture';
  mode: CaptureMode;
};

export type OpenPageMessage = {
  type: 'scope:open-page';
  page: 'library' | 'settings' | 'results';
  captureId?: string;
};

export type PingMessage = { type: 'scope:ping' };

export type StartSelectionMessage = {
  type: 'scope:start-selection';
  mode: 'rectangle' | 'freehand';
  pendingId: string;
};

export type StartFullPageMessage = {
  type: 'scope:start-fullpage';
  pendingId: string;
};

export type CancelCaptureMessage = { type: 'scope:cancel-capture' };

export type SelectionCompleteMessage = {
  type: 'scope:selection-complete';
  pendingId: string;
  selection: SelectionPayload;
};

export type SelectionCancelledMessage = {
  type: 'scope:selection-cancelled';
  pendingId: string;
  reason: 'escape' | 'too-small' | 'closed';
};

export type CaptureFrameRequestMessage = {
  type: 'scope:capture-frame';
  pendingId: string;
  index: number;
  scrollY: number;
  viewportHeight: number;
  dpr: number;
};

export type FullPageCompleteMessage = {
  type: 'scope:fullpage-complete';
  pendingId: string;
  pageWidth: number;
  pageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  scrollX: number;
  scrollY: number;
  warnings?: string[];
};

export type FullPageCancelMessage = {
  type: 'scope:fullpage-cancel';
  pendingId: string;
  reason?: string;
};

export type CaptureErrorEvent = {
  type: 'scope:capture-error';
  message: string;
};

export type ContentReadyMessage = {
  type: 'scope:content-ready';
  version: 1;
};

export type ExtMessage =
  | StartCaptureMessage
  | OpenPageMessage
  | PingMessage
  | StartSelectionMessage
  | StartFullPageMessage
  | CancelCaptureMessage
  | SelectionCompleteMessage
  | SelectionCancelledMessage
  | CaptureFrameRequestMessage
  | FullPageCompleteMessage
  | FullPageCancelMessage
  | CaptureErrorEvent
  | ContentReadyMessage;

export function isExtMessage(value: unknown): value is ExtMessage {
  return Boolean(value && typeof value === 'object' && 'type' in value);
}
