import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowDown, Loader2, Settings, Sparkles } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { Avatar } from "../components/Avatar";
import { useChat } from "../chat/ChatContext";
import { Composer } from "../chat/Composer";
import { FailedBubble, MessageBubble, UploadBubble } from "../chat/MessageBubble";
import { useStarToggle } from "../chat/useStarToggle";
import { CameraView } from "../media/CameraView";
import type { PreparedMedia } from "../media/prepare";
import { SendSheet, type Picked } from "../media/SendSheet";
import { SnapViewer } from "../media/SnapViewer";
import { Viewer } from "../media/Viewer";
import { useNow } from "../hooks/useNow";
import { dayLabel, sameDay } from "../lib/dates";
import { isMine, partnerName, snapState, summaryOf, type ChatMessage } from "../lib/messages";

const GROUP_GAP = 5 * 60 * 1000;
const NEAR_BOTTOM = 140;

export default function ChatPage() {
  const { me } = useAuth();
  const { messages, byId, loading, error, failed, send, retry, discard, uploads, sendMedia, retryUpload, discardUpload } = useChat();
  const { toggle, keep } = useStarToggle();
  const now = useNow();

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);

  const [camera, setCamera] = useState(false);
  const [sheet, setSheet] = useState<{ picked: Picked[]; fromCamera: boolean } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [snaps, setSnaps] = useState<ChatMessage[] | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const didInitialScroll = useRef(false);
  const lastCount = useRef(0);

  const partner = useMemo(() => (me ? partnerName(messages, me) : null), [messages, me]);
  const keptCount = useMemo(() => messages.filter((m) => m.starred).length, [messages]);

  const viewing = viewingId ? byId.get(viewingId) : undefined;
  const newSnaps = useMemo(
    () => (me ? messages.filter((m) => m.snap && !m.pending && !isMine(m, me) && snapState(m, false) === "ready") : []),
    [messages, me],
  );

  const scrollToBottom = useCallback((smooth: boolean) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // First paint: jump to the newest message.
  useLayoutEffect(() => {
    if (!loading && !didInitialScroll.current) {
      scrollToBottom(false);
      didInitialScroll.current = true;
      lastCount.current = messages.length;
    }
  }, [loading, messages.length, scrollToBottom]);

  // New messages: follow along if already at the bottom or if I sent it.
  useEffect(() => {
    if (!didInitialScroll.current || !me) return;
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    if (added <= 0) return;
    const last = messages[messages.length - 1];
    if (atBottom || (last && isMine(last, me))) {
      requestAnimationFrame(() => scrollToBottom(true));
    } else {
      setUnseen((n) => n + added);
    }
  }, [messages, atBottom, me, scrollToBottom]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
    setAtBottom(near);
    if (near) setUnseen(0);
  };

  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(id);
    window.setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 1600);
  }, []);

  // Keep an upload in view as it starts.
  const uploadCount = uploads.length;
  useEffect(() => {
    if (uploadCount) requestAnimationFrame(() => scrollToBottom(true));
  }, [uploadCount, scrollToBottom]);

  const onCapture = useCallback((p: Picked) => {
    setCamera(false);
    setSheet({ picked: [p], fromCamera: true });
  }, []);
  const closeSnaps = useCallback(() => setSnaps(null), []);

  const openMedia = (m: ChatMessage) => {
    if (m.snap && !m.starred) {
      if (me && !isMine(m, me) && m.openedAt == null) setSnaps([m]);
    } else setViewingId(m.id);
  };

  const onSendMedia = (items: PreparedMedia[], note: string, snap: boolean) => {
    sendMedia(items, { note, snap, replyTo });
    setSheet(null);
    setReplyTo(null);
  };

  const onSend = (text: string) => {
    send(text, replyTo);
    setReplyTo(null);
    setSelectedId(null);
  };

  if (!me) return null;

  return (
    <div className="flex h-full flex-col bg-bg">
      {/* Header */}
      <header className="z-10 border-b border-line bg-bg/80 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-2.5">
          {newSnaps.length > 0 ? (
            <button type="button" onClick={() => setSnaps(newSnaps)} className="relative rounded-full" aria-label={`View ${newSnaps.length} new ${newSnaps.length === 1 ? "snap" : "snaps"}`}>
              <Avatar name={partner ?? "♥"} size={38} ring />
              <span className="bg-accent-gradient absolute -bottom-1 -right-1 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-[18px] text-on-accent ring-2 ring-bg">{newSnaps.length}</span>
            </button>
          ) : <Avatar name={partner ?? "♥"} size={42} />}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold leading-tight">{partner ?? "OURchat"}</h1>
            <p className={`truncate text-xs ${newSnaps.length ? "font-medium text-accent" : "text-muted"}`}>{newSnaps.length ? `${newSnaps.length === 1 ? "New snap" : `${newSnaps.length} new snaps`} · tap the ring` : "Disappears in 24h · ★ keeps it"}</p>
          </div>
          <Link to="/memories" className="relative rounded-full p-2.5 text-fg hover:bg-surface-2" aria-label={`Memories, ${keptCount} kept`}>
            <Sparkles size={21} />
            {keptCount > 0 && (
              <span className="bg-accent-gradient absolute right-0.5 top-0.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-[18px] text-on-accent">
                {keptCount > 99 ? "99+" : keptCount}
              </span>
            )}
          </Link>
          <Link to="/settings" className="rounded-full p-2.5 text-fg hover:bg-surface-2" aria-label="Settings">
            <Settings size={21} />
          </Link>
        </div>
      </header>

      {/* Messages */}
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="scroll-thin h-full overflow-y-auto overscroll-contain" onClick={(e) => e.target === e.currentTarget && setSelectedId(null)}>
          <div className="mx-auto max-w-2xl px-3 pb-4 pt-2" role="log" aria-live="polite" aria-label="Messages">
            {loading && (
              <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted">
                <Loader2 size={16} className="animate-spin" /> Loading messages…
              </div>
            )}
            {error && <p className="mx-auto my-6 max-w-sm rounded-2xl bg-danger/10 px-4 py-3 text-center text-sm text-danger ring-1 ring-danger/30">{error}</p>}
            {!loading && !error && messages.length === 0 && failed.length === 0 && uploads.length === 0 && (
              <div className="py-24 text-center">
                <p className="font-serif text-2xl italic text-fg">Say something sweet.</p>
                <p className="mt-2 text-sm text-muted">Messages disappear after 24 hours. Star the ones you want to keep.</p>
              </div>
            )}

            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const showDay = m.createdAt != null && (!prev || prev.createdAt == null || !sameDay(prev.createdAt, m.createdAt));
              const mine = isMine(m, me);
              const grouped =
                !showDay && !!prev && isMine(prev, me) === mine && prev.senderLabel === m.senderLabel &&
                m.createdAt != null && prev.createdAt != null && m.createdAt - prev.createdAt < GROUP_GAP;

              const target = m.replyToId ? byId.get(m.replyToId) : undefined;
              const quoted = target
                ? { text: summaryOf(target), sender: target.senderLabel, id: target.id }
                : m.replyPreview
                  ? { ...m.replyPreview, id: null }
                  : m.replyToId
                    ? { text: "Original message is gone", sender: "", id: null }
                    : null;

              return (
                <Fragment key={m.id}>
                  {showDay && (
                    <div className="my-5 flex items-center justify-center">
                      <span className="rounded-full bg-surface px-3 py-1 text-[11px] font-medium text-muted ring-1 ring-line">{dayLabel(m.createdAt!, now)}</span>
                    </div>
                  )}
                  <MessageBubble
                    msg={m}
                    mine={mine}
                    now={now}
                    grouped={grouped}
                    selected={selectedId === m.id}
                    highlighted={highlightId === m.id}
                    quoted={quoted}
                    onSelect={() => setSelectedId((s) => (s === m.id ? null : m.id))}
                    onReply={() => { setReplyTo(m); setSelectedId(null); }}
                    onToggleStar={() => void toggle(m)}
                    onKeep={() => void keep(m)}
                    onJumpTo={jumpTo}
                    onOpen={() => openMedia(m)}
                  />
                </Fragment>
              );
            })}

            {uploads.map((u) => (
              <UploadBubble key={u.item.id} upload={u} onRetry={() => retryUpload(u.item.id)} onDiscard={() => discardUpload(u.item.id)} />
            ))}
            {failed.map((f) => (
              <FailedBubble key={f.id} text={f.text} error={f.error} onRetry={() => retry(f.id)} onDiscard={() => discard(f.id)} />
            ))}
          </div>
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="animate-pop absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface px-3.5 py-2 text-xs font-medium text-fg shadow-lg ring-1 ring-line"
          >
            <ArrowDown size={14} /> {unseen > 0 ? `${unseen} new` : "Latest"}
          </button>
        )}
      </div>

      <Composer replyTo={replyTo} onCancelReply={() => setReplyTo(null)} onSend={onSend}
        onPick={(files) => setSheet({ picked: files.map((file) => ({ file, name: file.name })), fromCamera: false })}
        onCamera={() => setCamera(true)}
      />

      {camera && <CameraView onCapture={onCapture} onClose={() => setCamera(false)} />}
      {sheet && (
        <SendSheet
          picked={sheet.picked}
          fromCamera={sheet.fromCamera}
          onRetake={sheet.fromCamera ? () => { setSheet(null); setCamera(true); } : undefined}
          onClose={() => setSheet(null)}
          onSend={onSendMedia}
        />
      )}
      {snaps && <SnapViewer snaps={snaps} onClose={closeSnaps} />}
      {viewing?.media && <Viewer key={viewing.id} msg={viewing} mine={isMine(viewing, me)} onClose={() => setViewingId(null)} onToggleStar={() => void toggle(viewing)} />}
    </div>
  );
}
