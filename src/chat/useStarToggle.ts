import { useCallback } from "react";
import { useConfirm } from "../components/Confirm";
import { useToast } from "../components/Toast";
import { isPastLifetime } from "../lib/expiry";
import type { ChatMessage } from "../lib/messages";
import { useChat } from "./ChatContext";

/**
 * Star / unstar with the one safety net that matters: unstarring a message
 * that is already older than 24 hours means the next cleanup deletes it, so
 * that always asks first.
 */
export function useStarToggle() {
  const { setStar } = useChat();
  const confirm = useConfirm();
  const toast = useToast();

  const keep = useCallback(
    async (msg: ChatMessage) => {
      if (msg.starred) return;
      try {
        await setStar(msg.id, true);
        toast("Kept forever ★");
      } catch {
        toast("Couldn't star that message. Try again.", "error");
      }
    },
    [setStar, toast],
  );

  const toggle = useCallback(
    async (msg: ChatMessage) => {
      if (!msg.starred) return keep(msg);
      if (msg.snap) {
        const ok = await confirm({
          title: "Let this snap go?",
          body: "Snaps open only once. If you unstar it, neither of you can see it again, and that can't be undone.",
          confirmLabel: "Unstar",
          cancelLabel: "Keep it",
          tone: "danger",
        });
        if (!ok) return;
      } else if (isPastLifetime({ createdAt: msg.createdAt, starred: false }, Date.now())) {
        const ok = await confirm({
          title: "Let this one go?",
          body: "It's older than 24 hours, so once it's unstarred the next cleanup (within 6 hours) deletes it for both of you. That can't be undone.",
          confirmLabel: "Unstar",
          cancelLabel: "Keep it",
          tone: "danger",
        });
        if (!ok) return;
      }
      try {
        await setStar(msg.id, false);
      } catch {
        toast("Couldn't unstar that message. Try again.", "error");
      }
    },
    [confirm, keep, setStar, toast],
  );

  return { toggle, keep };
}
