import { STORE_CAPTURE_META, STORE_CAPTURES } from '@/shared/constants';
import type { CaptureRecord, CaptureSummary, OcrLine, LayoutDocument } from '@/shared/types';
import { domainOf } from '@/shared/utils';
import { openDatabase, requestToPromise, ScopeStorageError, transactionDone } from './database';

function toSummary(record: CaptureRecord): CaptureSummary {
  return {
    id: record.id,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    url: record.url,
    title: record.title,
    domain: record.metadata?.domain || domainOf(record.url),
    mode: record.mode,
    width: record.width,
    height: record.height,
    byteSize: record.image?.size ?? 0,
    ocrStatus: record.ocrStatus,
    hasOcrText: Boolean(record.ocrText && record.ocrText.trim()),
  };
}

export async function saveCapture(record: CaptureRecord): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CAPTURES, STORE_CAPTURE_META], 'readwrite');
  tx.objectStore(STORE_CAPTURES).put(record);
  tx.objectStore(STORE_CAPTURE_META).put(toSummary(record));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(new ScopeStorageError('Aufnahme konnte nicht gespeichert werden.', { cause: tx.error }));
    tx.onabort = () =>
      reject(new ScopeStorageError('Speichern der Aufnahme wurde abgebrochen.', { cause: tx.error }));
  });
}

export async function getCapture(id: string): Promise<CaptureRecord | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CAPTURES, 'readonly');
  return requestToPromise(tx.objectStore(STORE_CAPTURES).get(id) as IDBRequest<CaptureRecord | undefined>);
}

export async function getCaptureSummary(id: string): Promise<CaptureSummary | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CAPTURE_META, 'readonly');
  return requestToPromise(
    tx.objectStore(STORE_CAPTURE_META).get(id) as IDBRequest<CaptureSummary | undefined>,
  );
}

export async function listCaptureSummaries(): Promise<CaptureSummary[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CAPTURE_META, 'readonly');
  const items = await requestToPromise(
    tx.objectStore(STORE_CAPTURE_META).getAll() as IDBRequest<CaptureSummary[]>,
  );
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function listCaptures(): Promise<CaptureRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CAPTURES, 'readonly');
  const items = await requestToPromise(
    tx.objectStore(STORE_CAPTURES).getAll() as IDBRequest<CaptureRecord[]>,
  );
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export interface CapturePatch {
  editedText?: string | null;
  ocrText?: string | null;
  ocrLines?: OcrLine[];
  smartLayout?: LayoutDocument | null;
  ocrStatus?: CaptureRecord['ocrStatus'];
  ocrError?: string;
  ocrLanguage?: string;
}

export async function updateCapture(id: string, patch: CapturePatch): Promise<CaptureRecord | undefined> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CAPTURES, STORE_CAPTURE_META], 'readwrite');
  const captures = tx.objectStore(STORE_CAPTURES);
  const record = await requestToPromise(captures.get(id) as IDBRequest<CaptureRecord | undefined>);
  if (!record) {
    tx.abort();
    return undefined;
  }
  const updated: CaptureRecord = { ...record, ...patch };
  captures.put(updated);
  tx.objectStore(STORE_CAPTURE_META).put(toSummary(updated));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(new ScopeStorageError('Aufnahme konnte nicht aktualisiert werden.', { cause: tx.error }));
    tx.onabort = () =>
      reject(new ScopeStorageError('Aktualisierung wurde abgebrochen.', { cause: tx.error }));
  });
  return updated;
}

export async function deleteCapture(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CAPTURES, STORE_CAPTURE_META], 'readwrite');
  tx.objectStore(STORE_CAPTURES).delete(id);
  tx.objectStore(STORE_CAPTURE_META).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(new ScopeStorageError('Aufnahme konnte nicht gelöscht werden.', { cause: tx.error }));
  });
}

export interface ExpiredCleanupResult {
  deleted: number;
  failed: number;
}

/** Deletes every capture whose expiresAt is in the past. Never extends expiry. */
export async function deleteExpiredCaptures(now = Date.now()): Promise<ExpiredCleanupResult> {
  const db = await openDatabase();
  const result: ExpiredCleanupResult = { deleted: 0, failed: 0 };
  const metaTx = db.transaction(STORE_CAPTURE_META, 'readonly');
  const index = metaTx.objectStore(STORE_CAPTURE_META).index('expiresAt');
  const summaries = await requestToPromise(
    index.getAll(IDBKeyRange.upperBound(now)) as IDBRequest<CaptureSummary[]>,
  );
  for (const summary of summaries) {
    try {
      await deleteCapture(summary.id);
      result.deleted += 1;
    } catch (error) {
      result.failed += 1;
      console.error('[SCOPE] Aufnahme konnte nicht bereinigt werden', summary.id, error);
    }
  }
  return result;
}

export async function clearCaptures(): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CAPTURES, STORE_CAPTURE_META], 'readwrite');
  const count = await requestToPromise(tx.objectStore(STORE_CAPTURES).count());
  tx.objectStore(STORE_CAPTURES).clear();
  tx.objectStore(STORE_CAPTURE_META).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(new ScopeStorageError('Aufnahmen konnten nicht gelöscht werden.', { cause: tx.error }));
  });
  return count;
}

export async function getCaptureBytes(): Promise<number> {
  const summaries = await listCaptureSummaries();
  return summaries.reduce((total, item) => total + item.byteSize, 0);
}

export async function countCaptures(): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CAPTURE_META, 'readonly');
  return requestToPromise(tx.objectStore(STORE_CAPTURE_META).count());
}

/** Removes capture records that have no metadata entry (or vice versa). */
export async function reconcileCaptures(): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CAPTURES, STORE_CAPTURE_META], 'readwrite');
  const done = transactionDone(tx);
  const captures = tx.objectStore(STORE_CAPTURES);
  const meta = tx.objectStore(STORE_CAPTURE_META);
  const captureKeys = await requestToPromise(captures.getAllKeys());
  const metaKeys = await requestToPromise(meta.getAllKeys());
  const metaSet = new Set(metaKeys.map(String));
  const captureSet = new Set(captureKeys.map(String));
  let removed = 0;
  for (const key of captureKeys) {
    if (!metaSet.has(String(key))) {
      captures.delete(key);
      removed += 1;
    }
  }
  for (const key of metaKeys) {
    if (!captureSet.has(String(key))) {
      meta.delete(key);
      removed += 1;
    }
  }
  await done;
  return removed;
}
