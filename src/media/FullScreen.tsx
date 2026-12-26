import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** A dark full-screen layer. Escape closes it, and focus returns where it was. */
export function FullScreen({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A question on top of this layer has the keyboard until it's answered.
      if (document.querySelector("[role=alertdialog]")) return;
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input, textarea, video[controls]")];
      if (!items.length) return e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === items.length - 1 || at === -1) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0]!.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-30 flex flex-col bg-black text-white outline-none">
      {children}
    </div>,
    document.body,
  );
}

export const roundButton = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 disabled:opacity-40";
