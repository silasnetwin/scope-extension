import { STORE_PENDING, STORE_PENDING_FRAMES } from '@/shared/constants';
import type { PendingCapture, PendingFrame } from '@/shared/types';
import { openDatabase, requestToPromise } from './database';

async function transactionDone(tx: IDBTransaction, message: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(message));
    tx.onabort = () => reject(tx.error ?? new Error(message));
  });
}

export async function savePendingCapture(pending: PendingCapture): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).put(pending);
  await transactionDone(tx, 'Ausstehende Aufnahme konnte nicht gespeichert werden.');
}

export async function getPendingCapture(id: string): Promise<PendingCapture | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING, 'readonly');
  return requestToPromise(
    tx.objectStore(STORE_PENDING).get(id) as IDBRequest<PendingCapture | undefined>,
  );
}

export async function updatePendingCapture(
  id: string,
  patch: Partial<PendingCapture>,
): Promise<PendingCapture | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  const store = tx.objectStore(STORE_PENDING);
  const current = await requestToPromise(store.get(id) as IDBRequest<PendingCapture | undefined>);
  if (!current) {
    tx.abort();
    return undefined;
  }
  const next = { ...current, ...patch };
  store.put(next);
  await transactionDone(tx, 'Ausstehende Aufnahme konnte nicht aktualisiert werden.');
  return next;
}

export async function appendPendingFrame(frame: Omit<PendingFrame, 'key'>): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING_FRAMES, 'readwrite');
  tx.objectStore(STORE_PENDING_FRAMES).put({ ...frame, key: `${frame.pendingId}:${String(frame.index).padStart(5, '0')}` });
  await transactionDone(tx, 'Screenshot konnte nicht zwischengespeichert werden.');
}

export async function listPendingFrames(pendingId: string): Promise<PendingFrame[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING_FRAMES, 'readonly');
  const index = tx.objectStore(STORE_PENDING_FRAMES).index('pendingId');
  const frames = await requestToPromise(index.getAll(pendingId) as IDBRequest<PendingFrame[]>);
  return frames.sort((a, b) => a.index - b.index);
}

export async function deletePendingFrames(pendingId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING_FRAMES, 'readwrite');
  const index = tx.objectStore(STORE_PENDING_FRAMES).index('pendingId');
  const keys = await requestToPromise(index.getAllKeys(pendingId));
  for (const key of keys) tx.objectStore(STORE_PENDING_FRAMES).delete(key);
  await transactionDone(tx, 'Zwischengespeicherte Screenshots konnten nicht gelöscht werden.');
}

export async function deletePendingCapture(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_PENDING, STORE_PENDING_FRAMES], 'readwrite');
  tx.objectStore(STORE_PENDING).delete(id);
  const index = tx.objectStore(STORE_PENDING_FRAMES).index('pendingId');
  const keys = await requestToPromise(index.getAllKeys(id));
  for (const key of keys) tx.objectStore(STORE_PENDING_FRAMES).delete(key);
  await transactionDone(tx, 'Ausstehende Aufnahme konnte nicht gelöscht werden.');
}

export async function listPendingCaptures(): Promise<PendingCapture[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING, 'readonly');
  return requestToPromise(
    tx.objectStore(STORE_PENDING).getAll() as IDBRequest<PendingCapture[]>,
  );
}

export async function getPendingBytes(): Promise<number> {
  const items = await listPendingCaptures();
  let total = items.reduce((sum, item) => sum + (item.screenshot?.size ?? 0), 0);
  const db = await openDatabase();
  const tx = db.transaction(STORE_PENDING_FRAMES, 'readonly');
  const frames = await requestToPromise(
    tx.objectStore(STORE_PENDING_FRAMES).getAll() as IDBRequest<PendingFrame[]>,
  );
  total += frames.reduce((sum, frame) => sum + frame.blob.size, 0);
  return total;
}

/** Pending captures are transient; stale ones are cleaned on startup. */
export async function deleteStalePendingCaptures(maxAgeMs = 24 * 60 * 60 * 1000): Promise<number> {
  const items = await listPendingCaptures();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const item of items) {
    if (item.createdAt < cutoff) {
      await deletePendingCapture(item.id);
      removed += 1;
    }
  }
  return removed;
}
