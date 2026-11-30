// Tiny IndexedDB helper. The service worker (public/sw.js) opens the same
// database and reads the "files" store to serve the site under ./site/.

export const DB_NAME = 'webcraft';
const DB_VERSION = 1;

export interface StoredFile {
  path: string;
  data: string | Blob;
  modified: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'path' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function metaGet<T = unknown>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return request(db.transaction('meta').objectStore('meta').get(key)) as Promise<T | undefined>;
}

export async function metaSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  return done(tx);
}

export async function metaDelete(key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').delete(key);
  return done(tx);
}

export async function filesGetAll(): Promise<StoredFile[]> {
  const db = await openDb();
  return request(db.transaction('files').objectStore('files').getAll()) as Promise<StoredFile[]>;
}

export async function filesPut(files: StoredFile[]): Promise<void> {
  if (!files.length) return;
  const db = await openDb();
  const tx = db.transaction('files', 'readwrite');
  const store = tx.objectStore('files');
  for (const f of files) store.put(f);
  return done(tx);
}

export async function filesDelete(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const db = await openDb();
  const tx = db.transaction('files', 'readwrite');
  const store = tx.objectStore('files');
  for (const p of paths) store.delete(p);
  return done(tx);
}

export async function filesReplaceAll(files: StoredFile[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('files', 'readwrite');
  const store = tx.objectStore('files');
  store.clear();
  for (const f of files) store.put(f);
  return done(tx);
}
