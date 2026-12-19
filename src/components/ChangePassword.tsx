import { useMemo, useState, type FormEvent } from "react";
import { Check, Loader2, ShieldCheck, Wand2 } from "lucide-react";
import { authErrorMessage, useAuth } from "../auth/AuthContext";
import { breachCount } from "../lib/breach";
import { checkPassword, generatePassword } from "../lib/password";
import { PasswordField } from "./PasswordField";
import { StrengthMeter } from "./StrengthMeter";
import { useToast } from "./Toast";

export function ChangePassword() {
  const { user, changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const check = useMemo(() => checkPassword(next, { email: user?.email, displayName: user?.displayName }), [next, user]);

  const suggest = () => {
    const pw = generatePassword();
    setNext(pw);
    setConfirmPw(pw);
    setReveal(true);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setDone(false);
    if (!current) return setError("Enter your current password.");
    if (!check.ok) return setError(check.issues[0] ?? "Choose a stronger password.");
    if (next !== confirmPw) return setError("The new passwords don't match.");
    if (next === current) return setError("Choose a password different from the current one.");

    setBusy(true);
    try {
      const seen = await breachCount(next);
      if (seen && seen > 0) {
        setError(`That password has appeared in ${seen.toLocaleString()} data breaches. Choose a different one.`);
        return;
      }
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirmPw("");
      setReveal(false);
      setDone(true);
      toast("Password changed. Save it when your browser asks.");
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {/* Lets password managers attach the new password to the right account. */}
      <input type="text" name="username" autoComplete="username" value={user?.email ?? ""} readOnly hidden />

      <PasswordField label="Current password" name="current-password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />

      <div>
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          revealed={reveal}
          onRevealChange={setReveal}
          minLength={12}
        />
        <StrengthMeter check={check} empty={next.length === 0} />
        <button type="button" onClick={suggest} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline">
          <Wand2 size={13} /> Suggest a strong password
        </button>
      </div>

      <PasswordField
        label="Confirm new password"
        name="confirm-password"
        autoComplete="new-password"
        value={confirmPw}
        onChange={(e) => setConfirmPw(e.target.value)}
        revealed={reveal}
        onRevealChange={setReveal}
      />

      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger ring-1 ring-danger/30">{error}</p>}
      {done && <p role="status" className="inline-flex items-center gap-1.5 text-sm text-emerald-500"><Check size={15} /> Password changed.</p>}

      <button type="submit" disabled={busy} className="bg-accent-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-60">
        {busy ? <Loader2 size={16} className="animate-spin" /> : <><ShieldCheck size={16} /> Change password</>}
      </button>
      <p className="text-xs leading-relaxed text-muted">
        New passwords need 12+ characters, can't include your name or email, and are checked against known data breaches.
        Only the first 5 characters of a one-way hash leave your device for that check.
      </p>
    </form>
  );
}
