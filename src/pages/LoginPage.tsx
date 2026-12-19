import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { ArrowRight, Heart, KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { authErrorMessage, useAuth } from "../auth/AuthContext";
import { PasswordField } from "../components/PasswordField";
import { StarField } from "../components/StarField";

type Mode = "signin" | "reset" | "reset-sent";

const fieldClass =
  "w-full rounded-2xl bg-white/[0.06] py-3 pl-4 pr-4 text-[15px] text-white outline-none ring-1 ring-white/10 transition placeholder:text-white/35 focus:ring-2 focus:ring-rose-300/60";

export default function LoginPage() {
  const { user, ready, login, requestReset } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shakeKey, setShakeKey] = useState(0);

  if (ready && user) return <Navigate to="/chat" replace />;

  const fail = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
  };

  const onSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return fail("Enter your email and password.");
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      navigate("/chat", { replace: true });
    } catch (err) {
      fail(authErrorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  const onReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return fail("Enter the email you sign in with.");
    setBusy(true);
    setError("");
    try {
      await requestReset(email);
      setMode("reset-sent");
    } catch (err) {
      fail(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="night-sky relative flex min-h-full items-center justify-center overflow-hidden px-5 py-10 text-white">
      <StarField />

      <div className="relative z-10 w-full max-w-[400px]">
        {/* Lockup */}
        <header className="animate-float-up mb-8 text-center">
          <p className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.22em] text-white/70 ring-1 ring-white/10">
            <Heart size={11} className="fill-rose-400 text-rose-400" /> OURchat
          </p>
          <h1 className="font-serif text-[44px] font-light leading-none tracking-tight sm:text-[52px]">
            <span className="italic">Romeo</span>
            <Heart
              className="animate-heart mx-3 inline-block -translate-y-1.5 fill-rose-500 text-rose-500 drop-shadow-[0_0_14px_rgba(244,63,94,0.7)]"
              size={28}
              aria-label="and"
            />
            <span className="italic">Juliet</span>
          </h1>
          <blockquote className="mx-auto mt-5 max-w-[300px] font-serif text-[15px] italic leading-relaxed text-white/60">
            “My bounty is as boundless as the sea, my love as deep.”
          </blockquote>
        </header>

        {/* Card */}
        <section
          key={shakeKey}
          className={`animate-float-up rounded-[28px] bg-gradient-to-br from-rose-400/40 via-white/10 to-violet-400/40 p-px shadow-[0_30px_80px_-20px_rgba(139,92,246,0.45)] ${shakeKey ? "animate-shake" : ""}`}
          style={{ animationDelay: shakeKey ? "0s" : "0.12s" }}
        >
          <div className="rounded-[27px] bg-[#0f0c1a]/95 p-6 backdrop-blur-xl sm:p-7">
            {mode === "signin" && (
              <form onSubmit={onSignIn} noValidate>
                <h2 className="text-lg font-semibold">Welcome back</h2>
                <p className="mt-0.5 text-sm text-white/55">Sign in to your private space.</p>

                <div className="mt-6 space-y-4">
                  <div>
                    <label htmlFor="email" className="mb-1.5 block text-xs font-medium tracking-wide text-white/60">Email</label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={fieldClass}
                      placeholder="you@example.com"
                    />
                  </div>
                  <PasswordField
                    label="Password"
                    name="password"
                    variant="night"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                  />
                </div>

                {error && (
                  <p role="alert" className="mt-4 rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-400/30">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="group mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-violet-500 py-3.5 text-[15px] font-semibold shadow-lg shadow-rose-900/40 transition hover:brightness-110 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="animate-spin" size={18} /> : <>Sign in <ArrowRight size={17} className="transition group-hover:translate-x-0.5" /></>}
                </button>

                <button
                  type="button"
                  onClick={() => { setMode("reset"); setError(""); }}
                  className="mx-auto mt-4 block text-sm text-white/55 underline-offset-4 hover:text-white hover:underline"
                >
                  Forgot password?
                </button>
              </form>
            )}

            {mode === "reset" && (
              <form onSubmit={onReset} noValidate>
                <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
                  <KeyRound size={18} className="text-rose-300" />
                </div>
                <h2 className="mt-3 text-lg font-semibold">Reset your password</h2>
                <p className="mt-0.5 text-sm text-white/55">We'll email you a link to choose a new one.</p>
                <div className="mt-6">
                  <label htmlFor="reset-email" className="mb-1.5 block text-xs font-medium tracking-wide text-white/60">Email</label>
                  <input
                    id="reset-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={fieldClass}
                    placeholder="you@example.com"
                  />
                </div>
                {error && <p role="alert" className="mt-4 rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-400/30">{error}</p>}
                <button type="submit" disabled={busy} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-violet-500 py-3.5 text-[15px] font-semibold transition hover:brightness-110 disabled:opacity-60">
                  {busy ? <Loader2 className="animate-spin" size={18} /> : "Send reset link"}
                </button>
                <button type="button" onClick={() => { setMode("signin"); setError(""); }} className="mx-auto mt-4 block text-sm text-white/55 hover:text-white">
                  Back to sign in
                </button>
              </form>
            )}

            {mode === "reset-sent" && (
              <div className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
                  <Mail size={20} className="text-rose-300" />
                </div>
                <h2 className="mt-4 text-lg font-semibold">Check your inbox</h2>
                <p className="mt-1 text-sm leading-relaxed text-white/60">
                  If that address has an account, a reset link is on its way. Choose a password you don't use anywhere else.
                </p>
                <button type="button" onClick={() => { setMode("signin"); setPassword(""); }} className="mt-6 w-full rounded-2xl bg-white/[0.08] py-3 text-sm font-medium ring-1 ring-white/10 hover:bg-white/[0.12]">
                  Back to sign in
                </button>
              </div>
            )}
          </div>
        </section>

        <footer className="animate-float-up mt-6 space-y-1.5 text-center text-xs text-white/45" style={{ animationDelay: "0.24s" }}>
          <p>A private space for two. Messages fade after 24 hours unless you star them.</p>
          <p className="inline-flex items-center gap-1"><Lock size={11} /> No sign-ups. Just the two of us.</p>
        </footer>
      </div>
    </main>
  );
}
