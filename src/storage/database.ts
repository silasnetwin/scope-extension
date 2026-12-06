import {
  DB_NAME,
  DB_VERSION,
  STORE_CAPTURE_META,
  STORE_CAPTURES,
  STORE_PENDING,
  STORE_PENDING_FRAMES,
} from '@/shared/constants';

export class ScopeStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ScopeStorageError';
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(
        new ScopeStorageError(
          'IndexedDB ist nicht verfügbar. SCOPE kann lokale Aufnahmen nicht speichern.',
        ),
      );
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CAPTURES)) {
        const store = db.createObjectStore(STORE_CAPTURES, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('expiresAt', 'expiresAt');
      }
      if (!db.objectStoreNames.contains(STORE_CAPTURE_META)) {
        const meta = db.createObjectStore(STORE_CAPTURE_META, { keyPath: 'id' });
        meta.createIndex('createdAt', 'createdAt');
        meta.createIndex('expiresAt', 'expiresAt');
      }
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        const pending = db.createObjectStore(STORE_PENDING, { keyPath: 'id' });
        pending.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains(STORE_PENDING_FRAMES)) {
        const frames = db.createObjectStore(STORE_PENDING_FRAMES, { keyPath: 'key' });
        frames.createIndex('pendingId', 'pendingId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () =>
      reject(
        new ScopeStorageError('Die lokale SCOPE-Datenbank konnte nicht geöffnet werden.', {
          cause: request.error,
        }),
      );
    request.onblocked = () =>
      reject(
        new ScopeStorageError(
          'Die Datenbank ist blockiert. Bitte alle SCOPE-Tabs schließen und erneut versuchen.',
        ),
      );
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB-Anfrage fehlgeschlagen'));
  });
}

export function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB-Transaktion fehlgeschlagen'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB-Transaktion abgebrochen'));
  });
}

export async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => Promise<T> | T,
): Promise<T> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, mode);
  const done = mode === 'readonly' ? null : transactionDone(tx);
  const store = tx.objectStore(storeName);
  const result = await operation(store);
  if (done) await done;
  return result;
}

export function resetDatabaseConnection(): void {
  dbPromise = null;
}

export async function closeDatabase(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (!pending) return;
  try {
    const db = await pending;
    db.close();
  } catch {
    // opening failed – nothing to close
  }
}
