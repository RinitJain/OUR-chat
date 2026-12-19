/**
 * The 24-hour rule, as the server cleanup applies it:
 * every 6 hours it deletes messages that are not starred and older than 24 hours.
 * Only the server ever deletes. The app just shows how long a message has left.
 */

export const HOUR = 60 * 60 * 1000;
export const LIFETIME = 24 * HOUR;
export const CLEANUP_EVERY = 6 * HOUR;
/** Below this, the timer turns urgent and the message shows in "Disappearing soon". */
export const SOON = 6 * HOUR;

export interface Expirable {
  createdAt: number | null;
  starred: boolean;
}

/** Ms until the message passes 24 hours. Null if starred or not yet timestamped. */
export function timeLeft(m: Expirable, now: number): number | null {
  if (m.starred || m.createdAt == null) return null;
  return m.createdAt + LIFETIME - now;
}

/** True when the next cleanup run is allowed to delete it. */
export function isPastLifetime(m: Expirable, now: number): boolean {
  const left = timeLeft(m, now);
  return left != null && left <= 0;
}

export function isDisappearingSoon(m: Expirable, now: number): boolean {
  const left = timeLeft(m, now);
  return left != null && left < SOON;
}

export function formatTimeLeft(ms: number): string {
  if (ms <= 0) return "going soon";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "<1m";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  return `${hours}h`;
}
