"use client";
import type { CSSProperties, ReactNode } from "react";

export const head: CSSProperties = { fontFamily: "var(--k-head)", textTransform: "var(--k-head-case)" as CSSProperties["textTransform"], letterSpacing: "var(--k-head-track)" };

export function Card({ children, className = "", style, role }: { children: ReactNode; className?: string; style?: CSSProperties; role?: string }) {
  return (
    <div role={role} className={`border p-4 ${className}`} style={{ background: "var(--k-surface)", borderColor: "var(--k-line)", borderRadius: "var(--k-radius)", boxShadow: "0 1px 0 rgba(255,255,255,.04) inset, 0 12px 28px -18px rgba(0,0,0,.8)", ...style }}>
      {children}
    </div>
  );
}

export function Title({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="text-[13px] font-bold" style={{ ...head, color: "var(--k-sub)" }}>
        {children}
      </h2>
      {right}
    </div>
  );
}

export function Chip({ active, onClick, children, label }: { active?: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className="shrink-0 border px-3 py-1.5 text-xs font-bold transition active:scale-95"
      style={{
        borderRadius: "var(--k-radius)",
        borderColor: active ? "var(--k-accent)" : "var(--k-line)",
        background: active ? "var(--k-accent)" : "transparent",
        color: active ? "var(--k-on-accent)" : "var(--k-text)",
      }}
    >
      {children}
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center text-sm" style={{ color: "var(--k-sub)" }}>
      {children}
    </div>
  );
}

/** A mark in a square, coloured by value. */
export function Mark({ value, text, color, size = 36 }: { value: number | null; text?: string | null; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center font-black"
      style={{ width: size, height: size, borderRadius: "var(--k-radius)", background: color, color: "#000", fontSize: size * 0.5, ...head }}
    >
      {value ?? (text ? text.slice(0, 1) : "–")}
    </span>
  );
}

/** Tiny line chart of the running average. */
export function Spark({ points, color, w = 300, h = 80 }: { points: number[]; color: string; w?: number; h?: number }) {
  if (points.length < 2) return null;
  const lo = Math.min(...points) - 0.1;
  const hi = Math.max(...points) + 0.1;
  const x = (i: number) => (i / (points.length - 1)) * (w - 8) + 4;
  const y = (v: number) => h - 6 - ((v - lo) / (hi - lo || 1)) * (h - 12);
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${x(points.length - 1).toFixed(1)} ${h} L${x(0).toFixed(1)} ${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="block w-full" role="img" aria-label="average over time">
      <path d={area} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r={4} fill={color} />
    </svg>
  );
}
