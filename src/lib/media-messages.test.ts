import { describe, expect, it } from "vitest";
import { buildMediaMessage, normalizeMessage, SNAP_LABEL, snapState, summaryOf, type Me, type MessageMedia } from "./messages";

const me: Me = { uid: "u1", displayName: null, email: "romeo@test.dev" };
const media = (id: string): MessageMedia => ({
  path: `media/${id}/a.jpg`, thumbPath: `media/${id}/b.jpg`, contentType: "image/jpeg", name: "beach.jpg",
  sizeBytes: 100, width: 10, height: 10, durationSec: null,
});
const build = (over = {}) => buildMediaMessage({ me, kind: "image", media: media("m1"), note: "", snap: false, replyTo: null, timestamp: 1000, ...over });

describe("media messages", () => {
  it("still write everything the old app reads", () => {
    expect(build()).toMatchObject({ sender: "romeo@test.dev", text: "📷 Photo", replyTo: null, timestamp: 1000, star: false, type: "image" });
    expect(build()).not.toHaveProperty("snap");
  });
  it("round-trip, hiding the placeholder text but keeping a real note", () => {
    const plain = normalizeMessage("m1", build());
    expect(plain.kind).toBe("image");
    expect(plain.text).toBe("");
    expect(plain.media).toEqual(media("m1"));
    expect(normalizeMessage("m1", build({ note: "us!" })).text).toBe("us!");
  });
  it("never mark a document as a snap", () => {
    expect(build({ kind: "file", snap: true })).not.toHaveProperty("snap");
  });
  it("don't reveal a snap's note in previews", () => {
    const m = normalizeMessage("m1", build({ snap: true, note: "secret" }));
    expect(summaryOf(m)).toBe(SNAP_LABEL);
  });
  it("follow the snap life cycle", () => {
    const m = normalizeMessage("m1", build({ snap: true }));
    expect(snapState(m, false)).toBe("ready");
    expect(snapState(m, true)).toBe("sent");
    expect(snapState({ ...m, openedAt: 5 }, false)).toBe("opened");
    expect(snapState({ ...m, openedAt: 5, starred: true }, false)).toBe("kept");
  });
  it("ignore media that points outside its own folder, or is malformed", () => {
    for (const bad of [{ ...media("other") }, { path: 5 }, "x", null]) {
      const m = normalizeMessage("m1", { ...build(), media: bad });
      expect(m.kind).toBe("text");
      expect(m.media).toBeNull();
      expect(m.text).toBe("📷 Photo");
    }
  });
  it("leave an ordinary text that equals a label alone", () => {
    expect(normalizeMessage("m1", { sender: "x", text: "📷 Photo", timestamp: 1, star: true }).text).toBe("📷 Photo");
  });
});
