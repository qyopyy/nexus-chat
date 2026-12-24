"use client";

import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The one Nexus button system (1.74.0). Every surface should reach for this
 * instead of hand-rolling padding/radius/state classes, so heights, radii,
 * font weight, pressed/disabled/loading states and focus rings stay identical
 * everywhere. Variants map onto the theme tokens, so themed surfaces (Drive
 * Vibely, Studio Vibely, …) restyle automatically.
 *
 * - primary:   filled accent, white text — the one main action per view
 * - secondary: filled hover surface — everyday actions
 * - outline:   transparent with a line border — quiet alternative next to primary
 * - ghost:     text-only until hovered — toolbars and menus
 * - danger:    filled red — destructive confirmations
 * - white:     filled white, black text — on gradients / dark hero panels
 */
export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "white";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-2 shadow-sm",
  secondary: "bg-hover text-txt hover:bg-active",
  outline: "border border-line text-txt hover:bg-hover",
  ghost: "text-sub hover:bg-hover hover:text-txt",
  danger: "bg-dnd text-white hover:brightness-110",
  white: "bg-white text-black hover:bg-white/90",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 px-3 text-xs",
  md: "h-10 gap-2 px-4 text-sm",
  lg: "h-11 gap-2 px-5 text-sm",
};

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** fully rounded (default — Nexus actions are pills) */
  pill?: boolean;
  loading?: boolean;
};

export default function Button({ variant = "primary", size = "md", pill = true, loading = false, disabled, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center font-semibold whitespace-nowrap transition select-none",
        "active:scale-[.98] disabled:pointer-events-none disabled:opacity-50",
        "focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:outline-none",
        pill ? "rounded-full" : "rounded-xl",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 shrink-0 animate-spin" />}
      {children}
    </button>
  );
}
