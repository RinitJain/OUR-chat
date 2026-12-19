/**
 * Password rules for OURchat.
 *
 * Chrome's "password found in a data breach" warning comes from Google
 * Password Checkup: the saved password showed up in a known breach somewhere,
 * or is weak or reused. The answer is a long, unique password per site. These
 * checks enforce that when a password is changed in the app, and
 * `breach.ts` checks it against known breaches before it is accepted.
 */

export const MIN_LENGTH = 12;
export const MAX_LENGTH = 128;

// A short list of the most common choices; the breach check catches the rest.
const COMMON = new Set([
  "password", "password1", "password123", "123456789012", "qwertyuiop", "iloveyou",
  "iloveyou123", "loveyou", "romeojuliet", "romeoandjuliet", "letmein", "welcome",
  "ourchat", "ourchat123", "sweetheart", "babygirl", "princess", "sunshine", "forever",
]);

export interface PasswordContext {
  email?: string | null;
  displayName?: string | null;
}

export interface PasswordCheck {
  ok: boolean;
  /** 0 (weak) to 4 (strong). */
  score: 0 | 1 | 2 | 3 | 4;
  issues: string[];
}

function hasSequence(pw: string): boolean {
  const s = pw.toLowerCase();
  const rows = ["abcdefghijklmnopqrstuvwxyz", "0123456789", "qwertyuiop", "asdfghjkl", "zxcvbnm"];
  for (const row of rows) {
    for (let i = 0; i + 6 <= row.length; i++) {
      const chunk = row.slice(i, i + 6);
      if (s.includes(chunk) || s.includes([...chunk].reverse().join(""))) return true;
    }
  }
  return false;
}

function personalTokens(ctx: PasswordContext): string[] {
  const out: string[] = [];
  const local = ctx.email?.split("@")[0];
  if (local) out.push(...local.toLowerCase().split(/[^a-z0-9]+/));
  if (ctx.displayName) out.push(...ctx.displayName.toLowerCase().split(/\s+/));
  return out.filter((t) => t.length >= 4);
}

export function checkPassword(pw: string, ctx: PasswordContext = {}): PasswordCheck {
  const issues: string[] = [];
  const lower = pw.toLowerCase();

  if (pw.length < MIN_LENGTH) issues.push(`Use at least ${MIN_LENGTH} characters.`);
  if (pw.length > MAX_LENGTH) issues.push(`Use at most ${MAX_LENGTH} characters.`);
  if (/^(.)\1+$/.test(pw)) issues.push("Don't repeat a single character.");
  if (COMMON.has(lower.replace(/[^a-z0-9]/g, ""))) issues.push("That's one of the most common passwords.");
  if (hasSequence(pw)) issues.push("Avoid runs like abcdef, 123456 or qwerty.");
  if (personalTokens(ctx).some((t) => lower.includes(t))) issues.push("Don't include your name or email.");

  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  const unique = new Set(pw).size;

  let score = 0;
  if (pw.length >= MIN_LENGTH) score++;
  if (pw.length >= 16) score++;
  if (classes >= 3) score++;
  if (pw.length >= 20 || (classes === 4 && unique >= 10)) score++;
  if (issues.length > 0) score = Math.min(score, 1);

  return { ok: issues.length === 0, score: score as PasswordCheck["score"], issues };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?-_";

/** A random 20-character password from the browser's secure random source. */
export function generatePassword(length = 20, random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  // Rejection sampling keeps every character equally likely.
  const limit = Math.floor(0x1_0000_0000 / ALPHABET.length) * ALPHABET.length;
  let out = "";
  while (out.length < length) {
    for (const v of random(length * 2)) {
      if (v < limit) out += ALPHABET[v % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  return out;
}
