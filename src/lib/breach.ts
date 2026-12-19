/**
 * Checks a password against the Have I Been Pwned breach corpus using
 * k-anonymity: only the first 5 hex characters of its SHA-1 hash leave the
 * browser, never the password or its full hash.
 * https://haveibeenpwned.com/API/v3#PwnedPasswords
 */

export const RANGE_URL = "https://api.pwnedpasswords.com/range/";

export async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Parse a range response ("SUFFIX:COUNT" per line) and return the count for `suffix`. */
export function countFromRange(body: string, suffix: string): number {
  for (const line of body.split(/\r?\n/)) {
    const [s, c] = line.trim().split(":");
    if (s && c && s.toUpperCase() === suffix) return Number.parseInt(c, 10) || 0;
  }
  return 0;
}

/**
 * How many times the password appears in known breaches.
 * Returns null if the check couldn't run (offline, blocked): the caller
 * decides; OURchat then still applies the local rules.
 */
export async function breachCount(password: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const res = await fetchImpl(RANGE_URL + prefix, {
      headers: { "Add-Padding": "true" },
      referrerPolicy: "no-referrer",
      credentials: "omit",
    });
    if (!res.ok) return null;
    return countFromRange(await res.text(), suffix);
  } catch {
    return null;
  }
}
