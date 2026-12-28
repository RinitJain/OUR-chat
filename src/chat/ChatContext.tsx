import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db, MESSAGES } from "../lib/firebase";
import { useUploads, type Upload } from "../media/useUploads";
import type { PreparedMedia } from "../media/prepare";
import { buildTextMessage, normalizeMessage, sortMessages, type ChatMessage, type Me } from "../lib/messages";

/** A send the server refused (e.g. permissions). Kept, on this device, until it goes through or is discarded. */
export interface FailedSend {
  id: string;
  text: string;
  replyTo: ChatMessage | null;
  error: string;
}

interface ChatValue {
  messages: ChatMessage[];
  byId: Map<string, ChatMessage>;
  loading: boolean;
  error: string | null;
  failed: FailedSend[];
  send: (text: string, replyTo?: ChatMessage | null) => void;
  retry: (id: string) => void;
  discard: (id: string) => void;
  setStar: (id: string, star: boolean) => Promise<void>;
  setCaption: (id: string, caption: string) => Promise<void>;
  /** Photos, videos and documents on their way out. */
  uploads: Upload[];
  sendMedia: (items: PreparedMedia[], opts: { note: string; snap: boolean; replyTo: ChatMessage | null }) => void;
  retryUpload: (id: string) => void;
  discardUpload: (id: string) => void;
  /** Marks a received snap as opened. It can't be viewed again unless it's starred. */
  markOpened: (id: string) => Promise<void>;
}

const ChatContext = createContext<ChatValue | null>(null);

function failedKey(uid: string) {
  return `ourchat.failed.${uid}`;
}

function loadFailed(uid: string): FailedSend[] {
  try {
    const raw = localStorage.getItem(failedKey(uid));
    return raw ? (JSON.parse(raw) as FailedSend[]) : [];
  } catch {
    return [];
  }
}

function errorText(err: unknown): string {
  const code = (err as { code?: string })?.code;
  if (code === "permission-denied") return "Not allowed by the server";
  if (code === "unavailable") return "Server unavailable";
  return "Couldn't send";
}

export function ChatProvider({ me, children }: { me: Me; children: ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedSend[]>(() => loadFailed(me.uid));

  useEffect(() => {
    try {
      if (failed.length) localStorage.setItem(failedKey(me.uid), JSON.stringify(failed));
      else localStorage.removeItem(failedKey(me.uid));
    } catch {
      /* storage full or blocked */
    }
  }, [failed, me.uid]);

  useEffect(() => {
    const q = query(collection(db, MESSAGES), orderBy("timestamp", "asc"));
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) =>
          normalizeMessage(d.id, d.data({ serverTimestamps: "estimate" }), d.metadata.hasPendingWrites),
        );
        setMessages(sortMessages(list));
        setError(null);
        // Wait for the server (not only the device cache) before claiming "no messages".
        if (!snap.metadata.fromCache || list.length > 0) setLoading(false);
      },
      (err) => {
        setError(err.code === "permission-denied" ? "This account can't read the chat." : "Can't reach the chat right now.");
        setLoading(false);
      },
    );
  }, []);

  const write = useCallback(
    (id: string, text: string, replyTo: ChatMessage | null) => {
      const data = buildTextMessage({ me, text, replyTo, timestamp: serverTimestamp() });
      // A client-chosen id makes retries idempotent: a message can't be doubled.
      setDoc(doc(db, MESSAGES, id), data).then(
        () => setFailed((f) => f.filter((x) => x.id !== id)),
        (err) =>
          setFailed((f) => [...f.filter((x) => x.id !== id), { id, text, replyTo, error: errorText(err) }]),
      );
    },
    [me],
  );

  const send = useCallback(
    (text: string, replyTo: ChatMessage | null = null) => {
      write(doc(collection(db, MESSAGES)).id, text, replyTo);
    },
    [write],
  );

  const retry = useCallback(
    (id: string) => {
      const f = failed.find((x) => x.id === id);
      if (f) write(f.id, f.text, f.replyTo);
    },
    [failed, write],
  );

  const discard = useCallback((id: string) => setFailed((f) => f.filter((x) => x.id !== id)), []);

  const setStar = useCallback(async (id: string, star: boolean) => {
    await updateDoc(doc(db, MESSAGES, id), { star });
  }, []);

  const setCaption = useCallback(async (id: string, caption: string) => {
    const clean = caption.trim().slice(0, 500);
    await updateDoc(doc(db, MESSAGES, id), { caption: clean || null });
  }, []);

  const markOpened = useCallback(async (id: string) => {
    await updateDoc(doc(db, MESSAGES, id), { openedAt: serverTimestamp() });
  }, []);

  const { uploads: allUploads, sendMedia, retryUpload, discardUpload } = useUploads(me);

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);

  // Once the message itself is in the list, its upload bubble steps aside.
  const uploads = useMemo(() => allUploads.filter((u) => !byId.has(u.item.id)), [allUploads, byId]);

  const value = useMemo(
    () => ({
      messages, byId, loading, error, failed, send, retry, discard, setStar, setCaption,
      uploads, sendMedia, retryUpload, discardUpload, markOpened,
    }),
    [messages, byId, loading, error, failed, send, retry, discard, setStar, setCaption, uploads, sendMedia, retryUpload, discardUpload, markOpened],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatValue {
  const v = useContext(ChatContext);
  if (!v) throw new Error("useChat must be used inside ChatProvider");
  return v;
}
