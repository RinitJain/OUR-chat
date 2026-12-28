import { describe, expect, it } from "vitest";
import { formatTimeLeft, HOUR, isDisappearingSoon, isPastLifetime, timeLeft } from "./expiry";

const now = 1_700_000_000_000;

describe("expiry", () => {
  it("starred messages never expire", () => {
    const m = { createdAt: now - 100 * HOUR, starred: true };
    expect(timeLeft(m, now)).toBeNull();
    expect(isPastLifetime(m, now)).toBe(false);
    expect(isDisappearingSoon(m, now)).toBe(false);
  });

  it("pending messages have no timer yet", () => {
    expect(timeLeft({ createdAt: null, starred: false }, now)).toBeNull();
  });

  it("counts down from 24 hours", () => {
    expect(timeLeft({ createdAt: now - HOUR, starred: false }, now)).toBe(23 * HOUR);
    expect(isDisappearingSoon({ createdAt: now - 19 * HOUR, starred: false }, now)).toBe(true);
    expect(isDisappearingSoon({ createdAt: now - 17 * HOUR, starred: false }, now)).toBe(false);
    expect(isPastLifetime({ createdAt: now - 24 * HOUR, starred: false }, now)).toBe(true);
  });

  it("formats", () => {
    expect(formatTimeLeft(23.5 * HOUR)).toBe("23h");
    expect(formatTimeLeft(45 * 60000)).toBe("45m");
    expect(formatTimeLeft(10_000)).toBe("<1m");
    expect(formatTimeLeft(-1)).toBe("going soon");
  });
});
