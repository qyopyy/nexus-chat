"use client";

// Cutroom's own buttons, sheets and small pieces (1.109.0). One set, used by every
// screen, so a button looks and behaves the same wherever it is: a visible keyboard
// focus ring, a touch target of 44 px on phones, a busy state, a label on every icon.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, EyeOff, Globe, LoaderCircle, Lock, RefreshCw, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { VISIBILITY, initials, type CutVisibility } from "@/lib/cutroomKit";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#c4a574] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070709]";
const PRESS = "transition duration-150 active:scale-[.97] motion-reduce:transition-none motion-reduce:active:scale-100";

type Variant = "primary" | "soft" | "outline" | "ghost" | "danger" | "dangerSolid";

const VARIANT: Record<Variant, string> = {
  primary: "bg-[#c4a574] text-black hover:bg-[#d4b888]",
  soft: "bg-white/[0.08] text-[#f4f1ea] hover:bg-white/[0.13]",
  outline: "border border-white/15 text-[#f4f1ea] hover:bg-white/[0.06]",
  ghost: "text-[#cfc8ba] hover:bg-white/[0.07] hover:text-[#f4f1ea]",
  danger: "border border-[#d98a8a]/40 text-[#eaa9a9] hover:bg-[#d98a8a]/10",
  dangerSolid: "bg-[#cf6f6f] text-black hover:bg-[#dc8383]",
};

type ButtonRest = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className" | "type">;

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden className={cn("size-4 animate-spin motion-reduce:animate-none", className)} />;
}

/** A text button. `busy` shows a spinner and stops a second press. */
export function Btn({
  variant = "soft",
  size = "sm",
  icon,
  busy,
  full,
  submit,
  children,
  className,
  disabled,
  ...rest
}: ButtonRest & { variant?: Variant; size?: "sm" | "md"; icon?: ReactNode; busy?: boolean; full?: boolean; /** submits the form it is in */ submit?: boolean; children: ReactNode; className?: string }) {
  return (
    <button
      type={submit ? "submit" : "button"}
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 rounded-full font-semibold disabled:pointer-events-none disabled:opacity-40",
        size === "md" ? "min-h-11 px-5 text-sm" : "min-h-9 px-3.5 text-xs max-md:min-h-11 max-md:px-4",
        full && "w-full",
        VARIANT[variant],
        FOCUS,
        PRESS,
        className,
      )}
    >
      {busy ? <Spinner className="size-3.5" /> : icon}
      {children}
    </button>
  );
}

/** A round icon button. The label is read out and shown on hover: an icon never stands alone. */
export function IconBtn({
  label,
  children,
  pressed,
  tone = "default",
  size = "md",
  busy,
  className,
  disabled,
  ...rest
}: ButtonRest & { label: string; children: ReactNode; pressed?: boolean; tone?: "default" | "gold" | "danger"; size?: "sm" | "md" | "lg"; busy?: boolean; className?: string }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "grid shrink-0 select-none place-items-center rounded-full disabled:pointer-events-none disabled:opacity-35",
        size === "lg" ? "size-12" : size === "sm" ? "size-8 max-md:size-11" : "size-10 max-md:size-11",
        pressed
          ? "bg-[#c4a574]/18 text-[#c4a574]"
          : tone === "gold"
            ? "text-[#c4a574] hover:bg-[#c4a574]/12"
            : tone === "danger"
              ? "text-[#eaa9a9] hover:bg-[#d98a8a]/12"
              : "text-[#cfc8ba] hover:bg-white/[0.08] hover:text-[#f4f1ea]",
        FOCUS,
        PRESS,
        className,
      )}
    >
      {busy ? <Spinner /> : children}
    </button>
  );
}

/** A filter that is on or off, with an optional count. */
export function Chip({ active, onClick, children, count, icon, ...rest }: ButtonRest & { active: boolean; children: ReactNode; count?: number; icon?: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex min-h-8 shrink-0 select-none items-center gap-1.5 rounded-full px-3 text-xs font-semibold max-md:min-h-11 max-md:px-3.5",
        active ? "bg-[#c4a574] text-black" : "bg-white/[0.06] text-[#cfc8ba] hover:bg-white/[0.11]",
        FOCUS,
        PRESS,
      )}
    >
      {icon}
      {children}
      {count != null && <span className={cn("tabular-nums", active ? "text-black/60" : "text-[#8a8478]")}>{count}</span>}
    </button>
  );
}

