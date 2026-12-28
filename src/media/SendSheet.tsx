import { useEffect, useMemo, useState } from "react";
import { ArrowUp, FileText, Ghost, Loader2, RotateCcw, X } from "lucide-react";
import { MAX_TEXT_LENGTH } from "../lib/messages";
import { FullScreen, roundButton } from "./FullScreen";
import { formatBytes, formatDuration, MAX_PER_SEND } from "./limits";
import { MediaError, prepareMedia, type PreparedMedia } from "./prepare";

export interface Picked {
  file: Blob;
  name: string;
  /** Known for camera recordings, whose files often don't say. */
  durationSec?: number;
}

interface Props {
  picked: Picked[];
  /** From the camera: view-once starts on, and "Retake" is offered. */
  fromCamera?: boolean;
  onRetake?: () => void;
  onClose: () => void;
  onSend: (items: PreparedMedia[], note: string, snap: boolean) => void;
}

/** Look before you send: preview, an optional note, and the view-once switch. */
export function SendSheet({ picked, fromCamera = false, onRetake, onClose, onSend }: Props) {
  const [items, setItems] = useState<PreparedMedia[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [snap, setSnap] = useState(fromCamera);

  useEffect(() => {
    let live = true;
    void (async () => {
      const ok: PreparedMedia[] = [];
      const bad: string[] = [];
      if (picked.length > MAX_PER_SEND) bad.push(`Only the first ${MAX_PER_SEND} are included.`);
      for (const p of picked.slice(0, MAX_PER_SEND)) {
        try {
          ok.push(await prepareMedia(p.file, p.name, { knownDuration: p.durationSec ?? null, fromCamera }));
        } catch (err) {
          bad.push(`${p.name}: ${err instanceof MediaError ? err.message : "This file couldn't be read."}`);
        }
        if (!live) return;
      }
      setItems(ok);
      setProblems(bad);
    })();
    return () => {
      live = false;
    };
  }, [picked, fromCamera]);

  const canSnap = !!items?.length && items.every((i) => i.kind !== "file");
  const ready = !!items?.length;

  return (
    <FullScreen label="Preview" onClose={onClose}>
      <div className="px-3 pt-safe">
        <div className="flex items-center gap-2 pt-3">
          <button type="button" onClick={onClose} className={roundButton} aria-label="Cancel"><X size={20} /></button>
          <span className="flex-1 text-center text-sm font-medium text-white/70">{items && items.length > 1 ? `${items.length} items` : ""}</span>
          {onRetake ? <button type="button" onClick={onRetake} className={roundButton} aria-label="Retake"><RotateCcw size={19} /></button> : <span className="w-11" />}
        </div>
      </div>

      <div className="min-h-0 flex-1 px-3 py-3">
        {!items ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-white/70"><Loader2 size={18} className="animate-spin" /> Getting it ready…</div>
        ) : items.length === 1 ? (
          <Preview item={items[0]!} large />
        ) : (
          <div className="scroll-thin grid h-full auto-rows-max grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {items.map((item, i) => (
              <div key={i} className="relative aspect-square overflow-hidden rounded-2xl bg-white/5">
                <Preview item={item} />
                <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5" aria-label={`Remove ${item.name}`}><X size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-2xl px-3">
        {problems.map((p) => <p key={p} role="alert" className="mb-2 rounded-2xl bg-rose-500/20 px-3 py-2 text-sm text-rose-100">{p}</p>)}
        {canSnap && (
          <button type="button" role="switch" aria-checked={snap} onClick={() => setSnap(!snap)} className={`mb-2 flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left transition ${snap ? "bg-accent-gradient text-on-accent" : "bg-white/10"}`}>
            <Ghost size={20} />
            <span className="flex-1">
              <span className="block text-sm font-semibold">View once {snap ? "on" : "off"}</span>
              <span className="block text-xs opacity-80">{snap ? "A snap: it closes after one look, unless it's saved to Memories." : "Stays in the chat for 24 hours. Star it to keep it."}</span>
            </span>
          </button>
        )}
        <form
          className="flex items-end gap-2 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onSend(items, note, snap && canSnap);
          }}
        >
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={Math.min(500, MAX_TEXT_LENGTH)} placeholder="Add a note…" aria-label="Note" enterKeyHint="send" className="h-[46px] min-w-0 flex-1 rounded-full bg-white/10 px-4 text-[16px] outline-none placeholder:text-white/50 focus:ring-2 focus:ring-white/40" />
          <button type="submit" disabled={!ready} className="bg-accent-gradient flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-on-accent disabled:opacity-40" aria-label={snap && canSnap ? "Send snap" : "Send"}><ArrowUp size={20} strokeWidth={2.5} /></button>
        </form>
        <div className="pb-safe" />
      </div>
    </FullScreen>
  );
}

function Preview({ item, large = false }: { item: PreparedMedia; large?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const source = useMemo(() => (large || !item.thumb ? item.blob : item.thumb), [item, large]);
  useEffect(() => {
    const u = URL.createObjectURL(source);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [source]);
  if (item.kind === "file") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
        <FileText size={large ? 48 : 30} className="text-white/70" />
        <p className="max-w-full break-words text-sm font-medium">{item.name}</p>
        <p className="text-xs text-white/60">{formatBytes(item.blob.size)}</p>
      </div>
    );
  }
  if (!url) return null;
  if (item.kind === "video" && large) return <video src={url} controls playsInline className="mx-auto h-full max-w-full rounded-2xl object-contain" />;
  return (
    <>
      {item.kind === "image" || item.thumb
        ? <img src={url} alt={item.name} className={`mx-auto h-full w-full rounded-2xl ${large ? "object-contain" : "object-cover"}`} />
        : <div className="h-full w-full bg-white/5" />}
      {item.kind === "video" && item.durationSec != null && <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs">{formatDuration(item.durationSec)}</span>}
    </>
  );
}
