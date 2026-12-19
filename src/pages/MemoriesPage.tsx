import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ChevronLeft, Hourglass, PencilLine, Star } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useChat } from "../chat/ChatContext";
import { useStarToggle } from "../chat/useStarToggle";
import { useToast } from "../components/Toast";
import { useNow } from "../hooks/useNow";
import { formatTimeLeft, isDisappearingSoon, timeLeft } from "../lib/expiry";
import { displayNameFromLabel, isMine, type ChatMessage } from "../lib/messages";

function monthLabel(ms: number) {
  return new Date(ms).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function CaptionEditor({ msg }: { msg: ChatMessage }) {
  const { setCaption } = useChat();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(msg.caption ?? "");

  if (!editing) {
    return msg.caption ? (
      <button type="button" onClick={() => setEditing(true)} className="mt-3 block w-full text-left text-sm italic text-muted hover:text-fg">
        “{msg.caption}”
      </button>
    ) : (
      <button type="button" onClick={() => setEditing(true)} className="mt-3 inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
        <PencilLine size={12} /> Add a note
      </button>
    );
  }

  const save = async () => {
    try {
      await setCaption(msg.id, value);
      setEditing(false);
    } catch {
      toast("Couldn't save the note.", "error");
    }
  };

  return (
    <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <input
        autoFocus
        value={value}
        maxLength={500}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Why this one matters…"
        className="min-w-0 flex-1 rounded-xl bg-surface-2 px-3 py-2 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-accent"
      />
      <button type="submit" className="bg-accent-gradient rounded-xl px-3 text-sm font-medium text-on-accent">Save</button>
      <button type="button" onClick={() => { setValue(msg.caption ?? ""); setEditing(false); }} className="rounded-xl px-2 text-sm text-muted hover:text-fg">Cancel</button>
    </form>
  );
}

export default function MemoriesPage() {
  const { me } = useAuth();
  const { messages, loading } = useChat();
  const { toggle, keep } = useStarToggle();
  const now = useNow();

  const kept = useMemo(() => messages.filter((m) => m.starred).reverse(), [messages]);
  const soon = useMemo(
    () => messages.filter((m) => !m.pending && isDisappearingSoon(m, now)).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
    [messages, now],
  );

  const groups = useMemo(() => {
    const out: { label: string; items: ChatMessage[] }[] = [];
    for (const m of kept) {
      const label = m.createdAt ? monthLabel(m.createdAt) : "Just now";
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(m);
      else out.push({ label, items: [m] });
    }
    return out;
  }, [kept]);

  if (!me) return null;

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="z-10 border-b border-line bg-bg/80 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-2 py-2.5">
          <Link to="/chat" className="rounded-full p-2 hover:bg-surface-2" aria-label="Back to chat"><ChevronLeft size={22} /></Link>
          <h1 className="text-[15px] font-semibold">Memories</h1>
        </div>
      </header>

      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 pb-16">
          <section className="py-8 text-center">
            <p className="font-serif text-5xl font-light">{kept.length}</p>
            <p className="mt-1 text-sm text-muted">{kept.length === 1 ? "message kept forever" : "messages kept forever"}</p>
          </section>

          {soon.length > 0 && (
            <section className="mb-8" aria-labelledby="soon-h">
              <h2 id="soon-h" className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-danger">
                <Hourglass size={13} /> Disappearing soon
              </h2>
              <div className="scroll-thin -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
                {soon.map((m) => (
                  <article key={m.id} className="flex w-60 shrink-0 snap-start flex-col rounded-3xl bg-surface p-4 ring-1 ring-line">
                    <p className="line-clamp-3 flex-1 text-sm">{m.text}</p>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="text-danger">{formatTimeLeft(timeLeft(m, now) ?? 0)} left</span>
                      <button type="button" onClick={() => void keep(m)} className="bg-accent-gradient inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-semibold text-on-accent">
                        <Star size={12} className="fill-current" /> Keep
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {!loading && kept.length === 0 && (
            <div className="rounded-3xl bg-surface p-8 text-center ring-1 ring-line">
              <Star size={28} className="mx-auto text-star" />
              <p className="mt-3 font-serif text-xl italic">Nothing kept yet</p>
              <p className="mt-1 text-sm text-muted">Tap the hourglass under a message, or double-tap it, to keep it forever.</p>
            </div>
          )}

          {groups.map((g) => (
            <section key={g.label} className="mb-8">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{g.label}</h2>
              <div className="space-y-3">
                {g.items.map((m) => {
                  const mine = isMine(m, me);
                  return (
                    <article key={m.id} className="rounded-3xl bg-surface p-5 ring-1 ring-line">
                      <p className="whitespace-pre-wrap break-words font-serif text-[17px] leading-relaxed">{m.text}</p>
                      <CaptionEditor msg={m} />
                      <footer className="mt-4 flex items-center justify-between text-xs text-muted">
                        <span>
                          {mine ? "You" : displayNameFromLabel(m.senderLabel) || "Them"}
                          {m.createdAt != null && <> · {new Date(m.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</>}
                        </span>
                        <button type="button" onClick={() => void toggle(m)} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-star hover:bg-surface-2" aria-label="Unstar">
                          <Star size={13} className="fill-current" /> Kept
                        </button>
                      </footer>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
