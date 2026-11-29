"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

/** Escape / hardware Back closes the top-most panel. */
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const a = document.createElement("textarea");
      a.value = text;
      a.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(a);
      a.select();
      const ok = document.execCommand("copy");
      a.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function Act({ icon, label, onClick, disabled }: { icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="grid place-items-center gap-1 rounded-2xl bg-white/10 py-2.5 text-[11px] font-semibold hover:bg-white/20 disabled:opacity-40">
      {icon}
      {label}
    </button>
  );
}

/** `peek` keeps the sheet short and the backdrop light so you can watch the picture change while you pick. */
export function Sheet({ title, onClose, children, z = "z-40", peek = false }: { title: string; onClose: () => void; children: React.ReactNode; z?: string; peek?: boolean }) {
  useEscape(onClose);
  return (
    <div className={`absolute inset-0 ${z} flex flex-col justify-end ${peek ? "bg-black/10" : "bg-black/60"}`} onClick={onClose}>
      <div className={`${peek ? "max-h-[50%]" : "max-h-[80%]"} touch-pan-y overflow-y-auto overscroll-contain rounded-t-3xl bg-[#14141c] pb-safe-2`} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[#14141c] px-4 py-3">
          <b>{title}</b>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-white/10">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Bottom panel inside the camera: capped height, scrolls on its own and always has a Done button, so it can never push the camera away or trap you. */
export function PanelBox({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEscape(onClose);
  return (
    <div className="mb-2 overflow-hidden rounded-2xl bg-[#14141c]/95 ring-1 ring-white/10">
      <div className="flex items-center justify-between px-3 py-1.5">
        <b className="text-xs tracking-wide text-white/80">{title}</b>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="inline-flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 text-xs font-bold active:scale-95">
          <X className="size-3.5" /> Done
        </button>
      </div>
      <div className="max-h-[34dvh] touch-pan-y space-y-2 overflow-y-auto overscroll-contain px-3 pb-3 text-[11px]" style={{ WebkitOverflowScrolling: "touch" }}>
        {children}
      </div>
    </div>
  );
}
