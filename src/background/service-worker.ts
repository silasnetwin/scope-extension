import { isExtMessage } from '@/shared/messages';
import {
  ensureRetentionAlarm,
  installRetentionAlarmListener,
  runRetentionCleanup,
} from '@/storage/retention-manager';
import {
  handleCaptureFrame,
  handleFullPageCancel,
  handleFullPageComplete,
  handleSelectionComplete,
  openScopePage,
  startCapture,
} from './capture-orchestrator';

installRetentionAlarmListener();
ensureRetentionAlarm();

async function initialize(): Promise<void> {
  try {
    ensureRetentionAlarm();
    const report = await runRetentionCleanup();
    if (report.capturesDeleted || report.failed) {
      console.info('[SCOPE] Startbereinigung', report);
    }
  } catch (error) {
    console.error('[SCOPE] Initialisierung fehlgeschlagen', error);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void initialize();
});

chrome.runtime.onStartup.addListener(() => {
  void initialize();
});

async function reportBackgroundError(message: string): Promise<void> {
  try {
    await chrome.storage.session.set({
      'scope:lastError': { message, at: Date.now() },
    });
    await chrome.action.setBadgeBackgroundColor({ color: '#E5686B' });
    await chrome.action.setBadgeText({ text: '!' });
    await chrome.action.openPopup();
  } catch {
    // openPopup is not always allowed; the badge and console remain.
    console.error('[SCOPE]', message);
  }
}

async function handleCommand(command: string): Promise<void> {
  if (command === 'open-scope') {
    try {
      await chrome.action.openPopup();
    } catch {
      await openScopePage('library');
    }
    return;
  }
  const mode =
    command === 'capture-rectangle'
      ? 'rectangle'
      : command === 'capture-freehand'
        ? 'freehand'
        : command === 'capture-fullpage'
          ? 'fullpage'
          : null;
  if (!mode) return;
  const result = await startCapture(mode);
  if (!result.ok) {
    await reportBackgroundError(result.error ?? 'Die Aufnahme konnte nicht gestartet werden.');
  }
}

chrome.commands.onCommand.addListener((command) => {
  void handleCommand(command);
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isExtMessage(message)) return false;
  switch (message.type) {
    case 'scope:start-capture':
      void startCapture(message.mode).then(sendResponse);
      return true;
    case 'scope:open-page':
      void openScopePage(message.page, message.captureId)
        .then(() => sendResponse({ ok: true }))
        .catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    case 'scope:selection-complete':
      void handleSelectionComplete(sender.tab, message.pendingId, message.selection)
        .then(() => sendResponse({ ok: true }))
        .catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    case 'scope:selection-cancelled':
      sendResponse({ ok: true });
      return false;
    case 'scope:capture-frame':
      void handleCaptureFrame(sender.tab, message).then(sendResponse);
      return true;
    case 'scope:fullpage-complete':
      void handleFullPageComplete(message)
        .then(() => sendResponse({ ok: true }))
        .catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    case 'scope:fullpage-cancel':
      void handleFullPageCancel(message.pendingId, message.reason)
        .then(() => sendResponse({ ok: true }))
        .catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    case 'scope:content-ready':
    case 'scope:ping':
      sendResponse({ ok: true });
      return false;
    default:
      return false;
  }
});
