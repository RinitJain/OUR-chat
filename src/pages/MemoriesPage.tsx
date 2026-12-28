import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronLeft, FileText, Grid3x3, Hourglass, PencilLine, Play, Rows3, Star, StickyNote } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useChat } from "../chat/ChatContext";
import { useStarToggle } from "../chat/useStarToggle";
import { Avatar } from "../components/Avatar";
import { useToast } from "../components/Toast";
import { FileCard, mediaBox, MediaStill } from "../media/MediaContent";
import { Viewer } from "../media/Viewer";
import { useNow } from "../hooks/useNow";
import { formatTimeLeft, isDisappearingSoon, timeLeft } from "../lib/expiry";
import { displayNameFromLabel, isMine, partnerName, senderLabelFor, summaryOf, type ChatMessage } from "../lib/messages";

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

type Tab = "grid" | "feed" | "notes";

export default function MemoriesPage() {
  const { me } = useAuth();
  const { messages, byId, loading } = useChat();
  const { toggle, keep } = useStarToggle();
  const now = useNow();
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const kept = useMemo(() => messages.filter((m) => m.starred).reverse(), [messages]);
  const pictures = useMemo(() => kept.filter((m) => m.kind === "image" || m.kind === "video"), [kept]);
  const notes = useMemo(() => kept.filter((m) => m.kind === "text" || m.kind === "file"), [kept]);
  const soon = useMemo(
    () => messages
      // An unsaved snap stays private to the viewer, so it isn't shown here.
      .filter((m) => !m.pending && !m.snap && isDisappearingSoon(m, now))
      .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
    [messages, now],
  );

  if (!me) return null;

  // Until there are photos, open on the notes rather than an empty grid.
  const tab: Tab = chosen ?? (pictures.length ? "grid" : "notes");
  const open = openId ? byId.get(openId) : undefined;
  const partner = partnerName(messages, me) ?? "♥";
  const oldest = kept[kept.length - 1]?.createdAt;
  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: "grid", label: "Grid", icon: <Grid3x3 size={19} /> },
    { id: "feed", label: "Feed", icon: <Rows3 size={19} /> },
    { id: "notes", label: "Notes", icon: <StickyNote size={19} /> },
  ];

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="z-10 border-b border-line bg-bg/80 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-2 py-2.5">
          <Link to="/chat" className="rounded-full p-2 hover:bg-surface-2" aria-label="Back to chat"><ChevronLeft size={22} /></Link>
          <h1 className="text-[15px] font-semibold">Memories</h1>
        </div>
      </header>

      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl pb-16">
          {/* Our profile */}
          <section className="flex items-center gap-5 px-5 pb-5 pt-6">
            <div className="flex shrink-0 -space-x-4">
              <Avatar name={displayNameFromLabel(senderLabelFor(me)) || "♥"} size={60} ring />
              <Avatar name={partner} size={60} ring />
            </div>
            <dl className="flex flex-1 justify-around text-center">
              <Stat n={pictures.length} label={pictures.length === 1 ? "photo" : "photos"} />
              <Stat n={notes.length} label={notes.length === 1 ? "note" : "notes"} />
              <Stat n={kept.length} label="kept forever" />
            </dl>
          </section>
          {oldest != null && <p className="px-5 pb-5 font-serif text-[15px] italic text-muted">Keeping our favourites since {monthLabel(oldest)}.</p>}

          {soon.length > 0 && (
            <section className="mb-6 px-4" aria-labelledby="soon-h">
              <h2 id="soon-h" className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-danger">
                <Hourglass size={13} /> Disappearing soon
              </h2>
              <div className="scroll-thin -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
                {soon.map((m) => (
                  <article key={m.id} className="flex w-44 shrink-0 snap-start flex-col overflow-hidden rounded-3xl bg-surface ring-1 ring-line">
                    {m.kind === "image" || m.kind === "video" ? (
                      <button type="button" onClick={() => setOpenId(m.id)} className="block w-full" aria-label={m.kind === "video" ? "Play video" : "Open photo"}><MediaStill msg={m} className="h-28 w-full" /></button>
                    ) : (
                      <p className="line-clamp-5 h-28 overflow-hidden break-words p-4 pb-0 text-sm">{summaryOf(m)}</p>
                    )}
                    <div className="flex items-center justify-between p-3 text-xs">
                      <span className="text-danger">{formatTimeLeft(timeLeft(m, now) ?? 0)}</span>
                      <button type="button" onClick={() => void keep(m)} className="bg-accent-gradient inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-semibold text-on-accent">
                        <Star size={12} className="fill-current" /> Keep
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <div role="tablist" aria-label="Memories" className="sticky top-0 z-[5] flex border-y border-line bg-bg/90 backdrop-blur-xl">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setChosen(t.id)} className={`flex flex-1 items-center justify-center gap-2 border-b-2 py-3 text-sm font-medium transition ${tab === t.id ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          {!loading && tab !== "notes" && pictures.length === 0 && (
            <Empty title="No photos yet" text="Star a photo or video in the chat, or save a snap, and it shows up here." />
          )}
          {!loading && tab === "notes" && notes.length === 0 && (
            <Empty title="Nothing kept yet" text="Tap the hourglass under a message, or double-tap it, to keep it forever." />
          )}

          {tab === "grid" && pictures.length > 0 && (
            <div className="grid grid-cols-3 gap-[3px]">
              {pictures.map((m) => (
                <button key={m.id} type="button" onClick={() => setOpenId(m.id)} className="group relative aspect-square overflow-hidden" aria-label={m.caption || (m.kind === "video" ? "Play video" : "Open photo")}>
                  <GridTile msg={m} />
                </button>
              ))}
            </div>
          )}

          {tab === "feed" && (
            <div className="space-y-6 px-4 py-5">
              {pictures.map((m) => (
                <article key={m.id} className="overflow-hidden rounded-3xl bg-surface ring-1 ring-line">
                  <button type="button" onClick={() => setOpenId(m.id)} className="block w-full" aria-label={m.kind === "video" ? "Play video" : "Open photo"}>
                    <div style={{ aspectRatio: mediaBox(m.media!).aspectRatio }}><MediaStill msg={m} preferFull className="h-full w-full" /></div>
                  </button>
                  <div className="p-5 pt-4">
                    {m.text && <p className="whitespace-pre-wrap break-words text-[15px]">{m.text}</p>}
                    <CaptionEditor msg={m} />
                    <KeptFooter msg={m} mine={isMine(m, me)} onUnstar={() => void toggle(m)} />
                  </div>
                </article>
              ))}
            </div>
          )}

          {tab === "notes" && (
            <div className="px-4 pt-5">
              {groupByMonth(notes).map((g) => (
                <section key={g.label} className="mb-8">
                  <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{g.label}</h2>
                  <div className="space-y-3">
                    {g.items.map((m) => (
                      <article key={m.id} className="rounded-3xl bg-surface p-5 ring-1 ring-line">
                        {m.kind === "file" && <FileCard media={m.media!} />}
                        {m.text && <p className={`whitespace-pre-wrap break-words font-serif text-[17px] leading-relaxed ${m.kind === "file" ? "mt-3" : ""}`}>{m.text}</p>}
                        <CaptionEditor msg={m} />
                        <KeptFooter msg={m} mine={isMine(m, me)} onUnstar={() => void toggle(m)} />
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </main>

      {open?.media && <Viewer key={open.id} msg={open} mine={isMine(open, me)} onClose={() => setOpenId(null)} onToggleStar={() => void toggle(open)} />}
    </div>
  );
}

function groupByMonth(list: ChatMessage[]) {
  const out: { label: string; items: ChatMessage[] }[] = [];
  for (const m of list) {
    const label = m.createdAt ? monthLabel(m.createdAt) : "Just now";
    const last = out[out.length - 1];
    if (last?.label === label) last.items.push(m);
    else out.push({ label, items: [m] });
  }
  return out;
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{n}</dd>
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="m-4 rounded-3xl bg-surface p-8 text-center ring-1 ring-line">
      <Star size={28} className="mx-auto text-star" />
      <p className="mt-3 font-serif text-xl italic">{title}</p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </div>
  );
}

/** Square tile. A video without a poster still gets a visible tile. */
function GridTile({ msg }: { msg: ChatMessage }) {
  if (msg.kind === "video" && !msg.media!.thumbPath) {
    return <span className="flex h-full w-full items-center justify-center bg-surface-2 text-muted"><Play size={26} className="fill-current" /></span>;
  }
  return <MediaStill msg={msg} className="h-full w-full transition group-hover:brightness-110" />;
}

function KeptFooter({ msg, mine, onUnstar }: { msg: ChatMessage; mine: boolean; onUnstar: () => void }) {
  return (
    <footer className="mt-4 flex items-center justify-between text-xs text-muted">
      <span className="inline-flex items-center gap-1">
        {msg.kind === "file" && <FileText size={12} />}
        {mine ? "You" : displayNameFromLabel(msg.senderLabel) || "Them"}
        {msg.createdAt != null && <> · {new Date(msg.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</>}
      </span>
      <button type="button" onClick={onUnstar} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-star hover:bg-surface-2" aria-label="Unstar">
        <Star size={13} className="fill-current" /> Kept
      </button>
    </footer>
  );
}
