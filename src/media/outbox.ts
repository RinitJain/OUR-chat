/**
 * Unsent photos, videos and documents, kept on this device (IndexedDB) until
 * the server has the message. Firestore already does this for text.
 */
import type { ReplyPreview } from "../lib/messages";
import type { PreparedMedia } from "./prepare";

export interface OutboxItem {
  /** Also the message id, so a retry can never send twice. */
  id: string;
  uid: string;
  addedAt: number;
  media: PreparedMedia;
  note: string;
  snap: boolean;
  replyTo: { id: string; preview: ReplyPreview } | null;
  /** Set just before the message itself is written, so a later visit knows it may have gone out. */
  committedAt?: number;
}

const STORE = "outbox";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("ourchat-media", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => {
      // iOS drops connections of apps in the background.
      req.result.onclose = () => (opening = null);
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  try {
    return await attempt(mode, work);
  } catch (err) {
    if ((err as DOMException)?.name !== "InvalidStateError") throw err;
    opening = null; // a dead connection: open a new one, once
    return attempt(mode, work);
  }
}

async function attempt<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const outbox = {
  put: (item: OutboxItem) => run("readwrite", (s) => s.put(item)),
  get: (id: string) => run<OutboxItem | undefined>("readonly", (s) => s.get(id)),
  remove: (id: string) => run("readwrite", (s) => s.delete(id)),
  async list(uid: string): Promise<OutboxItem[]> {
    const all = await run<OutboxItem[]>("readonly", (s) => s.getAll());
    return all.filter((i) => i.uid === uid).sort((a, b) => a.addedAt - b.addedAt);
  },
};
