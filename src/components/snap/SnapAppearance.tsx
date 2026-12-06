"use client";

import { useState, type CSSProperties } from "react";
import { Check, ChevronDown, Palette, RotateCcw } from "lucide-react";
import { THEMES, THEME_GROUPS } from "@/lib/theme";

type Selection = { theme: string; accent: string };
const tokenNames: Record<string, string> = { accent2: "accent-2", bubbleMe: "bubble-me" };
const inherit: Selection = { theme: "", accent: "" };

function readSelection(key: string): Selection {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    return {
      theme: typeof saved?.theme === "string" && Object.hasOwn(THEMES, saved.theme) ? saved.theme : "",
      accent: /^#[\da-f]{6}$/i.test(saved?.accent ?? "") ? saved.accent : "",
    };
  } catch { return inherit; }
}

function buttonText(hex: string) {
  const linear = [1,3,5].map(i => {
    const channel = parseInt(hex.slice(i,i+2),16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]*0.2126 + linear[1]*0.7152 + linear[2]*0.0722 > 0.179 ? "#000" : "#fff";
}

export function useSnapAppearance(account: string) {
  const key = `nx.snap.appearance.${account}`;
  const [selection, set] = useState(() => readSelection(key));
  const select = (next: Selection) => {
    set(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Still applies for this session. */ }
  };
  const colors = THEMES[selection.theme]?.colors;
  const vars: Record<string,string> = {};
  if (colors) {
    for (const [name,color] of Object.entries(colors)) {
      vars["--color-" + (tokenNames[name] || name)] = color;
    }
  }
  if (selection.accent) vars["--color-accent"] = vars["--color-accent-2"] = selection.accent;
  const accent = selection.accent || colors?.accent;
  if (accent) vars["--snap-on-accent"] = buttonText(accent);
  if (colors) vars["--snap-on-bubble-me"] = buttonText(colors.bubbleMe);
  return { selection, select, style: vars as CSSProperties };
}

export default function SnapAppearance({ selection, select }: Pick<ReturnType<typeof useSnapAppearance>, "selection" | "select">) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(() => THEME_GROUPS.find(g => g.themes.includes(selection.theme)) || THEME_GROUPS[0]);
  const current = THEMES[selection.theme];
  return <section className="shrink-0 rounded-xl border border-line bg-panel">
    <button type="button" aria-expanded={open} aria-controls="snap-appearance" onClick={() => setOpen(!open)}
      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm">
      <Palette aria-hidden className="size-4 text-accent" /><span className="font-semibold">Themes</span>
      <span className="ml-auto truncate text-xs text-sub">{current?.name || "Follow Nexus Chat"}</span>
      <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div id="snap-appearance" className="space-y-3 border-t border-line p-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Theme collections">
        {THEME_GROUPS.map(g => <button key={g.id} type="button" aria-pressed={group.id === g.id} onClick={() => setGroup(g)}
          className="rounded-full px-3 py-1 text-xs text-sub aria-pressed:bg-active aria-pressed:text-txt">{g.label}</button>)}
      </div>
      <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
        {group.themes.map(id => {
          const { name, colors } = THEMES[id];
          return <button key={id} type="button" aria-pressed={id === selection.theme} onClick={() => select({ theme: id, accent: "" })}
            className="overflow-hidden rounded-lg border border-line text-left aria-pressed:border-accent">
            <span aria-hidden className="flex h-9 items-center gap-1 border-l-8 px-2" style={{ background: colors.chat, borderColor: colors.rail }}>
              <span className="flex flex-1 flex-col gap-1">
                <span className="h-1.5 w-3/5 rounded-full" style={{ background: colors.sub }} />
                <span className="h-2 w-2/5 self-end rounded-full" style={{ background: colors.accent }} />
              </span>
            </span>
            <span className="flex items-center justify-between gap-1 bg-side px-2 py-1 text-xs">{name}{id === selection.theme && <Check aria-hidden className="size-3 shrink-0" />}</span>
          </button>;
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="flex items-center gap-2"><input type="color" aria-label="Custom accent" className="h-7 w-8"
          value={selection.accent || current?.colors.accent || "#2aabee"} onChange={e => select({ ...selection, accent: e.target.value })} />Custom accent</label>
        <button type="button" onClick={() => select(inherit)} className="flex items-center gap-1 rounded px-2 py-1 hover:bg-hover"><RotateCcw aria-hidden className="size-3" />Follow Nexus Chat</button>
      </div>
    </div>}
  </section>;
}
