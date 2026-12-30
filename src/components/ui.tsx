import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./Icon";

/* ------------------------------------------------------------------ */
/* Buttons                                                            */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "dark" | "outline" | "ghost" | "soft" | "danger" | "dark-ghost";
type ButtonSize = "sm" | "md" | "lg";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-rust text-white shadow-[0_10px_24px_-12px_rgba(201,80,42,0.8)] hover:bg-rust-dark",
  dark: "bg-ink text-paper-light hover:bg-ink-soft",
  outline: "border border-line bg-paper-light/70 text-ink hover:border-ink/35 hover:bg-paper-light",
  ghost: "text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
  soft: "bg-rust-soft text-rust-dark hover:bg-rust/15",
  danger: "border border-danger/25 bg-paper-light/60 text-danger hover:bg-danger-soft",
  "dark-ghost": "text-paper/70 hover:bg-white/10 hover:text-white",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 px-3 text-[12px]",
  md: "h-10 gap-2 px-4 text-[13px]",
  lg: "h-12 gap-2.5 px-6 text-[14px]",
};

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  full?: boolean;
}

export function Button({ variant = "primary", size = "md", icon, iconRight, full, className, children, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-bold tracking-[0.01em] transition-all duration-200 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none",
        buttonVariants[variant],
        buttonSizes[size],
        full && "w-full",
        className,
      )}
      {...props}
    >
      {icon ? <Icon name={icon} size={size === "lg" ? 18 : 16} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={size === "lg" ? 18 : 16} /> : null}
    </button>
  );
}

export interface IconButtonProps extends ComponentProps<"button"> {
  icon: IconName;
  label: string;
  tone?: "light" | "dark" | "bare";
  active?: boolean;
  size?: "sm" | "md";
}

export function IconButton({ icon, label, tone = "light", active, size = "md", className, type = "button", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35",
        size === "md" ? "h-9 w-9" : "h-8 w-8",
        tone === "light" && "border border-line bg-paper-light/70 text-ink-soft hover:border-ink/30 hover:bg-paper-light hover:text-ink",
        tone === "bare" && "text-ink-soft hover:bg-ink/[0.07] hover:text-ink",
        tone === "dark" && "text-paper/70 hover:bg-white/10 hover:text-white",
        active && (tone === "dark" ? "bg-white/15 text-white" : "border-rust/40 bg-rust-soft text-rust-dark"),
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={size === "md" ? 17 : 15} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Surfaces & typography                                              */
/* ------------------------------------------------------------------ */

export function Card({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-line/80 bg-paper-light/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_24px_50px_-38px_rgba(27,26,23,0.45)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

type BadgeTone = "neutral" | "rust" | "moss" | "gold" | "indigo" | "danger" | "warn" | "dark";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line bg-paper/70 text-ink-soft",
  rust: "border-rust/25 bg-rust-soft text-rust-dark",
  moss: "border-moss/20 bg-moss-soft text-moss",
  gold: "border-gold/25 bg-gold-soft text-[#74561f]",
  indigo: "border-indigo/20 bg-indigo-soft text-indigo",
  danger: "border-danger/20 bg-danger-soft text-danger",
  warn: "border-warn/20 bg-warn-soft text-warn",
  dark: "border-white/10 bg-white/10 text-paper-light",
};

export interface BadgeProps extends ComponentProps<"span"> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[10.5px] font-bold leading-none tracking-[0.03em]",
        badgeTones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export interface PageHeaderProps {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-4", className)}>
      <div className="max-w-3xl">
        <p className="eyebrow text-rust">{eyebrow}</p>
        <h1 className="mt-2 font-display text-[30px] font-semibold leading-[1.06] tracking-[-0.02em] text-ink sm:text-[38px]">{title}</h1>
        {description ? <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-ink-soft">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-muted", className)}>{children}</p>;
}

export function ProgressBar({ value, className, barClassName, label }: { value: number; className?: string; barClassName?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label ?? "Progress"}
    >
      <div className={cn("h-full rounded-full bg-rust transition-[width] duration-500", barClassName)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-paper-light px-1.5 font-sans text-[10px] font-bold text-ink-soft">{children}</kbd>;
}

export const inputClass =
  "h-10 w-full rounded-xl border border-line bg-paper-light/80 px-3 text-[13px] font-medium text-ink placeholder:text-muted/60 transition-colors hover:border-ink/25 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/15 disabled:opacity-50";

export const textareaClass =
  "w-full rounded-2xl border border-line bg-paper-light/80 p-4 text-[14px] leading-relaxed text-ink placeholder:text-muted/60 transition-colors hover:border-ink/25 focus:border-rust focus:outline-none focus:ring-2 focus:ring-rust/15";

export const selectClass =
  "h-10 w-full appearance-none rounded-xl border border-line bg-paper-light/80 px-3 text-[13px] font-semibold text-ink transition-colors hover:border-ink/25 focus:border-rust focus:outline-none disabled:opacity-50";

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-line/80", className)} />;
}

export function SelectChevron({ className }: { className?: string }) {
  return (
    <span className={cn("pointer-events-none absolute inset-y-0 end-3 flex items-center text-muted", className)} aria-hidden>
      <Icon name="chevronDown" size={15} />
    </span>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3", disabled && "cursor-not-allowed opacity-50")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors",
          checked ? "border-moss bg-moss" : "border-line bg-paper-deep",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 block h-3.5 w-3.5 -translate-y-1/2 rounded-full bg-paper-light shadow-sm transition-all",
            checked ? "start-[18px]" : "start-[2px]",
          )}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-bold leading-snug text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-[11.5px] leading-relaxed text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

export function EmptyState({
  icon = "pen",
  title,
  body,
  action,
  className,
}: {
  icon?: IconName;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-[22px] border border-dashed border-line bg-paper-light/45 px-6 py-12 text-center", className)}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-paper-light text-rust">
        <Icon name={icon} size={20} />
      </span>
      <p className="mt-4 font-display text-xl font-semibold tracking-tight">{title}</p>
      {body ? <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-ink-soft">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Brand({ tone = "dark", compact = false, className }: { tone?: "dark" | "light"; compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className={cn("relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]", tone === "dark" ? "bg-rust text-paper-light" : "bg-rust text-white")}>
        <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
          <path d="M7.5 23.5c3.7-.5 6-2 8.2-4.8l7.4-10 3.3 2.4-7.5 10.4c-1.4 2.3-1.8 4-1.2 6.5-4.2-.7-7.8-2-10.2-4.5Z" fill="currentColor" />
          <circle cx="8.4" cy="24.2" r="2.3" fill="#1b1a17" />
          <path d="M17.4 9.6l3.4 2.5" stroke="#c9502a" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </span>
      {!compact ? (
        <span className="leading-none">
          <span className={cn("block font-display text-[22px] font-semibold tracking-[-0.025em]", tone === "dark" ? "text-paper-light" : "text-ink")}>Qalam</span>
          <span className={cn("mt-1 block text-[9px] font-bold uppercase tracking-[0.24em]", tone === "dark" ? "text-paper/45" : "text-muted")}>Handwriting → type</span>
        </span>
      ) : null}
    </div>
  );
}
