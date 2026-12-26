import { useCallback, useEffect, useRef, useState } from "react";
import { collection, doc, getDocFromServer, serverTimestamp, setDoc, waitForPendingWrites } from "firebase/firestore";
import { ref, uploadBytesResumable, type UploadTask } from "firebase/storage";
import { LIFETIME } from "../lib/expiry";
import { db, MESSAGES, storage } from "../lib/firebase";
import { buildMediaMessage, replyPreviewOf, type ChatMessage, type Me, type MessageMedia } from "../lib/messages";
import { outbox, type OutboxItem } from "./outbox";
import type { PreparedMedia } from "./prepare";

export interface Upload {
  item: OutboxItem;
  /** 0 to 1. */
  progress: number;
  error: string | null;
  /** Couldn't be stored on the device, so closing the app would lose it. */
  unsaved?: boolean;
}

/** Problems that pass by themselves once there's a connection. */
const CONNECTION = new Set(["unavailable", "deadline-exceeded", "storage/retry-limit-exceeded", "auth/network-request-failed"]);

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

function uploadError(err: unknown): string {
  switch ((err as { code?: string })?.code) {
    case "storage/unauthorized":
    case "permission-denied":
      return "Not allowed by the server";
    case "storage/bucket-not-found":
    case "storage/project-not-found":
    case "storage/unknown":
      return "File storage isn't available";
    case "storage/quota-exceeded":
      return "File storage is full";
    case "maybe-sent":
      return "This may already have been sent";
    case "unavailable":
    case "deadline-exceeded":
    case "auth/network-request-failed":
    case "storage/retry-limit-exceeded":
      return "Connection lost";
    default:
      return "Couldn't send";
  }
}

/** Only one tab works on an item at a time (they share the outbox). */
function withLock<T>(id: string, work: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request(`ourchat-upload-${id}`, work) as Promise<T>) : work();
}

