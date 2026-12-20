"use client";

import type { ReactNode } from "react";
import { CopyBtn, field, label } from "@/components/apps/pro/kit";

export { CopyBtn, field, label };
export const btn = "rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
export const ghost = "rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";
export const card = "rounded-2xl bg-side p-4 sm:p-5";

export function Tool({ id, emoji, title, blurb, children }: { id: string; emoji: string; title: string; blurb: string; children: ReactNode }) {
  return (
    <section id={id} className={`${card} scroll-mt-24`}>
      <h2 className="text-lg font-bold">{emoji} {title}</h2>
      <p className="mb-4 mt-1 text-sm text-sub">{blurb}</p>
      {children}
    </section>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

export function StatRow({ stats }: { stats: [string, ReactNode][] }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {stats.map(([k, v]) => (
        <div key={k} className="rounded-xl bg-black/25 px-3 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sub">{k}</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums">{v}</div>
        </div>
      ))}
    </div>
  );
}

export function ExportBox({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={label}>{title}</span>
        <CopyBtn text={text}>Copy</CopyBtn>
      </div>
      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-black/25 px-3 py-2.5 text-sm">{text}</pre>
    </div>
  );
}