/** One choice out of a few, as a row of buttons. Arrow keys move the choice, as in any radio group. */
export function Segmented<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: { id: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; testId?: string }) {
  const move = (dir: -1 | 1) => {
    const at = options.findIndex((o) => o.id === value);
    onChange(options[(at + dir + options.length) % options.length].id);
  };
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className="inline-flex max-w-full rounded-full bg-white/[0.06] p-0.5">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-value={o.id}
            onClick={() => onChange(o.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(-1);
              }
            }}
            className={cn(
              "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold max-md:min-h-11 max-md:min-w-11",
              on ? "bg-[#c4a574] text-black" : "text-[#cfc8ba] hover:text-[#f4f1ea]",
              FOCUS,
              PRESS,
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A sheet: slides up from the bottom on a phone, sits in the middle on a wide screen.
 * Escape and a tap outside close it; focus goes in when it opens and back where it was after.
 */
export function CutSheet({ open, title, onClose, children, footer, testId, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; testId?: string; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const stops = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", key, true);
    // at once, not on a timer: whatever is typed next has to land in the sheet, after the selection is made
    const el = panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current;
    el?.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement) el.select();
    return () => {
      document.removeEventListener("keydown", key, true);
      before?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[58] flex items-end justify-center md:items-center md:p-6" data-cut-sheet data-testid={testId}>
      <div className="absolute inset-0 animate-fade bg-black/65 motion-reduce:animate-none" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[88dvh] w-full animate-sheet flex-col rounded-t-3xl border border-white/10 bg-[#171411] text-[#f4f1ea] shadow-2xl outline-none motion-reduce:animate-none md:animate-fade md:rounded-3xl",
          wide ? "md:max-w-xl" : "md:max-w-md",
        )}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.07] py-2 pr-2 pl-5">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-base font-semibold">
            {title}
          </h2>
          <IconBtn label="Close" onClick={onClose} data-sheet-close>
            <X className="size-5" />
          </IconBtn>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-white/[0.07] px-5 pt-3 pb-safe-4">{footer}</div>}
        {!footer && <div className="pb-safe" />}
      </div>
    </div>,
    document.body,
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** shown as ticked: the choice that is already in force */
  checked?: boolean;
  /** start a new group above this item */
  divider?: boolean;
  onSelect: () => void;
}

/** A list of things to do with one item: every action has its name next to its icon. */
export function MenuSheet({ open, title, items, onClose, testId }: { open: boolean; title: string; items: MenuItem[]; onClose: () => void; testId?: string }) {
  return (
    <CutSheet open={open} title={title} onClose={onClose} testId={testId}>
      <div className="-mx-2 -my-1">
        {items.map((item) => (
          <div key={item.id}>
            {item.divider && <div className="mx-2 my-1.5 h-px bg-white/[0.07]" />}
            <button
              type="button"
              disabled={item.disabled}
              data-menu-item={item.id}
              onClick={() => {
                onClose();
                item.onSelect();
              }}
              className={cn(
                "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium disabled:opacity-40",
                item.danger ? "text-[#eaa9a9] hover:bg-[#d98a8a]/10" : "text-[#f4f1ea] hover:bg-white/[0.07]",
                FOCUS,
              )}
            >
              <span className={cn("grid size-5 shrink-0 place-items-center", item.danger ? "text-[#eaa9a9]" : "text-[#c4a574]")}>{item.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.label}</span>
                {item.hint && <span className="block truncate text-xs font-normal text-[#8a8478]">{item.hint}</span>}
              </span>
              {item.checked && <Check aria-label="Current" className="size-4 text-[#c4a574]" />}
            </button>
          </div>
        ))}
      </div>
    </CutSheet>
  );
}

/** "Are you sure?", in the app's own words instead of the browser's box. */
export function ConfirmSheet({
  open,
  title,
  body,
  confirmLabel,
  danger,
  typeToConfirm,
  onConfirm,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** ask for this word to be typed first: for the things that cannot be undone and cost the most */
  typeToConfirm?: string;
  onConfirm: () => Promise<unknown> | unknown;
  onClose: () => void;
  testId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  useEffect(() => {
    if (open) setTyped("");
  }, [open]);
  const ready = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase();
  const go = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <CutSheet
      open={open}
      title={title}
      onClose={busy ? () => {} : onClose}
      testId={testId}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Btn>
          <Btn variant={danger ? "dangerSolid" : "primary"} busy={busy} disabled={!ready} onClick={go} data-confirm>
            {confirmLabel}
          </Btn>
        </>
      }
    >
      <div className="text-sm leading-relaxed text-[#cfc8ba]">{body}</div>
      {typeToConfirm && (
        <label className="mt-4 block text-xs text-[#8a8478]">
          Type <span className="font-semibold text-[#f4f1ea]">{typeToConfirm}</span> to go ahead
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void go()}
            data-autofocus
            autoComplete="off"
            className={cn("mt-1.5 w-full rounded-xl border border-white/12 bg-black/30 px-3 py-2.5 text-sm text-[#f4f1ea]", FOCUS)}
          />
        </label>
      )}
    </CutSheet>
  );
}

