import { useEffect, useRef, useState } from "react";
import { AlertCircle, Download, FileText, Loader2, Play, RotateCw } from "lucide-react";
import type { ChatMessage, MessageMedia } from "../lib/messages";
import { formatBytes, formatDuration } from "./limits";
import { useMediaUrl } from "./useMediaUrl";

/** True once the element has come near the screen; links are only fetched then. */
export function useNear<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "600px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near]);
  return { ref, near };
}

function Problem({ error, onRetry }: { error: "gone" | "failed"; onRetry: () => void }) {
  if (error === "gone") return <span className="flex items-center gap-1.5 text-xs"><AlertCircle size={14} /> No longer available</span>;
  return (
    <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); e.preventDefault(); onRetry(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); e.preventDefault(); onRetry(); } }} className="flex items-center gap-1.5 text-xs underline-offset-2 hover:underline">
      <RotateCw size={14} /> Couldn't load. Try again
    </span>
  );
}

/** The still picture for a photo or video: its small version when there is one. */
export function MediaStill({ msg, className = "", preferFull = false }: { msg: ChatMessage; className?: string; preferFull?: boolean }) {
  const media = msg.media!;
  const { ref, near } = useNear<HTMLDivElement>();
  const path = msg.kind === "image" ? (preferFull ? media.path : (media.thumbPath ?? media.path)) : media.thumbPath;
  const { url, error, retry } = useMediaUrl(near ? path : null);
  return (
    <div ref={ref} className={`relative flex items-center justify-center overflow-hidden bg-black/20 ${className}`}>
      {url ? <img src={url} alt={msg.text || (msg.kind === "video" ? "Video" : "Photo")} className="h-full w-full object-cover" draggable={false} />
        : error ? <Problem error={error} onRetry={retry} />
        : path ? <Loader2 size={18} className="animate-spin opacity-60" /> : null}
      {msg.kind === "video" && (
        <>
          <span className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm"><Play size={22} className="ml-0.5 fill-current" /></span>
          {media.durationSec != null && <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-1.5 py-0.5 text-[11px] font-medium text-white">{formatDuration(media.durationSec)}</span>}
        </>
      )}
    </div>
  );
}

/** Reserves the right space before the picture loads, so the chat doesn't jump. */
export function mediaBox(media: MessageMedia): { width: string; aspectRatio: string } {
  const w = media.width || 4;
  const h = media.height || 3;
  const ratio = Math.min(1.9, Math.max(0.66, w / h));
  return { width: ratio < 1 ? "min(58vw, 240px)" : "min(70vw, 320px)", aspectRatio: String(ratio) };
}

export function FileCard({ media }: { media: MessageMedia }) {
  const { ref, near } = useNear<HTMLDivElement>();
  const { url, error, retry } = useMediaUrl(near ? media.path : null);
  const body = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/15"><FileText size={20} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{media.name}</span>
        {error ? <Problem error={error} onRetry={retry} /> : <span className="block text-xs opacity-75">{formatBytes(media.sizeBytes)}</span>}
      </span>
      {url ? <Download size={18} className="shrink-0 opacity-80" /> : !error && <Loader2 size={16} className="shrink-0 animate-spin opacity-60" />}
    </>
  );
  const cls = "flex w-[min(66vw,280px)] items-center gap-3 text-left";
  return (
    <div ref={ref}>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className={cls} onClick={(e) => e.stopPropagation()} aria-label={`Download ${media.name}`}>{body}</a>
      ) : <div className={cls}>{body}</div>}
    </div>
  );
}
