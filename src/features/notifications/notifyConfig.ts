/**
 * Small device-local IndexedDB store that the service worker reads to build the
 * daily notification text (design §6.3). It is separate from the Dexie account
 * database so `public/push-sw.js` can open it without Dexie.
 *
 * The push payload is intentionally empty; the exam name/date never reach the
 * push service, only this device.
 */

export const NOTIFY_DB_NAME = 'zirve-notify';
export const NOTIFY_STORE = 'config';
export const NOTIFY_KEY = 'exam';

export interface NotifyConfig {
  userId: string;
  examName: string;
  examDate: string;
  updatedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NOTIFY_DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(NOTIFY_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one request and always closes the connection so tests can delete it. */
async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(NOTIFY_STORE, mode).objectStore(NOTIFY_STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function readNotifyConfig(): Promise<NotifyConfig | null> {
  const row = await withStore<{ value?: NotifyConfig } | undefined>(
    'readonly',
    (store) => store.get(NOTIFY_KEY) as IDBRequest<{ value?: NotifyConfig } | undefined>,
  );
  return row?.value ?? null;
}

export async function writeNotifyConfig(value: NotifyConfig): Promise<void> {
  await withStore('readwrite', (store) => store.put({ key: NOTIFY_KEY, value }));
}

export async function clearNotifyConfig(): Promise<void> {
  await withStore('readwrite', (store) => store.delete(NOTIFY_KEY));
}
