import { useState } from "react";
import { Download, Loader2, Star, X } from "lucide-react";
import { displayNameFromLabel, type ChatMessage } from "../lib/messages";
import { FullScreen, roundButton } from "./FullScreen";
import { useMediaUrl } from "./useMediaUrl";

/** Full-screen photo or video from the chat or Memories. */
export function Viewer({ msg, mine, onClose, onToggleStar }: { msg: ChatMessage; mine: boolean; onClose: () => void; onToggleStar: () => void }) {
  const { url, error, retry } = useMediaUrl(msg.media!.path);
  const [broken, setBroken] = useState(false);
  const when = msg.createdAt == null ? "" : new Date(msg.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <FullScreen label={msg.kind === "video" ? "Video" : "Photo"} onClose={onClose}>
      <div className="flex items-center gap-2 px-3 pb-2 pt-safe">
        <div className="flex w-full items-center gap-2 pt-3">
          <button type="button" onClick={onClose} className={roundButton} aria-label="Close"><X size={20} /></button>
          <div className="min-w-0 flex-1 px-1">
            <p className="truncate text-sm font-semibold">{mine ? "You" : displayNameFromLabel(msg.senderLabel) || "Them"}</p>
            <p className="truncate text-xs text-white/60">{when}</p>
          </div>
          <button type="button" onClick={onToggleStar} className={`${roundButton} ${msg.starred ? "text-star" : ""}`} aria-label={msg.starred ? "Unstar" : "Star to keep"} aria-pressed={msg.starred}>
            <Star size={19} className={msg.starred ? "fill-current" : ""} />
          </button>
          {url && <a href={url} target="_blank" rel="noopener noreferrer" className={roundButton} aria-label="Open original"><Download size={19} /></a>}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {error || broken ? (
          <div className="px-8 text-center text-sm text-white/75">
            <p>{error === "gone" ? "This is no longer available." : broken ? "This browser can't play it. Use the download button instead." : "Couldn't load it."}</p>
            {error === "failed" && <button type="button" onClick={retry} className="mt-3 rounded-full bg-white/15 px-4 py-2 font-medium">Try again</button>}
          </div>
        ) : !url ? <Loader2 className="animate-spin text-white/60" />
          : msg.kind === "video" ? <video src={url} controls autoPlay playsInline onError={() => setBroken(true)} className="max-h-full max-w-full" />
          : <img src={url} alt={msg.text || "Photo"} onError={() => setBroken(true)} className="max-h-full max-w-full object-contain" />}
      </div>
      {(msg.caption || msg.text) && (
        <p className="scroll-thin max-h-32 overflow-y-auto whitespace-pre-wrap break-words px-6 py-5 text-center text-[15px]">{msg.caption || msg.text}</p>
      )}
      <div className="pb-safe" />
    </FullScreen>
  );
}
