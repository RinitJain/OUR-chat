import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, Star, X } from "lucide-react";
import { useToast } from "../components/Toast";
import { useChat } from "../chat/ChatContext";
import { displayNameFromLabel, type ChatMessage } from "../lib/messages";
import { FullScreen, roundButton } from "./FullScreen";
import { SNAP_SECONDS } from "./limits";
import { useMediaUrl } from "./useMediaUrl";

/** Plays received snaps one after another. Each counts as opened only once it's really on screen. */
export function SnapViewer({ snaps, onClose }: { snaps: ChatMessage[]; onClose: () => void }) {
  // The list is fixed when the viewer opens; marking one as opened must not shift the rest.
  const [queue] = useState(snaps);
  const [index, setIndex] = useState(0);
  const snap = queue[index];
  const next = useCallback(() => {
    if (index + 1 < queue.length) setIndex(index + 1);
    else onClose();
  }, [index, queue.length, onClose]);
  if (!snap) return null;
  return (
    <FullScreen label="Snap" onClose={onClose}>
      <OneSnap key={snap.id} snap={snap} index={index} total={queue.length} onNext={next} onClose={onClose} />
    </FullScreen>
  );
}

function OneSnap({ snap, index, total, onNext, onClose }: { snap: ChatMessage; index: number; total: number; onNext: () => void; onClose: () => void }) {
  const { markOpened, setStar } = useChat();
  const toast = useToast();
  const { url, error, retry } = useMediaUrl(snap.media!.path);
  const [shown, setShown] = useState(false);
  const [broken, setBroken] = useState(false);
  const [kept, setKept] = useState(snap.starred);
  const [needsTap, setNeedsTap] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const isVideo = snap.kind === "video";
  const seconds = isVideo ? (snap.media!.durationSec ?? 0) : SNAP_SECONDS;

  const onShown = () => {
    if (shown) return;
    setShown(true);
    if (snap.openedAt == null) markOpened(snap.id).catch(() => toast("Couldn't mark the snap as opened.", "error"));
  };

  // Photos time out. Videos end on their own.
  useEffect(() => {
    if (!shown || isVideo) return;
    const t = window.setTimeout(onNext, SNAP_SECONDS * 1000);
    return () => window.clearTimeout(t);
  }, [shown, isVideo, onNext]);

  // Phones may refuse to start a video with sound until it's tapped.
  const play = () => {
    setNeedsTap(false);
    video.current?.play().catch((err: { name?: string }) => {
      if (err.name === "NotAllowedError") setNeedsTap(true);
    });
  };

  const playRef = useRef(play);
  useEffect(() => {
    playRef.current = play;
  });
  // Started from here, not from a load event: iPhones load nothing until play() is called.
  useEffect(() => {
    if (!url || !isVideo) return;
    playRef.current();
    const t = window.setTimeout(() => video.current?.paused && setNeedsTap(true), 2500);
    return () => window.clearTimeout(t);
  }, [url, isVideo]);

  const keep = async () => {
    setKept(true);
    try {
      await setStar(snap.id, true);
      toast("Saved to Memories ★");
    } catch {
      setKept(false);
      toast("Couldn't save it. Try again.", "error");
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center" onClick={() => shown && onNext()}>
      {error || broken ? (
        <div className="px-8 text-center text-sm text-white/75" onClick={(e) => e.stopPropagation()}>
          <p>{shown ? "The connection dropped while it was playing." : error === "gone" ? "This snap is no longer available." : broken ? "This browser can't show this snap. It hasn't been marked as opened." : "Couldn't load the snap. It hasn't been marked as opened."}</p>
          {error === "failed" && <button type="button" onClick={retry} className="mt-3 rounded-full bg-white/15 px-4 py-2 font-medium">Try again</button>}
        </div>
      ) : url && (isVideo ? (
        <video ref={video} src={url} playsInline preload="auto" onPlaying={onShown} onEnded={onNext} onError={() => setBroken(true)} className="h-full w-full object-contain" />
      ) : (
        <img src={url} alt="Snap" draggable={false} onLoad={onShown} onError={() => setBroken(true)} onContextMenu={(e) => e.preventDefault()} className="h-full w-full select-none object-contain" />
      ))}
      {!shown && !error && !broken && (needsTap ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); play(); }} className="absolute flex h-20 w-20 items-center justify-center rounded-full bg-white/20 backdrop-blur" aria-label="Play snap"><Play size={34} className="ml-1 fill-current" /></button>
      ) : <Loader2 className="absolute animate-spin text-white/60" />)}

      <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 pt-safe">
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className={`block h-full origin-left bg-white ${i < index ? "" : i === index && shown ? "snap-progress" : "scale-x-0"}`}
                style={i === index ? { animationDuration: `${seconds || SNAP_SECONDS}s` } : undefined}
              />
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate px-1 text-sm font-semibold">{displayNameFromLabel(snap.senderLabel) || "Snap"}</p>
          <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} className={roundButton} aria-label="Close"><X size={20} /></button>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 bg-gradient-to-t from-black/60 to-transparent px-5 pb-6 pt-12">
        {snap.text && <p className="max-w-md whitespace-pre-wrap break-words rounded-2xl bg-black/50 px-4 py-2 text-center text-[15px] backdrop-blur-sm">{snap.text}</p>}
        {shown && (
          <button type="button" disabled={kept} onClick={(e) => { e.stopPropagation(); void keep(); }} className="inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold backdrop-blur hover:bg-white/25 disabled:text-star">
            <Star size={16} className={kept ? "fill-current" : ""} /> {kept ? "Saved" : "Save to Memories"}
          </button>
        )}
        <div className="pb-safe" />
      </div>
    </div>
  );
}
