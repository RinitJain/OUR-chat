import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, SwitchCamera, X } from "lucide-react";
import { FullScreen, roundButton } from "./FullScreen";
import { baseType, formatDuration, MAX_VIDEO_SECONDS } from "./limits";
import type { Picked } from "./SendSheet";

const HOLD_MS = 300;
/** MP4 first: every phone plays it. */
const RECORDING_TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];

function recordingType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return RECORDING_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Snap camera: tap for a photo, hold for a video. Nothing leaves the device from here. */
export function CameraView({ onCapture, onClose }: { onCapture: (p: Picked) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const holdTimer = useRef(0);
  const pressed = useRef(false);
  const startedAt = useRef(0);
  const discard = useRef(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [status, setStatus] = useState<"starting" | "ready" | "blocked">("starting");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    let live = true;
    const start = async () => {
      setStatus("starting");
      const wanted = { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } };
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera API");
        const s = await navigator.mediaDevices
          .getUserMedia({ video: wanted, audio: true })
          // No microphone, or it was refused: photos and silent video still work.
          .catch(() => navigator.mediaDevices.getUserMedia({ video: wanted }));
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        if (live) setStatus("ready");
      } catch {
        if (live) setStatus("blocked");
      }
    };
    void start();
    return () => {
      live = false;
      window.clearTimeout(holdTimer.current);
      if (recorder.current?.state === "recording") {
        discard.current = true;
        recorder.current.stop();
      }
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  const photo = useCallback(() => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d")!;
    if (facing === "user") {
      // Matches the mirrored preview, so the photo is what you saw.
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0);
    canvas.toBlob((b) => b && onCapture({ file: b, name: `snap-${Date.now()}.jpg` }), "image/jpeg", 0.92);
  }, [facing, onCapture]);

  const stopRecording = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const startRecording = useCallback(() => {
    const type = recordingType();
    if (!stream.current || !type) return photo();
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream.current, { mimeType: type, videoBitsPerSecond: 2_500_000 });
    recorder.current = rec;
    discard.current = false;
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      setRecording(false);
      if (discard.current || !chunks.length) return;
      const clean = baseType(rec.mimeType || type);
      onCapture({
        file: new Blob(chunks, { type: clean }),
        name: `snap-${Date.now()}.${clean === "video/mp4" ? "mp4" : "webm"}`,
        durationSec: Math.min(MAX_VIDEO_SECONDS, (Date.now() - startedAt.current) / 1000),
      });
    };
    startedAt.current = Date.now();
    rec.start(500);
    setElapsed(0);
    setRecording(true);
  }, [onCapture, photo]);

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= MAX_VIDEO_SECONDS) stopRecording();
    }, 200);
    return () => window.clearInterval(t);
  }, [recording, stopRecording]);

  const press = () => {
    if (status !== "ready" || pressed.current) return;
    pressed.current = true;
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = 0;
      startRecording();
    }, HOLD_MS);
  };
  const release = (cancelled = false) => {
    if (!pressed.current) return;
    pressed.current = false;
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = 0;
      if (!cancelled) photo();
    } else {
      stopRecording();
    }
  };

  return (
    <FullScreen label="Camera" onClose={onClose}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <video ref={video} muted playsInline autoPlay className={`h-full w-full object-cover ${facing === "user" ? "-scale-x-100" : ""} ${status === "ready" ? "" : "opacity-0"}`} />
        {status === "starting" && <Loader2 className="absolute animate-spin text-white/60" />}
        {status === "blocked" && (
          <div className="absolute px-8 text-center">
            <Camera size={36} className="mx-auto text-white/60" />
            <p className="mt-3 font-medium">Can't use the camera here</p>
            <p className="mt-1 text-sm text-white/65">Allow camera access for this site in your browser settings, or take one with your phone's camera app.</p>
            <label className="bg-accent-gradient mt-5 inline-block cursor-pointer rounded-full px-5 py-2.5 text-sm font-semibold text-on-accent focus-within:ring-2 focus-within:ring-white">
              Open camera app
              <input type="file" accept="image/*,video/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onCapture({ file: f, name: f.name }); }} />
            </label>
          </div>
        )}

        <div className="absolute inset-x-0 top-0 px-3 pt-safe">
          <div className="flex items-center justify-between pt-3">
            <button type="button" onClick={onClose} className={roundButton} aria-label="Close camera"><X size={20} /></button>
            {recording && <span className="rounded-full bg-rose-600 px-3 py-1 text-sm font-semibold tabular-nums" role="status">{formatDuration(elapsed)}</span>}
            <button type="button" disabled={recording || status !== "ready"} onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))} className={roundButton} aria-label="Switch camera"><SwitchCamera size={20} /></button>
          </div>
        </div>

        {status === "ready" && (
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-black/60 to-transparent pb-8 pt-16">
            <button
              type="button"
              aria-label={recording ? "Release to stop" : "Take photo, or hold for video"}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(); }}
              onPointerUp={() => release()}
              onPointerCancel={() => release(true)}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); press(); } }}
              onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && release()}
              className={`h-[78px] w-[78px] touch-none select-none rounded-full border-[5px] border-white transition ${recording ? "scale-110 bg-rose-600" : "bg-white/25 active:scale-95"}`}
            />
            <p className="text-xs text-white/75">{recording ? "Release to stop" : "Tap for a photo, hold for a video"}</p>
            <div className="pb-safe" />
          </div>
        )}
      </div>
    </FullScreen>
  );
}
