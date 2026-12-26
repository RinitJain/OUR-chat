/** Sending limits and pure helpers for media. The Storage rules enforce the same ceiling. */
import type { MediaKind } from "../lib/messages";

export const MB = 1024 * 1024;
export const MAX_IMAGE_INPUT = 25 * MB;
export const MAX_VIDEO = 50 * MB;
export const MAX_FILE = 50 * MB;
export const MAX_VIDEO_SECONDS = 60;
export const MAX_IMAGE_SIDE = 1600;
export const THUMB_SIDE = 480;
export const MAX_PER_SEND = 10;
/** How long a photo snap stays on screen. */
export const SNAP_SECONDS = 10;

/** What a picked file is sent as. SVG and anything unusual goes as a plain document. */
export function kindForType(type: string): MediaKind {
  if (type.startsWith("image/") && type !== "image/svg+xml") return "image";
  if (type.startsWith("video/")) return "video";
  return "file";
}

/** "video/webm;codecs=vp9,opus" -> "video/webm" */
export function baseType(type: string): string {
  return type.split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
}

export function sizeProblem(kind: MediaKind, bytes: number): string | null {
  if (bytes <= 0) return "This file is empty.";
  if (kind === "image" && bytes > MAX_IMAGE_INPUT) return "Photos can be up to 25 MB.";
  if (kind === "video" && bytes > MAX_VIDEO) return "Videos can be up to 50 MB.";
  if (kind === "file" && bytes > MAX_FILE) return "Documents can be up to 50 MB.";
  return null;
}

export function durationProblem(seconds: number | null): string | null {
  // Half a second of slack: a 60 second recording often measures 60.2.
  return seconds != null && seconds > MAX_VIDEO_SECONDS + 0.5 ? "Videos can be up to 60 seconds." : null;
}

export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A display name without path parts or control characters, at most 120 long with its extension kept. */
export function safeFileName(name: string): string {
  const clean = name.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "").replace(/[\\/]/g, "_").trim() || "file";
  // Counted in whole characters, so an emoji is never cut in half.
  const chars = Array.from(clean);
  if (chars.length <= 120) return clean;
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 && clean.length - dot <= 12 ? clean.slice(dot) : "";
  return chars.slice(0, 120 - Array.from(ext).length).join("") + ext;
}
