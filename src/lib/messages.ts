/**
 * The message model.
 *
 * The `messages` collection has been written by two shapes of the old app:
 *   A (routed, live):   { sender, text, replyTo: <messageId>|null, timestamp, star }
 *   B (unused hook):    { senderId: <uid>, content, type, read, replyTo: <text>|null, timestamp, star }
 *
 * The new app reads both, and writes shape A plus extra fields, so the old app
 * keeps showing new messages correctly. Nothing is ever renamed or removed.
 */

export const MAX_TEXT_LENGTH = 4000;
export const SCHEMA_VERSION = 2;

export type MediaKind = "image" | "video" | "file";
export type MessageKind = "text" | MediaKind;

/** A file in Firebase Storage, always under media/{messageId}/. */
export interface MessageMedia {
  path: string;
  thumbPath: string | null;
  contentType: string;
  name: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface ReplyPreview {
  text: string;
  sender: string;
}

export interface ChatMessage {
  id: string;
  text: string;
  /** Display label of the sender: the old app's `sender` (display name or email). */
  senderLabel: string;
  /** Firebase uid of the sender, when known (new messages and shape B). */
  senderUid: string | null;
  /** Server time in ms; null while the write is still pending. */
  createdAt: number | null;
  starred: boolean;
  /** Id of the message replied to (shape A and new messages). */
  replyToId: string | null;
  /** Quoted text kept with the reply, so it still shows if the original is gone. */
  replyPreview: ReplyPreview | null;
  kind: MessageKind;
  media: MessageMedia | null;
  /** View-once photo or video. */
  snap: boolean;
  /** When the other person opened a snap. */
  openedAt: number | null;
  caption: string | null;
  /** True while the write has not reached the server yet. */
  pending: boolean;
}

export interface Me {
  uid: string;
  displayName: string | null;
  email: string | null;
}

type Raw = Record<string, unknown>;

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** Firestore Timestamp, a {seconds} object, a Date or a number of ms. */
export function toMillis(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "object") {
    const o = v as { toMillis?: () => number; seconds?: unknown; nanoseconds?: unknown };
    if (typeof o.toMillis === "function") return o.toMillis();
    if (typeof o.seconds === "number") {
      const nanos = typeof o.nanoseconds === "number" ? o.nanoseconds : 0;
      return o.seconds * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return null;
}

// Firestore auto-ids are 20 characters from this alphabet.
const AUTO_ID = /^[A-Za-z0-9]{20}$/;

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function normalizeMedia(id: string, raw: unknown): MessageMedia | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Raw;
  const path = asString(m.path);
  if (!path?.startsWith(`media/${id}/`)) return null;
  const thumb = asString(m.thumbPath);
  return {
    path,
    thumbPath: thumb?.startsWith(`media/${id}/`) ? thumb : null,
    contentType: asString(m.contentType) ?? "application/octet-stream",
    name: asString(m.name) ?? "file",
    sizeBytes: asNumber(m.sizeBytes) ?? 0,
    width: asNumber(m.width),
    height: asNumber(m.height),
    durationSec: asNumber(m.durationSec),
  };
}

/** The text stored when a media message has no note, so the old app shows something sensible. */
const LABELS: Record<MediaKind, string> = { image: "📷 Photo", video: "🎥 Video", file: "📄 Document" };
export const SNAP_LABEL = "👻 Snap";
const MEDIA_LABELS = new Set([...Object.values(LABELS), SNAP_LABEL]);

/** One line describing a message, for replies and previews. Never reveals a snap's note. */
export function summaryOf(m: ChatMessage): string {
  if (m.snap) return SNAP_LABEL;
  if (m.text) return m.text;
  if (m.kind === "file") return `📄 ${m.media?.name ?? "Document"}`;
  return m.kind === "text" ? "" : LABELS[m.kind];
}

/**
 * Who may look at a snap: the receiver once, and both of you once it's starred.
 * The sender has already seen it, so for them it is only "Delivered" or "Opened".
 */
export function snapState(m: ChatMessage, mine: boolean): "ready" | "sent" | "opened" | "kept" {
  if (m.starred) return "kept";
  if (m.openedAt != null) return "opened";
  return mine ? "sent" : "ready";
}

export function normalizeMessage(id: string, data: Raw, pending = false): ChatMessage {
  const text = asString(data.text) ?? asString(data.content) ?? "";
  const senderUid = asString(data.senderUid) ?? asString(data.senderId);
  const senderLabel = asString(data.sender) ?? asString(data.senderName) ?? "";

  const rawReply = asString(data.replyTo);
  let replyToId: string | null = null;
  let replyPreview: ReplyPreview | null = null;

  const preview = data.replyPreview as Raw | undefined;
  if (preview && typeof preview === "object" && typeof preview.text === "string") {
    replyPreview = { text: preview.text, sender: asString(preview.sender) ?? "" };
  }
  if (rawReply) {
    // Shape A stored an id; shape B stored the quoted text itself.
    if (AUTO_ID.test(rawReply) || "text" in data) replyToId = rawReply;
    else if (!replyPreview) replyPreview = { text: rawReply, sender: "" };
  }

  const type = asString(data.type);
  const media = normalizeMedia(id, data.media);
  const kind: MessageKind = media && (type === "image" || type === "video" || type === "file") ? type : "text";

  return {
    id,
    text: kind !== "text" && MEDIA_LABELS.has(text) ? "" : text,
    senderLabel,
    senderUid,
    createdAt: toMillis(data.timestamp),
    starred: data.star === true,
    replyToId,
    replyPreview,
    kind,
    media,
    snap: media != null && data.snap === true && kind !== "file",
    openedAt: toMillis(data.openedAt),
    caption: asString(data.caption),
    pending,
  };
}

/** The label the old app writes and compares against for "is this mine". */
export function senderLabelFor(me: Me): string {
  return me.displayName || me.email || "";
}

export function isMine(msg: ChatMessage, me: Me): boolean {
  if (msg.senderUid) return msg.senderUid === me.uid;
  const label = senderLabelFor(me);
  return label !== "" && msg.senderLabel === label;
}

/** A friendly name from a label that may be an email address. */
export function displayNameFromLabel(label: string): string {
  const base = label.includes("@") ? label.split("@")[0]! : label;
  const cleaned = base.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function cleanText(input: string): string {
  // Keep inner newlines, drop surrounding whitespace and stray control chars.
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export interface NewMessageInput {
  me: Me;
  text: string;
  replyTo?: ChatMessage | null;
  /** serverTimestamp() in the app; injected so this stays pure and testable. */
  timestamp: unknown;
}

/**
 * The document written for a new text message.
 * `sender`, `text`, `replyTo`, `timestamp` and `star` are what the old app
 * reads, with exactly the old meaning. The rest is additive.
 */
export function buildTextMessage({ me, text, replyTo, timestamp }: NewMessageInput): Raw {
  const body = cleanText(text);
  if (!body) throw new Error("Message is empty");
  if (body.length > MAX_TEXT_LENGTH) throw new Error(`Message is longer than ${MAX_TEXT_LENGTH} characters`);

  const doc: Raw = {
    sender: senderLabelFor(me),
    text: body,
    replyTo: replyTo ? replyTo.id : null,
    timestamp,
    star: false,
    senderUid: me.uid,
    type: "text",
    schemaVersion: SCHEMA_VERSION,
  };
  if (replyTo) doc.replyPreview = replyPreviewOf(replyTo);
  return doc;
}

export function replyPreviewOf(m: ChatMessage): ReplyPreview {
  return { text: summaryOf(m).slice(0, 280), sender: m.senderLabel };
}

export interface NewMediaInput {
  me: Me;
  kind: MediaKind;
  media: MessageMedia;
  note: string;
  snap: boolean;
  replyTo: { id: string; preview: ReplyPreview } | null;
  timestamp: unknown;
}

/** Same shape as a text message, plus `media` and, for view-once, `snap`. */
export function buildMediaMessage({ me, kind, media, note, snap, replyTo, timestamp }: NewMediaInput): Raw {
  const isSnap = snap && kind !== "file";
  const doc: Raw = {
    sender: senderLabelFor(me),
    text: cleanText(note).slice(0, MAX_TEXT_LENGTH) || (isSnap ? SNAP_LABEL : LABELS[kind]),
    replyTo: replyTo?.id ?? null,
    timestamp,
    star: false,
    senderUid: me.uid,
    type: kind,
    schemaVersion: SCHEMA_VERSION,
    media: { ...media },
  };
  if (isSnap) doc.snap = true;
  if (replyTo) doc.replyPreview = replyTo.preview;
  return doc;
}

/** Sort by server time; pending writes (no time yet) go last, in arrival order. */
export function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => {
      const ta = a.m.createdAt ?? Number.POSITIVE_INFINITY;
      const tb = b.m.createdAt ?? Number.POSITIVE_INFINITY;
      return ta === tb ? a.i - b.i : ta - tb;
    })
    .map(({ m }) => m);
}

/** The other person's name, taken from their most recent message. */
export function partnerName(messages: ChatMessage[], me: Me): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (!isMine(m, me) && m.senderLabel) return displayNameFromLabel(m.senderLabel);
  }
  return null;
}
