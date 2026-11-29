"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import LanguagePicker from "@/components/LanguagePicker";
import { useKreta } from "@/lib/kreta/store";
import { cleanTheme, contrast, NOIR, THEMES, themeById, type KFont, type KTexture, type KTheme } from "@/lib/kreta/themes";
import { Card, Chip, head, Title } from "./ui";
import { useK } from "./useK";

const COLORS: { key: keyof KTheme; label: string }[] = [
  { key: "bg", label: "Background" },
  { key: "surface", label: "Cards" },
  { key: "text", label: "Text" },
  { key: "accent", label: "Accent" },
  { key: "accent2", label: "Second accent" },
  { key: "good", label: "Good" },
  { key: "warn", label: "Warning" },
  { key: "bad", label: "Bad" },
];

function Swatch({ t, active, onPick }: { t: KTheme; active: boolean; onPick: () => void }) {
  return (
    <button onClick={onPick} aria-pressed={active} aria-label={t.name} className="relative overflow-hidden border p-2 text-left transition active:scale-95" style={{ background: t.bg, borderColor: active ? t.accent : t.line, borderRadius: Math.min(t.radius, 14), outline: active ? `2px solid ${t.accent}` : "none" }}>
      <div className="flex gap-1">
        {[t.accent, t.accent2, t.surface2].map((c, i) => (
          <span key={i} className="size-4 rounded-full border" style={{ background: c, borderColor: t.line }} />
        ))}
      </div>
      <div className="mt-2 truncate text-xs font-black" style={{ color: t.text, fontFamily: t.font === "grunge" ? "Impact, sans-serif" : undefined, textTransform: t.font === "grunge" ? "uppercase" : "none" }}>
        {t.name}
      </div>
      {active && <Check className="absolute right-1.5 top-1.5 size-3.5" style={{ color: t.accent }} />}
    </button>
  );
}

/** Pick a ready-made look or make your own. */
export default function ThemePanel() {
  const { k } = useK();
  const themeId = useKreta((s) => s.themeId);
  const custom = useKreta((s) => s.custom);
  const setTheme = useKreta((s) => s.setTheme);
  const setCustom = useKreta((s) => s.setCustom);
  const [draft, setDraft] = useState<KTheme>(() => custom ?? { ...themeById(themeId), id: "custom", name: "My theme" });
  // the editor keeps what was typed (spaces included); only the saved copy is cleaned
  const patch = (p: Partial<KTheme>) => {
    const raw = { ...draft, ...p };
    setDraft(raw);
    setCustom(cleanTheme({ ...raw, light: undefined }));
  };
  const lowText = contrast(draft.bg, draft.text) < 4.5;
  const lowAccent = contrast(draft.bg, draft.accent) < 3;

  return (
    <div className="space-y-4">
      <Card>
        <Title>{k("Themes")}</Title>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((t) => (
            <Swatch key={t.id} t={t} active={themeId === t.id} onPick={() => setTheme(t.id)} />
          ))}
          {custom && <Swatch t={custom} active={themeId === "custom"} onPick={() => setTheme("custom")} />}
        </div>
      </Card>

      <Card>
        <Title right={<Chip onClick={() => patch({ ...NOIR, id: "custom", name: draft.name })}>{k("Reset to Noir")}</Chip>}>{k("Make your own")}</Title>
        <label className="mb-3 block text-xs font-bold" style={{ color: "var(--k-sub)" }}>
          {k("Name")}
          <input value={draft.name} maxLength={24} onChange={(e) => patch({ name: e.target.value })} className="mt-1 w-full border px-3 py-2 text-sm font-normal outline-none" style={{ background: "var(--k-surface2)", borderColor: "var(--k-line)", color: "var(--k-text)", borderRadius: "var(--k-radius)" }} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {COLORS.map((c) => (
            <label key={c.key} className="flex items-center justify-between gap-2 border px-2.5 py-1.5 text-xs font-bold" style={{ borderColor: "var(--k-line)", borderRadius: "var(--k-radius)" }}>
              {k(c.label)}
              <input type="color" value={draft[c.key] as string} onChange={(e) => patch({ [c.key]: e.target.value } as Partial<KTheme>)} aria-label={k(c.label)} className="size-7 cursor-pointer rounded border-0 bg-transparent p-0" />
            </label>
          ))}
        </div>
        {(lowText || lowAccent) && (
          <p className="mt-2 text-[11px] font-semibold" style={{ color: "var(--k-warn)" }} role="status">
            {lowText ? k("Text is hard to read on this background.") : k("The accent is hard to see on this background.")}
          </p>
        )}
        <div className="mt-3 space-y-3">
          <div>
            <div className="mb-1 text-xs font-bold" style={{ color: "var(--k-sub)" }}>
              {k("Font")}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["grunge", "sans", "mono", "serif"] as KFont[]).map((f) => (
                <Chip key={f} active={draft.font === f} onClick={() => patch({ font: f })}>
                  {k(f === "grunge" ? "Street" : f === "sans" ? "Clean" : f === "mono" ? "Code" : "Book")}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-xs font-bold" style={{ color: "var(--k-sub)" }}>
              {k("Texture")}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["glow", "denim", "grain", "grid", "none"] as KTexture[]).map((x) => (
                <Chip key={x} active={draft.texture === x} onClick={() => patch({ texture: x })}>
                  {k(x === "glow" ? "Glow" : x === "denim" ? "Denim" : x === "grain" ? "Grain" : x === "grid" ? "Grid" : "Plain")}
                </Chip>
              ))}
            </div>
          </div>
          <label className="block text-xs font-bold" style={{ color: "var(--k-sub)" }}>
            {k("Corners")}: {draft.radius}px
            <input type="range" min={0} max={28} value={draft.radius} onChange={(e) => patch({ radius: Number(e.target.value) })} className="mt-1 w-full" style={{ accentColor: "var(--k-accent)" }} />
          </label>
          <label className="block text-xs font-bold" style={{ color: "var(--k-sub)" }}>
            {k("Big word behind the title")}
            <input value={draft.mark} maxLength={4} onChange={(e) => patch({ mark: e.target.value })} className="mt-1 w-full border px-3 py-2 text-sm font-normal outline-none" style={{ background: "var(--k-surface2)", borderColor: "var(--k-line)", color: "var(--k-text)", borderRadius: "var(--k-radius)", ...head }} />
          </label>
        </div>
      </Card>

      <Card>
        <LanguagePicker />
      </Card>
    </div>
  );
}
