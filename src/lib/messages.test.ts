import { describe, expect, it } from "vitest";
import {
  buildTextMessage, displayNameFromLabel, isMine, MAX_TEXT_LENGTH, normalizeMessage,
  partnerName, sortMessages, toMillis, type Me,
} from "./messages";

const romeo: Me = { uid: "uid-romeo", displayName: null, email: "romeo@example.com" };
const juliet: Me = { uid: "uid-juliet", displayName: "Juliet", email: "juliet@example.com" };

describe("normalizeMessage", () => {
  it("reads the old app's live shape (sender + text, replyTo is an id)", () => {
    const m = normalizeMessage("m1", {
      sender: "romeo@example.com", text: "hi", replyTo: "AbCdEfGhIjKlMnOpQrSt",
      timestamp: { seconds: 1700000000, nanoseconds: 500_000_000 }, star: true,
    });
    expect(m).toMatchObject({
      text: "hi", senderLabel: "romeo@example.com", senderUid: null, starred: true,
      replyToId: "AbCdEfGhIjKlMnOpQrSt", replyPreview: null, createdAt: 1700000000500, kind: "text",
    });
  });

  it("reads the old hook shape (senderId + content, replyTo is quoted text)", () => {
    const m = normalizeMessage("m2", {
      senderId: "uid-juliet", content: "yes", type: "text", read: false,
      replyTo: "are you coming?", timestamp: 1700000000000, star: false,
    });
    expect(m).toMatchObject({
      text: "yes", senderUid: "uid-juliet", starred: false, replyToId: null,
      replyPreview: { text: "are you coming?", sender: "" },
    });
  });

  it("treats a missing timestamp (pending server write) as null and missing star as false", () => {
    const m = normalizeMessage("m3", { sender: "x", text: "t", timestamp: null }, true);
    expect(m.createdAt).toBeNull();
    expect(m.starred).toBe(false);
    expect(m.pending).toBe(true);
  });

  it("only treats star === true as starred", () => {
    expect(normalizeMessage("a", { text: "t", star: "true" }).starred).toBe(false);
    expect(normalizeMessage("b", { text: "t", star: 1 }).starred).toBe(false);
  });

  it("never throws on junk", () => {
    expect(() => normalizeMessage("j", { text: 5, sender: {}, replyTo: 3, replyPreview: "x" })).not.toThrow();
    expect(normalizeMessage("j", {}).text).toBe("");
  });
});

describe("toMillis", () => {
  it("handles Timestamp-like, Date, numbers and nonsense", () => {
    expect(toMillis({ toMillis: () => 42 })).toBe(42);
    expect(toMillis(new Date(7))).toBe(7);
    expect(toMillis(9)).toBe(9);
    expect(toMillis("9")).toBeNull();
    expect(toMillis(undefined)).toBeNull();
  });
});

describe("buildTextMessage", () => {
  const TS = { sentinel: "serverTimestamp" };

  it("writes every field the old app reads, with the old meaning", () => {
    const doc = buildTextMessage({ me: romeo, text: "  hello  ", timestamp: TS });
    expect(doc).toEqual({
      sender: "romeo@example.com", text: "hello", replyTo: null, timestamp: TS, star: false,
      senderUid: "uid-romeo", type: "text", schemaVersion: 2,
    });
  });

  it("uses displayName as sender when set, like the old app", () => {
    expect(buildTextMessage({ me: juliet, text: "x", timestamp: TS }).sender).toBe("Juliet");
  });

  it("stores the reply target id (old meaning) plus a preview", () => {
    const target = normalizeMessage("AbCdEfGhIjKlMnOpQrSt", { sender: "Juliet", text: "wherefore art thou" });
    const doc = buildTextMessage({ me: romeo, text: "here", replyTo: target, timestamp: TS });
    expect(doc.replyTo).toBe("AbCdEfGhIjKlMnOpQrSt");
    expect(doc.replyPreview).toEqual({ text: "wherefore art thou", sender: "Juliet" });
  });

  it("round-trips through normalizeMessage", () => {
    const doc = buildTextMessage({ me: romeo, text: "round", timestamp: 1000 });
    const m = normalizeMessage("id", doc);
    expect(m).toMatchObject({ text: "round", senderUid: "uid-romeo", createdAt: 1000, starred: false });
    expect(isMine(m, romeo)).toBe(true);
    expect(isMine(m, juliet)).toBe(false);
  });

  it("rejects empty and over-long messages", () => {
    expect(() => buildTextMessage({ me: romeo, text: "   ", timestamp: TS })).toThrow();
    expect(() => buildTextMessage({ me: romeo, text: "a".repeat(MAX_TEXT_LENGTH + 1), timestamp: TS })).toThrow();
  });

  it("strips control characters but keeps newlines", () => {
    expect(buildTextMessage({ me: romeo, text: "a\u0000b\nc", timestamp: TS }).text).toBe("ab\nc");
  });
});

describe("isMine", () => {
  it("falls back to the old label comparison when there is no uid", () => {
    const old = normalizeMessage("o", { sender: "romeo@example.com", text: "t" });
    expect(isMine(old, romeo)).toBe(true);
    expect(isMine(old, juliet)).toBe(false);
  });
  it("prefers uid over label", () => {
    const m = normalizeMessage("o", { sender: "romeo@example.com", senderUid: "uid-juliet", text: "t" });
    expect(isMine(m, romeo)).toBe(false);
  });
});

describe("helpers", () => {
  it("sorts by time with pending writes last in arrival order", () => {
    const list = [
      normalizeMessage("p1", { text: "p1", timestamp: null }, true),
      normalizeMessage("b", { text: "b", timestamp: 2 }),
      normalizeMessage("a", { text: "a", timestamp: 1 }),
      normalizeMessage("p2", { text: "p2", timestamp: null }, true),
    ];
    expect(sortMessages(list).map((m) => m.id)).toEqual(["a", "b", "p1", "p2"]);
  });

  it("derives names", () => {
    expect(displayNameFromLabel("juliet.capulet@example.com")).toBe("Juliet Capulet");
    expect(displayNameFromLabel("Romeo")).toBe("Romeo");
    const msgs = [normalizeMessage("1", { sender: "juliet@example.com", text: "x", timestamp: 1 })];
    expect(partnerName(msgs, romeo)).toBe("Juliet");
    expect(partnerName([], romeo)).toBeNull();
  });
});
