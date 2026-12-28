/** Turns a picked or captured file into what gets uploaded. Runs entirely on the device. */
import type { MediaKind } from "../lib/messages";
import {
  baseType, durationProblem, fitWithin, kindForType, MAX_IMAGE_SIDE, safeFileName, sizeProblem, THUMB_SIDE,
} from "./limits";

export interface PreparedMedia {
  kind: MediaKind;
  blob: Blob;
  thumb: Blob | null;
  contentType: string;
  name: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

/** A problem worth showing to the person as it is. */
export class MediaError extends Error {}

function draw(source: CanvasImageSource, width: number, height: number, type = "image/jpeg"): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image"))), type, 0.85),
  );
}

async function prepareImage(file: Blob, name: string, type: string): Promise<PreparedMedia> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const small = fitWithin(bitmap.width, bitmap.height, THUMB_SIDE);
    const thumb = await draw(bitmap, small.width, small.height);
    if (type === "image/gif") {
      // Redrawing would drop the animation.
      return { kind: "image", blob: file, thumb, contentType: type, name, width: bitmap.width, height: bitmap.height, durationSec: null };
    }
    // Always redrawn, even when small: it also strips location and camera details.
    const size = fitWithin(bitmap.width, bitmap.height, MAX_IMAGE_SIDE);
    const out = type === "image/png" && file.size < 1024 * 1024 ? "image/png" : "image/jpeg";
    const blob = await draw(bitmap, size.width, size.height, out);
    return { kind: "image", blob, thumb, contentType: out, name, ...size, durationSec: null };
  } finally {
    bitmap.close();
  }
}

function once(el: HTMLVideoElement, event: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error("timeout")), ms);
    const ok = () => finish();
    const bad = () => finish(new Error("unreadable"));
    const finish = (err?: Error) => {
      window.clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", bad);
      if (err) reject(err);
      else resolve();
    };
    el.addEventListener(event, ok);
    el.addEventListener("error", bad);
  });
}

async function prepareVideo(file: Blob, name: string, type: string, knownDuration: number | null): Promise<PreparedMedia> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    const meta = once(video, "loadedmetadata", 10_000);
    video.src = url;
    await meta;
    // Recordings made in the browser often report Infinity.
    const durationSec = Number.isFinite(video.duration) ? video.duration : knownDuration;
    // Our own recordings stop at 60 seconds but can measure slightly more.
    const tooLong = knownDuration == null ? durationProblem(durationSec) : null;
    if (tooLong) throw new MediaError(tooLong);

    let thumb: Blob | null = null;
    try {
      const seeked = once(video, "seeked", 5_000);
      video.currentTime = Math.min(0.1, (durationSec ?? 1) / 2);
      await seeked;
      const small = fitWithin(video.videoWidth, video.videoHeight, THUMB_SIDE);
      thumb = await draw(video, small.width, small.height);
    } catch {
      /* no poster; the video still sends */
    }
    return {
      kind: "video", blob: file, thumb, contentType: type, name,
      width: video.videoWidth || null, height: video.videoHeight || null, durationSec,
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * `fromCamera`: a private capture must never quietly turn into an ordinary
 * document, so it's sent as what it is or not at all.
 */
export async function prepareMedia(file: Blob, rawName: string, { knownDuration = null, fromCamera = false }: { knownDuration?: number | null; fromCamera?: boolean } = {}): Promise<PreparedMedia> {
  const type = baseType(file.type);
  const name = safeFileName(rawName);
  const kind = kindForType(type);
  const problem = sizeProblem(kind, file.size);
  if (problem) throw new MediaError(problem);

  const asDocument: PreparedMedia = {
    kind: "file", blob: file, thumb: null, contentType: type, name, width: null, height: null, durationSec: null,
  };
  if (kind === "file") return asDocument;
  try {
    return kind === "image" ? await prepareImage(file, name, type) : await prepareVideo(file, name, type, knownDuration);
  } catch (err) {
    if (err instanceof MediaError) throw err;
    if (fromCamera && kind === "video") return { ...asDocument, kind: "video", durationSec: knownDuration };
    if (fromCamera) throw new MediaError("This photo couldn't be read. Try taking it again.");
    // A format this browser can't open (HEIC in Chrome, some MOVs): send the original as a document.
    return asDocument;
  }
}
