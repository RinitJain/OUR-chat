import { describe, expect, it } from "vitest";
import { baseType, durationProblem, fitWithin, formatBytes, formatDuration, kindForType, MB, safeFileName, sizeProblem } from "./limits";

describe("media limits", () => {
  it("sorts files into photo, video and document", () => {
    expect(kindForType("image/jpeg")).toBe("image");
    expect(kindForType("video/quicktime")).toBe("video");
    expect(kindForType("application/pdf")).toBe("file");
    expect(kindForType("image/svg+xml")).toBe("file");
    expect(kindForType("")).toBe("file");
  });
  it("strips codecs from a type", () => {
    expect(baseType("video/webm;codecs=vp8,opus")).toBe("video/webm");
    expect(baseType("")).toBe("application/octet-stream");
  });
  it("enforces sizes and the 60 second limit", () => {
    expect(sizeProblem("video", 50 * MB)).toBeNull();
    expect(sizeProblem("video", 50 * MB + 1)).toMatch(/50 MB/);
    expect(sizeProblem("image", 26 * MB)).toMatch(/25 MB/);
    expect(sizeProblem("file", 0)).toMatch(/empty/);
    expect(durationProblem(60.2)).toBeNull();
    expect(durationProblem(61)).toMatch(/60 seconds/);
    expect(durationProblem(null)).toBeNull();
  });
  it("shrinks but never enlarges", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(300, 200, 1600)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(9000, 1, 480)).toEqual({ width: 480, height: 1 });
  });
  it("formats", () => {
    expect(formatBytes(1536 * 1024)).toBe("1.5 MB");
    expect(formatDuration(65)).toBe("1:05");
  });
  it("makes file names safe and keeps the extension", () => {
    expect(safeFileName("../../etc/passwd")).toBe(".._.._etc_passwd");
    expect(safeFileName("a\u202Efdp.exe")).toBe("afdp.exe");
    const long = safeFileName("x".repeat(300) + ".pdf");
    expect(long).toHaveLength(120);
    expect(long.endsWith(".pdf")).toBe(true);
    expect(() => encodeURIComponent(safeFileName("x" + "😀".repeat(200) + ".pdf"))).not.toThrow();
  });
});
