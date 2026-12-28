import { useEffect, useRef, useState } from "react";
import { ArrowUp, Camera, FileText, Image as ImageIcon, Plus, X } from "lucide-react";
import { displayNameFromLabel, MAX_TEXT_LENGTH, summaryOf, type ChatMessage } from "../lib/messages";

interface Props {
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  onPick: (files: File[]) => void;
  onCamera: () => void;
}

const DRAFT_KEY = "ourchat.draft";

export function Composer({ replyTo, onCancelReply, onSend, onPick, onCamera }: Props) {
  // The draft survives reloads, so a half-written message is never lost either.
  const [text, setText] = useState(() => {
    try {
      return sessionStorage.getItem(DRAFT_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const ref = useRef<HTMLTextAreaElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const documents = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // so the same file can be picked again
    if (files.length) onPick(files);
  };

  useEffect(() => {
    try {
      if (text) sessionStorage.setItem(DRAFT_KEY, text);
      else sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }, [text]);

  // Auto-grow up to ~6 lines.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  useEffect(() => {
    if (replyTo) ref.current?.focus();
  }, [replyTo]);

  const trimmed = text.trim();
  const tooLong = trimmed.length > MAX_TEXT_LENGTH;
  const canSend = trimmed.length > 0 && !tooLong;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
    ref.current?.focus();
  };

  return (
    <div className="border-t border-line bg-bg/85 px-3 pb-safe pt-2 backdrop-blur-xl">
      <div className="mx-auto max-w-2xl pb-2">
        {replyTo && (
          <div className="animate-pop mb-2 flex items-start gap-2 rounded-2xl bg-surface px-3 py-2 ring-1 ring-line">
            <div className="min-w-0 flex-1 border-l-2 border-accent pl-2.5">
              <p className="text-[11px] font-semibold text-accent">
                Replying to {replyTo.senderLabel ? displayNameFromLabel(replyTo.senderLabel) : "message"}
              </p>
              <p className="truncate text-[13px] text-muted">{summaryOf(replyTo)}</p>
            </div>
            <button type="button" onClick={onCancelReply} className="rounded-full p-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Cancel reply">
              <X size={16} />
            </button>
          </div>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input ref={gallery} type="file" accept="image/*,video/*" multiple hidden onChange={picked} data-testid="pick-media" />
          <input ref={documents} type="file" multiple hidden onChange={picked} data-testid="pick-file" />
          <div className="relative flex shrink-0">
            {menu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                <div className="animate-pop absolute bottom-14 left-0 z-20 w-52 overflow-hidden rounded-3xl bg-surface p-1.5 text-sm text-fg shadow-xl ring-1 ring-line">
                  <button type="button" onClick={() => { setMenu(false); gallery.current?.click(); }} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2"><ImageIcon size={18} className="text-accent" /> Photo or video</button>
                  <button type="button" onClick={() => { setMenu(false); documents.current?.click(); }} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2"><FileText size={18} className="text-accent" /> Document</button>
                </div>
              </>
            )}
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Add a photo, video or document" className="flex h-[46px] w-9 items-center justify-center rounded-full text-muted hover:text-fg">
              <Plus size={23} className={`transition ${menu ? "rotate-45" : ""}`} />
            </button>
            <button type="button" onClick={onCamera} aria-label="Open camera" className="flex h-[46px] w-10 items-center justify-center rounded-full text-accent hover:brightness-110">
              <Camera size={23} />
            </button>
          </div>
          <label htmlFor="composer" className="sr-only">Message</label>
          <textarea
            id="composer"
            ref={ref}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              // Word and Excel add a picture of the text; there, the text is what's meant.
              if (files.length && !e.clipboardData.getData("text/plain")) {
                e.preventDefault();
                onPick(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Message…"
            enterKeyHint="send"
            className="scroll-thin max-h-40 min-h-[46px] min-w-0 flex-1 resize-none rounded-3xl bg-surface px-4 py-3 text-[15px] leading-snug text-fg outline-none ring-1 ring-line placeholder:text-muted focus:ring-2 focus:ring-accent"
          />
          <button
            type="submit"
            disabled={!canSend}
            className="bg-accent-gradient flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-on-accent shadow-md transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send"
          >
            <ArrowUp size={20} strokeWidth={2.5} />
          </button>
        </form>
        {trimmed.length > MAX_TEXT_LENGTH - 400 && (
          <p className={`mt-1 px-2 text-right text-[11px] ${tooLong ? "text-danger" : "text-muted"}`}>
            {trimmed.length} / {MAX_TEXT_LENGTH}
          </p>
        )}
      </div>
    </div>
  );
}
