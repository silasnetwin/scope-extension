import type { CaptureMode, PendingCapture, SelectionPayload } from '@/shared/types';
import type { ExtMessage } from '@/shared/messages';
import { dataUrlToBlob, errorMessage, isRestrictedUrl } from '@/shared/utils';
import {
  appendPendingFrame,
  deletePendingCapture,
  savePendingCapture,
  updatePendingCapture,
} from '@/storage/pending-repository';

export interface CaptureResult {
  ok: boolean;
  error?: string;
  pendingId?: string;
}

function friendlyPageError(url: string | undefined): string | null {
  if (!url) return 'Es ist kein aktiver Tab verfügbar.';
  if (isRestrictedUrl(url)) {
    return 'Diese Seite kann nicht erfasst werden. Chrome-interne Seiten, der Web Store und Erweiterungsseiten sind nicht unterstützt.';
  }
  return null;
}

function friendlyInjectionError(error: unknown): string {
  const message = errorMessage(error);
  if (/cannot access|not allowed|missing host permission|chrome:\/\//i.test(message)) {
    return 'SCOPE hat keinen Zugriff auf diese Seite. Öffne eine normale Website und versuche es erneut.';
  }
  return `Die Erfassung konnte nicht gestartet werden: ${message}`;
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, {
      type: 'scope:ping',
    } satisfies ExtMessage)) as { ok?: boolean } | undefined;
    if (response?.ok) return;
  } catch {
    // no receiver yet – inject below
  }
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

async function captureVisibleTab(windowId: number): Promise<Blob> {
  const dataUrl = await withTimeout(
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }),
    15_000,
    'Der Screenshot hat zu lange gedauert.',
  );
  return dataUrlToBlob(dataUrl);
}

async function openResultsTab(pendingId: string): Promise<void> {
  await chrome.tabs.create({
    url: chrome.runtime.getURL(`results.html?pending=${encodeURIComponent(pendingId)}`),
    active: true,
  });
}

export async function openScopePage(
  page: 'library' | 'settings' | 'results',
  captureId?: string,
): Promise<void> {
  const file = page === 'library' ? 'library.html' : page === 'settings' ? 'settings.html' : 'results.html';
  const query = page === 'results' && captureId ? `?captureId=${encodeURIComponent(captureId)}` : '';
  await chrome.tabs.create({ url: chrome.runtime.getURL(`${file}${query}`), active: true });
}

export async function startCapture(mode: CaptureMode): Promise<CaptureResult> {
  try {
    const tab = await getActiveTab();
    if (!tab?.id) return { ok: false, error: 'Es ist kein aktiver Tab verfügbar.' };
    const pageError = friendlyPageError(tab.url);
    if (pageError) return { ok: false, error: pageError };

    await ensureContentScript(tab.id);
    const pendingId = crypto.randomUUID();

    if (mode === 'fullpage') {
      const pending: PendingCapture = {
        id: pendingId,
        createdAt: Date.now(),
        mode: 'fullpage',
        url: tab.url ?? '',
        title: tab.title ?? tab.url ?? 'Ganze Seite',
        pageWidth: 0,
        pageHeight: 0,
        viewportWidth: 0,
        viewportHeight: 0,
        dpr: 1,
        scrollX: 0,
        scrollY: 0,
        frames: [],
      };
      await savePendingCapture(pending);
      try {
        await chrome.tabs.sendMessage(tab.id, {
          type: 'scope:start-fullpage',
          pendingId,
        } satisfies ExtMessage);
      } catch (error) {
        await deletePendingCapture(pendingId);
        throw error;
      }
    } else {
      await chrome.tabs.sendMessage(tab.id, {
        type: 'scope:start-selection',
        mode,
        pendingId,
      } satisfies ExtMessage);
    }
    return { ok: true, pendingId };
  } catch (error) {
    console.error('[SCOPE] startCapture fehlgeschlagen', error);
    return { ok: false, error: friendlyInjectionError(error) };
  }
}

export async function handleSelectionComplete(
  tab: chrome.tabs.Tab | undefined,
  pendingId: string,
  selection: SelectionPayload,
): Promise<void> {
  if (!tab?.id || tab.windowId === undefined) return;
  try {
    const screenshot = await captureVisibleTab(tab.windowId);
    const pending: PendingCapture = {
      id: pendingId,
      createdAt: Date.now(),
      mode: selection.mode,
      url: tab.url ?? '',
      title: tab.title ?? tab.url ?? 'SCOPE Aufnahme',
      screenshot,
      selection,
      pageWidth: selection.viewport.width,
      pageHeight: selection.viewport.height,
      viewportWidth: selection.viewport.width,
      viewportHeight: selection.viewport.height,
      dpr: selection.viewport.dpr,
      scrollX: selection.viewport.scrollX,
      scrollY: selection.viewport.scrollY,
    };
    await savePendingCapture(pending);
    await openResultsTab(pendingId);
  } catch (error) {
    console.error('[SCOPE] Auswahl-Capture fehlgeschlagen', error);
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: 'scope:capture-error',
        message: 'Der Screenshot konnte nicht erstellt werden. Bitte versuche es erneut.',
      } satisfies ExtMessage);
    } catch {
      // tab may be gone
    }
  }
}

export async function handleCaptureFrame(
  tab: chrome.tabs.Tab | undefined,
  message: Extract<ExtMessage, { type: 'scope:capture-frame' }>,
): Promise<{ ok: boolean; error?: string }> {
  if (!tab?.id || tab.windowId === undefined) return { ok: false, error: 'Tab nicht gefunden.' };
  try {
    const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (active?.id !== tab.id) {
      return {
        ok: false,
        error: 'Der Tab ist nicht mehr aktiv. Bitte die Aufnahme im aktiven Tab durchführen.',
      };
    }
    let blob: Blob;
    try {
      blob = await captureVisibleTab(tab.windowId);
    } catch (error) {
      console.warn('[SCOPE] Screenshot fehlgeschlagen, neuer Versuch', error);
      await new Promise((resolve) => setTimeout(resolve, 700));
      blob = await captureVisibleTab(tab.windowId);
    }
    await appendPendingFrame({
      pendingId: message.pendingId,
      index: message.index,
      scrollY: message.scrollY,
      viewportHeight: message.viewportHeight,
      dpr: message.dpr,
      blob,
    });
    return { ok: true };
  } catch (error) {
    console.error('[SCOPE] Frame-Capture fehlgeschlagen', error);
    return {
      ok: false,
      error: `Der Screenshot konnte nicht erfasst werden: ${errorMessage(error)}`,
    };
  }
}

export async function handleFullPageComplete(
  message: Extract<ExtMessage, { type: 'scope:fullpage-complete' }>,
): Promise<void> {
  await updatePendingCapture(message.pendingId, {
    pageWidth: message.pageWidth,
    pageHeight: message.pageHeight,
    viewportWidth: message.viewportWidth,
    viewportHeight: message.viewportHeight,
    dpr: message.dpr,
    scrollX: message.scrollX,
    scrollY: message.scrollY,
    warnings: message.warnings,
  });
  await openResultsTab(message.pendingId);
}

export async function handleFullPageCancel(pendingId: string, reason?: string): Promise<void> {
  console.info('[SCOPE] Full-Page-Aufnahme abgebrochen:', reason);
  await deletePendingCapture(pendingId);
}