/** Ask for one line of text. Enter confirms; the sheet stays open if `onSubmit` returns false. */
export function PromptSheet({
  open,
  title,
  label,
  initial = "",
  placeholder,
  maxLength = 120,
  confirmLabel,
  allowEmpty,
  suggestions,
  note,
  onSubmit,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  maxLength?: number;
  confirmLabel: string;
  allowEmpty?: boolean;
  suggestions?: string[];
  note?: string;
  onSubmit: (value: string) => Promise<boolean | void> | boolean | void;
  onClose: () => void;
  testId?: string;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);
  const ready = allowEmpty || value.trim().length > 0;
  const go = async (text = value) => {
    if (busy || !(allowEmpty || text.trim())) return;
    setBusy(true);
    try {
      const ok = await onSubmit(text.trim());
      if (ok !== false) onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <CutSheet
      open={open}
      title={title}
      onClose={onClose}
      testId={testId}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Btn>
          <Btn variant="primary" busy={busy} disabled={!ready} onClick={() => void go()} data-confirm>
            {confirmLabel}
          </Btn>
        </>
      }
    >
      <label className="block text-xs text-[#8a8478]">
        {label}
        <input
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, maxLength))}
          onKeyDown={(e) => e.key === "Enter" && void go()}
          placeholder={placeholder}
          data-autofocus
          autoComplete="off"
          enterKeyHint="done"
          className={cn("mt-1.5 w-full rounded-xl border border-white/12 bg-black/30 px-3 py-2.5 text-base text-[#f4f1ea] md:text-sm", FOCUS)}
        />
      </label>
      <div className="mt-1.5 flex justify-between gap-3 text-[11px] text-[#8a8478]">
        <span>{note}</span>
        <span className="tabular-nums">
          {value.length}/{maxLength}
        </span>
      </div>
      {suggestions && suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <Chip key={s} active={value.trim() === s} onClick={() => void go(s)} data-suggestion={s}>
              {s}
            </Chip>
          ))}
        </div>
      )}
    </CutSheet>
  );
}

