import { useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  autoComplete: "current-password" | "new-password";
  /** Visual style: "night" for the login page, "app" elsewhere. */
  variant?: "night" | "app";
  revealed?: boolean;
  onRevealChange?: (v: boolean) => void;
}

export function PasswordField({ label, variant = "app", revealed, onRevealChange, className = "", ...rest }: Props) {
  const id = useId();
  const [ownShow, setOwnShow] = useState(false);
  const show = revealed ?? ownShow;
  const setShow = onRevealChange ?? setOwnShow;

  const field =
    variant === "night"
      ? "bg-white/[0.06] text-white placeholder:text-white/35 ring-white/10 focus:ring-rose-300/60"
      : "bg-surface-2 text-fg placeholder:text-muted ring-line focus:ring-accent";

  return (
    <div className={className}>
      <label htmlFor={id} className={`mb-1.5 block text-xs font-medium tracking-wide ${variant === "night" ? "text-white/60" : "text-muted"}`}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`w-full rounded-2xl py-3 pl-4 pr-12 text-[15px] outline-none ring-1 transition focus:ring-2 ${field}`}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          className={`absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-2xl ${variant === "night" ? "text-white/50 hover:text-white" : "text-muted hover:text-fg"}`}
          aria-label={show ? "Hide password" : "Show password"}
          aria-controls={id}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
