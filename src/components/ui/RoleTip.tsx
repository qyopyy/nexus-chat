"use client";

import { useId, useState } from "react";

/** Role icon and name. Hover on a computer, or tap on a phone, to read what the role does. */
export default function RoleTip({ icon, label, text, color }: { icon: string; label: string; text: string; color?: string }) {
  const [open, setOpen] = useState(false);
  const tip = useId();
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-1 text-xs font-bold"
        style={{ color: color || "inherit" }}
        aria-describedby={open ? tip : undefined}
        aria-expanded={open}
      >
        {icon ? <span aria-hidden>{icon}</span> : null} {label}
      </button>
      {open && text && (
        <span id={tip} role="tooltip" className="absolute top-full left-0 z-30 mt-1 w-56 rounded-xl bg-black px-3 py-2 text-left text-[11px] leading-snug font-normal text-white shadow-xl">
          {text}
        </span>
      )}
    </span>
  );
}
