import { Hourglass, Star } from "lucide-react";
import { formatTimeLeft, SOON, timeLeft } from "../lib/expiry";
import type { ChatMessage } from "../lib/messages";

/** "5h left · tap to keep" for unstarred messages, "Kept" for starred ones. */
export function TimerChip({ msg, now, onToggle, align }: { msg: ChatMessage; now: number; onToggle: () => void; align: "left" | "right" }) {
  if (msg.starred) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-medium text-star hover:bg-surface-2"
        aria-label="Kept forever. Tap to unstar."
        title="Kept forever. Tap to unstar."
      >
        <Star size={12} className="fill-current" /> Kept
      </button>
    );
  }
  const left = timeLeft(msg, now);
  if (left == null) return null;
  const urgent = left < SOON;
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`group/chip inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-surface-2 ${urgent ? "text-danger" : "text-muted"} ${align === "right" ? "flex-row-reverse" : ""}`}
      aria-label={`Disappears in ${formatTimeLeft(left)}. Tap to keep.`}
      title="Tap to keep forever"
    >
      <Hourglass size={11} />
      <span>{formatTimeLeft(left)}</span>
      <span className="hidden font-medium text-star group-hover/chip:inline">· Keep</span>
    </button>
  );
}
