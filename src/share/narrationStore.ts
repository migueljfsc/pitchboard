/**
 * Narrations kept in this browser, one per board: the compressed audio and the timing it was
 * recorded against (`timingSignature`). IndexedDB rather than `storage.ts`, because a minute of
 * voice outgrows localStorage. Nothing here is uploaded.
 *
 * Like `storage.ts`, it never throws: a browser without IndexedDB, a private window that
 * refuses it, or a record that does not read back as one is simply no narration. What is read
 * is validated, never trusted (D31).
 */

const DB = "pitchboard-narration";
const STORE = "takes";

/** Larger than any minute or two of voice; an attached file beyond it is refused. */
export const MAX_NARRATION_BYTES = 25 * 1024 * 1024;

export type StoredTake = { audio: Blob; signature: string };

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = act(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

export async function loadTake(key: string): Promise<StoredTake | null> {
  const raw: unknown = await run("readonly", (store) => store.get(key));
  if (!raw || typeof raw !== "object") return null;
  const { audio, signature } = raw as Record<string, unknown>;
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > MAX_NARRATION_BYTES) return null;
  if (typeof signature !== "string") return null;
  return { audio, signature };
}

export async function saveTake(key: string, take: StoredTake): Promise<boolean> {
  if (take.audio.size > MAX_NARRATION_BYTES) return false;
  return (await run("readwrite", (store) => store.put({ audio: take.audio, signature: take.signature }, key))) !== null;
}

export async function dropTake(key: string): Promise<void> {
  await run("readwrite", (store) => store.delete(key));
}
