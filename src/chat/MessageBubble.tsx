import { memo } from "react";
import { AlertCircle, Clock, CornerUpLeft, RotateCw, Star, Trash2 } from "lucide-react";
import { timeLabel } from "../lib/dates";
import { displayNameFromLabel, type ChatMessage } from "../lib/messages";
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
}

function MessageBubbleImpl({ msg, mine, now, grouped, selected, highlighted, quoted, onSelect, onReply, onToggleStar, onKeep, onJumpTo }: Props) {
  const side = mine ? "items-end" : "items-start";
  const bubble = mine
    ? `bg-accent-gradient text-on-accent ${grouped ? "rounded-3xl rounded-tr-lg rounded-br-lg" : "rounded-3xl rounded-br-lg"}`
    : `bg-other text-on-other ${grouped ? "rounded-3xl rounded-tl-lg rounded-bl-lg" : "rounded-3xl rounded-bl-lg"}`;

  const actions = (
    <div
      className={`flex shrink-0 items-center gap-0.5 transition-opacity ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}
    >
      <button type="button" onClick={onReply} className="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Reply">
        <CornerUpLeft size={16} />
      </button>
      <button
        type="button"
        onClick={onToggleStar}
        className={`rounded-full p-2 hover:bg-surface-2 ${msg.starred ? "text-star" : "text-muted hover:text-star"}`}
        aria-label={msg.starred ? "Unstar" : "Star to keep"}
        aria-pressed={msg.starred}
      >
        <Star size={16} className={msg.starred ? "fill-current" : ""} />
      </button>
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
          onDoubleClick={onKeep}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect())}
          className={`relative max-w-[min(78vw,480px)] cursor-default select-text px-4 py-2.5 text-[15px] leading-snug shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${bubble} ${highlighted ? "ring-2 ring-star" : ""} ${msg.pending ? "opacity-80" : ""}`}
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
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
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
        {!msg.pending && <TimerChip msg={msg} now={now} onToggle={onToggleStar} align={mine ? "right" : "left"} />}
      </div>
    </div>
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