/** Grey bars where a list is about to be: shows that something is on its way, and roughly what. */
export function SkeletonRows({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2" data-skeleton>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl border border-white/[0.05] p-3 motion-safe:animate-pulse">
          <div className="size-12 shrink-0 rounded-xl bg-white/[0.07]" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 rounded bg-white/[0.08]" style={{ width: `${62 - i * 9}%` }} />
            <div className="h-2.5 w-2/5 rounded bg-white/[0.05]" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Nothing here yet: say what goes here and offer the way to put it there. */
export function Empty({ icon, title, body, children, testId }: { icon: ReactNode; title: string; body?: string; children?: ReactNode; testId?: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-white/12 px-6 py-12 text-center" data-testid={testId}>
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#c4a574]/12 text-[#c4a574]">{icon}</div>
      <p className="mt-4 font-semibold text-[#f4f1ea]">{title}</p>
      {body && <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#8a8478]">{body}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

/** Loading failed: say so, show why, and offer another go (never an endless "Loading…"). */
export function LoadError({ what, error, onRetry }: { what: string; error: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-3xl border border-[#d98a8a]/30 bg-[#d98a8a]/[0.06] px-5 py-8 text-center" data-load-error>
      <AlertCircle className="mx-auto size-6 text-[#eaa9a9]" />
      <p className="mt-3 font-semibold text-[#f4f1ea]">{what} did not load</p>
      <p className="mx-auto mt-1 max-w-sm text-sm break-words text-[#8a8478]">{error}</p>
      <Btn className="mt-4" variant="outline" icon={<RefreshCw className="size-3.5" />} onClick={onRetry} data-retry>
        Try again
      </Btn>
    </div>
  );
}

/** A cut's cover: its colour and the first letters of its title. */
export function Cover({ title, color, className, children }: { title: string; color: string; className?: string; children?: ReactNode }) {
  return (
    <span aria-hidden className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-xl font-serif font-semibold text-white/90", className)} style={{ background: `linear-gradient(150deg, ${color}, #15120f 115%)` }}>
      {children ?? initials(title)}
    </span>
  );
}

export function VisBadge({ visibility, className }: { visibility: CutVisibility; className?: string }) {
  const Icon = visibility === "public" ? Globe : visibility === "unlisted" ? EyeOff : Lock;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium", visibility === "public" ? "text-[#9fc3a0]" : "text-[#8a8478]", className)} data-visibility={visibility}>
      <Icon className="size-3" />
      {VISIBILITY[visibility].label}
    </span>
  );
}

export function Stat({ value, label, onClick, active }: { value: string | number; label: string; onClick?: () => void; active?: boolean }) {
  const body = (
    <>
      <span className="block font-serif text-2xl leading-none tabular-nums text-[#f4f1ea]">{value}</span>
      <span className="mt-1 block text-[11px] text-[#8a8478]">{label}</span>
    </>
  );
  const box = "rounded-2xl border px-3 py-2.5 text-left";
  if (!onClick) return <div className={cn(box, "border-white/[0.07]")}>{body}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cn(box, active ? "border-[#c4a574]/60 bg-[#c4a574]/10" : "border-white/[0.07] hover:bg-white/[0.04]", FOCUS, PRESS)}>
      {body}
    </button>
  );
}

/** Copy text; true when it worked. Falls back to the older way where the modern one is refused. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Copy and say so. When the device refuses, say that instead of claiming it worked. */
export async function copyOut(text: string, done: string): Promise<boolean> {
  const ok = await copyText(text);
  toast(ok ? done : "Copying is blocked here. Select the text and copy it by hand.", ok ? "success" : "error");
  return ok;
}

/** Whether this device has a share sheet for a link. Read after mount, so the server's page and the device's agree. */
export function useCanShare(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => setCan(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  return can;
}

/** Hand a link to the device's share sheet. False when there is none or the person backed out. */
export async function shareOut(data: { title: string; text?: string; url: string }): Promise<boolean> {
  try {
    await navigator.share(data);
    return true;
  } catch {
    return false;
  }
}

/** The current time, refreshed every half minute, so "5 min ago" does not go stale on an open screen. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** True when a key press belongs to whatever has the focus (typing, a slider, an open sheet), not to a shortcut. */
export function keyIsTaken(e: KeyboardEvent): boolean {
  if (e.defaultPrevented) return true;
  if (document.querySelector('[role="dialog"]')) return true;
  const el = e.target as HTMLElement | null;
  if (!el || !el.closest) return false;
  if (el.closest('input, textarea, select, [contenteditable="true"], [role="slider"], [role="radio"]')) return true;
  return (e.key === " " || e.key === "Enter") && !!el.closest("button, a, summary");
}

export const inputClass = cn("w-full rounded-xl border border-white/12 bg-black/30 px-3 py-2.5 text-base text-[#f4f1ea] placeholder:text-[#8a8478]/70 md:text-sm", FOCUS);
export const selectClass = cn("min-h-9 rounded-full border border-white/12 bg-[#12100e] px-3 text-xs font-semibold text-[#f4f1ea] max-md:min-h-11", FOCUS);
export const focusRing = FOCUS;
