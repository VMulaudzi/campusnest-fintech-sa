/**
 * Durable store for generated files.
 *
 * Blob URLs die on reload, so a "your file is ready" card restored from a
 * previous session used to point at a dead link. We keep the actual bytes in
 * IndexedDB (small files only) so the card can hand the user a working link
 * even after a refresh.
 */

const DB_NAME = "growlink-downloads";
const STORE = "files";
const DB_VERSION = 1;
/** Files bigger than this aren't worth persisting. */
export const MAX_PERSISTED_BYTES = 8 * 1024 * 1024;

export type StoredFile = {
  id: string;
  filename: string;
  blob: Blob;
  at: string;
};

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      resolve(null);
    }
  });
}

export async function putDownloadBlob(file: StoredFile) {
  if (file.blob.size > MAX_PERSISTED_BYTES) return;
  await withStore("readwrite", (store) => store.put(file));
}

export async function getAllDownloadBlobs(): Promise<StoredFile[]> {
  const all = await withStore<StoredFile[]>("readonly", (store) => store.getAll());
  return Array.isArray(all) ? all : [];
}

export async function deleteDownloadBlob(id: string) {
  await withStore("readwrite", (store) => store.delete(id));
}

/** Drops stored files that are no longer referenced or are older than `maxAgeMs`. */
export async function pruneDownloadBlobs(keepIds: Set<string>, maxAgeMs: number) {
  const all = await getAllDownloadBlobs();
  const cutoff = Date.now() - maxAgeMs;
  await Promise.all(
    all
      .filter((f) => !keepIds.has(f.id) || new Date(f.at).getTime() < cutoff)
      .map((f) => deleteDownloadBlob(f.id)),
  );
}
