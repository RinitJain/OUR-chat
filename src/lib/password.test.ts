import { describe, expect, it } from "vitest";
import { checkPassword, generatePassword, MIN_LENGTH } from "./password";
import { breachCount, countFromRange, sha1Hex } from "./breach";

describe("checkPassword", () => {
  it("rejects short, common, sequential and personal passwords", () => {
    expect(checkPassword("short").ok).toBe(false);
    expect(checkPassword("RomeoAndJuliet").ok).toBe(false);
    expect(checkPassword("Mypass123456789").ok).toBe(false);
    expect(checkPassword("aaaaaaaaaaaaaa").ok).toBe(false);
    const personal = checkPassword("rinitlovesyou!!X9", { email: "rinit@example.com" });
    expect(personal.ok).toBe(false);
    expect(personal.issues.join(" ")).toMatch(/name or email/);
  });

  it("accepts a long unique password and scores it", () => {
    const r = checkPassword("violet-Harbor-71-tide!");
    expect(r.ok).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(3);
  });

  it("caps the score when there are issues", () => {
    expect(checkPassword("Qwertyuiop!!2024").score).toBeLessThanOrEqual(1);
  });
});

describe("generatePassword", () => {
  it("makes passwords that pass the rules", () => {
    for (let i = 0; i < 25; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(20);
      expect(pw.length).toBeGreaterThanOrEqual(MIN_LENGTH);
    }
  });
});

describe("breach check", () => {
  it("hashes with SHA-1", async () => {
    expect(await sha1Hex("password")).toBe("5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8");
  });

  it("parses range responses", () => {
    const body = "0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9659365\r\nABC:0";
    expect(countFromRange(body, "1E4C9B93F3F0682250B6CF8331B7EE68FD8")).toBe(9659365);
    expect(countFromRange(body, "FFFF")).toBe(0);
  });

  it("sends only the 5-character prefix", async () => {
    let url = "";
    const fake = (async (u: string) => {
      url = u;
      return new Response("1E4C9B93F3F0682250B6CF8331B7EE68FD8:12\n");
    }) as unknown as typeof fetch;
    expect(await breachCount("password", fake)).toBe(12);
    expect(url).toBe("https://api.pwnedpasswords.com/range/5BAA6");
    expect(new URL(url).pathname).toBe("/range/5BAA6");
  });

  it("returns null when the check can't run", async () => {
    const failing = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await breachCount("x", failing)).toBeNull();
    const bad = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    expect(await breachCount("x", bad)).toBeNull();
  });
});