export function useUploads(me: Me) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const tasks = useRef(new Map<string, Set<UploadTask>>());
  const active = useRef(new Set<string>());
  /** Items still wanted: not sent yet and not discarded. */
  const wanted = useRef(new Set<string>());
  /** Picked on this page and still in its sending line. */
  const queued = useRef(new Set<string>());
  /** Not (yet) stored on the device: only this open page has them. */
  const unsaved = useRef(new Set<string>());
  const mounted = useRef(true);
  const retryTimer = useRef(0);
  const resumeRef = useRef<() => void>(() => undefined);

  const patch = useCallback((id: string, change: Partial<Upload>) => {
    setUploads((list) => list.map((u) => (u.item.id === id ? { ...u, ...change } : u)));
  }, []);

  const finish = useCallback(async (id: string) => {
    wanted.current.delete(id);
    queued.current.delete(id);
    unsaved.current.delete(id);
    await outbox.remove(id).catch(() => undefined);
    setUploads((list) => list.filter((u) => u.item.id !== id));
  }, []);

  const uploadFile = useCallback(
    async (id: string, blob: Blob, contentType: string, fileName: string | null, onProgress?: (p: number) => void) => {
      // A fresh name each attempt: files can't be overwritten, so a retry must not reuse one.
      const path = `media/${id}/${crypto.randomUUID()}.${EXTENSIONS[contentType] ?? "bin"}`;
      const task = uploadBytesResumable(ref(storage, path), blob, {
        contentType,
        cacheControl: "private, max-age=31536000, immutable",
        ...(fileName ? { contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}` } : {}),
      });
      const mine = tasks.current.get(id) ?? new Set<UploadTask>();
      mine.add(task);
      tasks.current.set(id, mine);
      const stop = onProgress && task.on("state_changed", (s) => onProgress(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0));
      try {
        await task;
        return path;
      } finally {
        stop?.();
        mine.delete(task);
      }
    },
    [],
  );

  /** False once it's been discarded here or in another tab, or this page is going away. */
  const stillWanted = useCallback(async (item: OutboxItem) => {
    if (!mounted.current || !wanted.current.has(item.id)) return false;
    if (unsaved.current.has(item.id)) return true;
    return (await outbox.get(item.id).catch(() => item)) !== undefined;
  }, []);

  const process = useCallback(
    async (item: OutboxItem, { resumed = false, manual = false } = {}) => {
      const { id, media } = item;
      if (active.current.has(id) || !wanted.current.has(id)) return;
      active.current.add(id);
      patch(id, { error: null });
      const target = doc(db, MESSAGES, id);
      const stopped = () => Object.assign(new Error("stopped"), { code: "storage/canceled" });
      try {
        await withLock(id, async () => {
          if (!(await stillWanted(item))) throw stopped();
          if (resumed) {
            // It may already have gone out, from another tab or just before this one closed.
            await waitForPendingWrites(db);
            if ((await getDocFromServer(target)).exists()) return;
            const row = (await outbox.get(id).catch(() => undefined)) ?? item;
            if (!manual && row.committedAt && Date.now() - row.committedAt > LIFETIME) {
              // It may have been delivered and then cleaned up. Never post it twice by ourselves.
              throw Object.assign(new Error("maybe sent"), { code: "maybe-sent" });
            }
          }
          const path = await uploadFile(id, media.blob, media.contentType, media.kind === "file" ? media.name : null, (progress) => patch(id, { progress }));
          // The small version is a nicety; the message goes out without it if it fails.
          const thumbPath = media.thumb ? await uploadFile(id, media.thumb, "image/jpeg", null).catch(() => null) : null;
          if (!(await stillWanted(item))) throw stopped();
          const stored: MessageMedia = {
            path, thumbPath, contentType: media.contentType, name: media.name, sizeBytes: media.blob.size,
            width: media.width, height: media.height, durationSec: media.durationSec,
          };
          if (!unsaved.current.has(id)) await outbox.put({ ...item, committedAt: Date.now() }).catch(() => undefined);
          await setDoc(target, buildMediaMessage({
            me, kind: media.kind, media: stored, note: item.note, snap: item.snap, replyTo: item.replyTo, timestamp: serverTimestamp(),
          }));
        });
        await finish(id);
      } catch (err) {
        const code = (err as { code?: string }).code ?? "";
        if (code === "storage/canceled") {
          // Discarded in another tab: drop it here too.
          if (mounted.current && !(await stillWanted(item))) await finish(id);
        } else {
          patch(id, { error: uploadError(err) });
          if (CONNECTION.has(code) && mounted.current) {
            window.clearTimeout(retryTimer.current);
            retryTimer.current = window.setTimeout(() => resumeRef.current(), 15_000);
          }
        }
      } finally {
        active.current.delete(id);
      }
    },
    [finish, me, patch, stillWanted, uploadFile],
  );

  // Pick up anything left from last time, and try again whenever the connection or the app comes back.
  useEffect(() => {
    mounted.current = true;
    const running = tasks.current;
    const notSaved = unsaved.current;
    const resume = async () => {
      const items = await outbox.list(me.uid).catch(() => [] as OutboxItem[]);
      if (!mounted.current) return;
      // Items this page is already sending are left to it.
      const mine = items.filter((i) => !queued.current.has(i.id));
      for (const i of mine) wanted.current.add(i.id);
      setUploads((list) => [...list, ...mine.filter((i) => !list.some((u) => u.item.id === i.id)).map((item) => ({ item, progress: 0, error: null }))]);
      for (const item of mine) void process(item, { resumed: true });
    };
    resumeRef.current = () => void resume();
    const onVisible = () => document.visibilityState === "visible" && void resume();
    const onLeave = (e: BeforeUnloadEvent) => {
      if (notSaved.size) e.preventDefault();
    };
    void resume();
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      mounted.current = false;
      window.clearTimeout(retryTimer.current);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onLeave);
      for (const set of running.values()) for (const t of set) t.cancel();
    };
  }, [me.uid, process]);

  const sendMedia = useCallback(
    (list: PreparedMedia[], { note, snap, replyTo }: { note: string; snap: boolean; replyTo: ChatMessage | null }) => {
      const now = Date.now();
      const items = list.map<OutboxItem>((media, i) => ({
        id: doc(collection(db, MESSAGES)).id,
        uid: me.uid,
        addedAt: now + i,
        media,
        note: i === 0 ? note : "",
        snap: snap && media.kind !== "file",
        replyTo: i === 0 && replyTo ? { id: replyTo.id, preview: replyPreviewOf(replyTo) } : null,
      }));
      for (const i of items) {
        wanted.current.add(i.id);
        queued.current.add(i.id);
        unsaved.current.add(i.id);
      }
      setUploads((u) => [...u, ...items.map((item) => ({ item, progress: 0, error: null }))]);
      void (async () => {
        for (const item of items) {
          if (!wanted.current.has(item.id)) continue;
          try {
            await outbox.put(item);
            unsaved.current.delete(item.id);
            if (!wanted.current.has(item.id)) await outbox.remove(item.id); // discarded meanwhile
          } catch {
            patch(item.id, { unsaved: true });
          }
        }
        // One after another, so they arrive in the order they were picked.
        for (const item of items) {
          await process(item);
          queued.current.delete(item.id);
        }
      })();
    },
    [me.uid, patch, process],
  );

  const retryUpload = useCallback(
    (id: string) => {
      const u = uploads.find((x) => x.item.id === id);
      if (u) void process(u.item, { resumed: true, manual: true });
    },
    [process, uploads],
  );

  const discardUpload = useCallback(
    (id: string) => {
      for (const t of tasks.current.get(id) ?? []) t.cancel();
      void finish(id);
    },
    [finish],
  );

  return { uploads, sendMedia, retryUpload, discardUpload };
}
