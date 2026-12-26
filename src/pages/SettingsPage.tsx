import { useState } from "react";
import { Link } from "react-router";
import { Check, ChevronLeft, Clock, Database, Ghost, KeyRound, LogOut, Palette, Shield, Star, Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { ChangePassword } from "../components/ChangePassword";
import { useConfirm } from "../components/Confirm";
import { useToast } from "../components/Toast";
import { useTheme } from "../theme/ThemeContext";
import { THEMES } from "../theme/themes";

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-surface p-5 ring-1 ring-line">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
        <span className="text-accent">{icon}</span> {title}
      </h2>
      {children}
    </section>
  );
}

const RULES = [
  { icon: <Clock size={15} />, text: "Every message disappears 24 hours after it's sent, for both of you." },
  { icon: <Star size={15} />, text: "Starred messages are kept forever. Unstarring an old one asks first." },
  { icon: <Trash2 size={15} />, text: "Only the server deletes, every 6 hours. The app itself never deletes a message." },
  { icon: <Ghost size={15} />, text: "Snaps open once, then close for good unless they're saved to Memories. Screenshots can't be blocked." },
  { icon: <Database size={15} />, text: "Unsent messages, photos and files wait on this device and send as soon as you're back online." },
  { icon: <Shield size={15} />, text: "Your password is never stored by OURchat. Firebase keeps only a protected hash." },
];

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const confirm = useConfirm();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);

  const onLogout = async () => {
    setLeaving(true);
    try {
      const res = await logout();
      if (res === "pending-writes") {
        const ok = await confirm({
          title: "Some messages haven't sent yet",
          body: "They're saved on this device and will send the next time you sign in here. Log out anyway?",
          confirmLabel: "Log out",
          cancelLabel: "Stay",
        });
        if (ok) await logout({ force: true });
      }
    } catch {
      toast("Couldn't log out. Try again.", "error");
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="z-10 border-b border-line bg-bg/80 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-2 py-2.5">
          <Link to="/chat" className="rounded-full p-2 hover:bg-surface-2" aria-label="Back to chat"><ChevronLeft size={22} /></Link>
          <h1 className="text-[15px] font-semibold">Settings</h1>
        </div>
      </header>

      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 pb-16">
          <Section icon={<Palette size={16} />} title="Theme">
            <div className="grid grid-cols-3 gap-3">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  aria-pressed={theme === t.id}
                  className={`relative rounded-2xl p-2 text-left ring-1 transition ${theme === t.id ? "ring-2 ring-accent" : "ring-line hover:ring-muted"}`}
                >
                  <div className="flex h-14 items-end gap-1 rounded-xl p-2" style={{ background: t.swatch[0] }}>
                    <span className="h-4 w-8 rounded-full" style={{ background: `linear-gradient(135deg, ${t.swatch[1]}, ${t.swatch[2]})` }} />
                    <span className="h-3 w-5 rounded-full opacity-40" style={{ background: t.swatch[1] }} />
                  </div>
                  <span className="mt-1.5 block px-0.5 text-xs font-medium">{t.name}</span>
                  {theme === t.id && (
                    <span className="bg-accent-gradient absolute right-1 top-1 rounded-full p-0.5 text-on-accent"><Check size={11} strokeWidth={3} /></span>
                  )}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">Saved on this device.</p>
          </Section>

          <Section icon={<KeyRound size={16} />} title="Password">
            <p className="mb-4 text-sm text-muted">Signed in as <span className="font-medium text-fg">{user?.email}</span></p>
            <ChangePassword />
          </Section>

          <Section icon={<Shield size={16} />} title="How OURchat keeps things">
            <ul className="space-y-3">
              {RULES.map((r) => (
                <li key={r.text} className="flex gap-3 text-sm leading-relaxed">
                  <span className="mt-0.5 shrink-0 text-muted">{r.icon}</span>
                  <span>{r.text}</span>
                </li>
              ))}
            </ul>
          </Section>

          <button
            type="button"
            onClick={() => void onLogout()}
            disabled={leaving}
            className="flex w-full items-center justify-center gap-2 rounded-3xl bg-surface py-4 text-sm font-semibold text-danger ring-1 ring-line hover:bg-surface-2 disabled:opacity-60"
          >
            <LogOut size={16} /> {leaving ? "Logging out…" : "Log out"}
          </button>
        </div>
      </main>
    </div>
  );
}
