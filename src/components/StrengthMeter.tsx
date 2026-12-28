import type { PasswordCheck } from "../lib/password";

const LABELS = ["Too weak", "Weak", "Okay", "Strong", "Very strong"];
const COLORS = ["bg-danger", "bg-danger", "bg-amber-400", "bg-emerald-400", "bg-emerald-500"];

export function StrengthMeter({ check, empty }: { check: PasswordCheck; empty: boolean }) {
  if (empty) return null;
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.max(1, check.score) ? COLORS[check.score] : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-1.5 text-xs text-muted">
        <span className="font-medium text-fg">{LABELS[check.score]}</span>
        {check.issues.length > 0 && <> · {check.issues[0]}</>}
      </p>
    </div>
  );
}
