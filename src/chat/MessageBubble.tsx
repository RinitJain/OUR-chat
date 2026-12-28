import { memo, useEffect, useState } from "react";
import { AlertCircle, Clock, CornerUpLeft, Ghost, Loader2, RotateCw, Star, Trash2 } from "lucide-react";
import { timeLabel } from "../lib/dates";
import { FileCard, mediaBox, MediaStill } from "../media/MediaContent";
import type { Upload } from "../media/useUploads";
import { displayNameFromLabel, SNAP_LABEL, snapState, type ChatMessage } from "../lib/messages";
import { TimerChip } from "./TimerChip";

interface Props {
  msg: ChatMessage;
  mine: boolean;
  now: number;
  /** Same sender as the message above, close in time: tighter spacing. */
  grouped: boolean;
  selected: boolean;
  highlighted: boolean;
  quoted: { text: string; sender: string; id: string | null } | null;
  onSelect: () => void;
  onReply: () => void;
  onToggleStar: () => void;
  onKeep: () => void;
  onJumpTo: (id: string) => void;
  /** Opens a photo, video or snap full screen. */
  onOpen: () => void;
}

function MessageBubbleImpl({ msg, mine, now, grouped, selected, highlighted, quoted, onSelect, onReply, onToggleStar, onKeep, onJumpTo, onOpen }: Props) {
  const side = mine ? "items-end" : "items-start";
  const bubble = mine
    ? `bg-accent-gradient text-on-accent ${grouped ? "rounded-3xl rounded-tr-lg rounded-br-lg" : "rounded-3xl rounded-br-lg"}`
    : `bg-other text-on-other ${grouped ? "rounded-3xl rounded-tl-lg rounded-bl-lg" : "rounded-3xl rounded-bl-lg"}`;

  // A snap can only be kept from inside the viewer, so its chat bubble offers no star.
  const hiddenSnap = msg.snap && !msg.starred;
  const picture = (msg.kind === "image" || msg.kind === "video") && !hiddenSnap;

  const actions = (
    <div
      className={`flex shrink-0 items-center gap-0.5 transition-opacity ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}
    >
      <button type="button" onClick={onReply} className="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Reply">
        <CornerUpLeft size={16} />
      </button>
      {!hiddenSnap && <button
        type="button"
        onClick={onToggleStar}
        className={`rounded-full p-2 hover:bg-surface-2 ${msg.starred ? "text-star" : "text-muted hover:text-star"}`}
        aria-label={msg.starred ? "Unstar" : "Star to keep"}
        aria-pressed={msg.starred}
      >
        <Star size={16} className={msg.starred ? "fill-current" : ""} />
      </button>}
    </div>
  );

  return (
    <div id={`m-${msg.id}`} className={`animate-pop flex flex-col ${side} ${grouped ? "mt-0.5" : "mt-3"}`}>
      <div className={`group flex max-w-full items-center gap-1 ${mine ? "flex-row" : "flex-row-reverse"}`}>
        {actions}
        <div
          role="button"
          tabIndex={0}
          onClick={onSelect}
          onDoubleClick={hiddenSnap ? undefined : onKeep}
          onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect())}
          className={`relative max-w-[min(78vw,480px)] cursor-default select-text ${picture ? "p-1.5" : "px-4 py-2.5"} text-[15px] leading-snug shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${bubble} ${highlighted ? "ring-2 ring-star" : ""} ${msg.pending ? "opacity-80" : ""}`}
        >
          {quoted && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (quoted.id) onJumpTo(quoted.id);
              }}
              className={`mb-1.5 block w-full rounded-xl border-l-2 px-2.5 py-1.5 text-left text-[13px] ${mine ? "border-white/70 bg-black/15" : "border-accent bg-fg/5"}`}
            >
              {quoted.sender && <span className="block text-[11px] font-semibold opacity-80">{displayNameFromLabel(quoted.sender)}</span>}
              <span className="line-clamp-2 opacity-90">{quoted.text || "Message"}</span>
            </button>
          )}
          {hiddenSnap && <SnapChip msg={msg} mine={mine} onOpen={onOpen} />}
          {picture && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="block max-w-full" aria-label={msg.kind === "video" ? "Play video" : "Open photo"}>
              <div style={mediaBox(msg.media!)} className="max-w-full"><MediaStill msg={msg} className="h-full w-full rounded-[18px]" /></div>
            </button>
          )}
          {msg.kind === "file" && <FileCard media={msg.media!} />}
          {msg.text && !hiddenSnap && <p className={`whitespace-pre-wrap break-words ${picture ? "max-w-[min(70vw,320px)] px-2.5 pb-1 pt-2" : msg.kind === "file" ? "mt-2" : ""}`}>{msg.text}</p>}
          {msg.starred && (
            <Star size={13} className={`absolute -top-1.5 ${mine ? "-left-1.5" : "-right-1.5"} fill-star text-star drop-shadow`} aria-hidden="true" />
          )}
        </div>
      </div>

      <div className={`mt-1 flex items-center gap-1.5 px-1 text-[11px] text-muted ${mine ? "flex-row-reverse" : ""}`}>
        {msg.pending ? (
          <span className="inline-flex items-center gap-1"><Clock size={11} /> Sending…</span>
        ) : (
          msg.createdAt != null && <span>{timeLabel(msg.createdAt)}</span>
        )}
        {!msg.pending && !hiddenSnap && <TimerChip msg={msg} now={now} onToggle={onToggleStar} align={mine ? "right" : "left"} />}
      </div>
    </div>
  );
}

function SnapChip({ msg, mine, onOpen }: { msg: ChatMessage; mine: boolean; onOpen: () => void }) {
  const state = snapState(msg, mine);
  const what = msg.kind === "video" ? "Video snap" : "Snap";
  if (state === "ready") {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="flex items-center gap-3 py-0.5 text-left">
        <span className="bg-accent-gradient flex h-10 w-10 items-center justify-center rounded-full text-on-accent"><Ghost size={20} /></span>
        <span><span className="block font-semibold">{what}</span><span className="block text-xs opacity-75">Tap to view · one look</span></span>
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2.5 opacity-85">
      <Ghost size={18} />
      <span>{what} <span className="text-[13px] opacity-75">· {state === "opened" ? "Opened" : msg.pending ? "Sending" : "Delivered"}</span></span>
    </span>
  );
}

export const MessageBubble = memo(MessageBubbleImpl);

export function FailedBubble({ text, error, onRetry, onDiscard }: { text: string; error: string; onRetry: () => void; onDiscard: () => void }) {
  return (
    <div className="mt-3 flex flex-col items-end">
      <div className="max-w-[min(78vw,480px)] rounded-3xl rounded-br-lg bg-surface-2 px-4 py-2.5 text-[15px] text-fg ring-1 ring-danger/60">
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
      <div className="mt-1 flex items-center gap-2 px-1 text-[11px]">
        <span className="inline-flex items-center gap-1 text-danger"><AlertCircle size={11} /> Not sent · {error}</span>
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium text-fg hover:underline"><RotateCw size={11} /> Retry</button>
        <button type="button" onClick={onDiscard} className="inline-flex items-center gap-1 text-muted hover:text-fg" aria-label="Discard unsent message"><Trash2 size={11} /></button>
      </div>
    </div>
  );
}

/** A photo, video or document on its way out, or one that needs another try. */
export function UploadBubble({ upload, onRetry, onDiscard }: { upload: Upload; onRetry: () => void; onDiscard: () => void }) {
  const { item, progress, error } = upload;
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    if (!item.media.thumb || item.snap) return;
    const u = URL.createObjectURL(item.media.thumb);
    setThumb(u);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  const label = item.snap ? SNAP_LABEL : item.media.name;
  return (
    <div className="animate-pop mt-3 flex flex-col items-end">
      <div className={`flex w-[min(70vw,280px)] items-center gap-3 rounded-3xl rounded-br-lg bg-surface-2 p-3 text-fg ring-1 ${error ? "ring-danger/60" : "ring-line"}`}>
        {thumb ? <img src={thumb} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-cover" /> : <Loader2 size={20} className={`mx-2 shrink-0 text-muted ${error ? "" : "animate-spin"}`} />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{label}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fg/10" role="progressbar" aria-label={`Sending ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="bg-accent-gradient h-full rounded-full transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>
      </div>
      <div className="mt-1 flex items-center gap-2 px-1 text-[11px]">
        {error ? (
          <>
            <span className="inline-flex items-center gap-1 text-danger"><AlertCircle size={11} /> Not sent · {error}</span>
            <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium text-fg hover:underline"><RotateCw size={11} /> Retry</button>
          </>
        ) : <span className="text-muted">{upload.unsaved ? "Sending… keep the app open" : "Sending…"}</span>}
        <button type="button" onClick={onDiscard} className="p-1 text-muted hover:text-fg" aria-label={`Cancel ${label}`}><Trash2 size={12} /></button>
      </div>
    </div>
  );
}
