"use client";

import { useState } from "react";
import { useApp, toast } from "@/store/app";
import { mergeProfiles } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  NAME_COLORS,
  NAME_EFFECTS,
  NAME_FONTS,
  NAME_GRADIENTS,
  isDefaultNameStyle,
  nameStyleProps,
  normalizeNameStyle,
  type NameStyle,
} from "@/lib/profileStyle";
import { FxLetters } from "@/components/ui/NameTag";

/**
 * Colored / font / animated username picker with live preview.
 * Saved to profiles.name_style (shown to everyone, realtime). If the
 * migration isn't applied yet, the choice is kept on this device and
 * applied to your own name locally.
 */
export default function NameStyleSection() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [draft, setDraft] = useState<NameStyle | null>(null);
  const [saving, setSaving] = useState(false);
  if (!me) return null;
  const current = normalizeNameStyle(me.name_style);
  const style = draft ?? current;
  const dirty = JSON.stringify(style) !== JSON.stringify(current);
  const fx = nameStyleProps(style);

  const save = async () => {
    setSaving(true);
    const value = isDefaultNameStyle(style) ? null : style;
    const { error } = await supabase.from("profiles").update({ name_style: value }).eq("id", me.id);
    setSaving(false);
    if (error) {
      // Migration not applied yet — keep it local so the preview sticks here.
      try {
        localStorage.setItem("nexus:nameStyle", JSON.stringify(style));
      } catch { /* private mode */ }
      toast("Saved on this device — server sync needs the profile migration", "info");
    } else {
      mergeProfiles([{ id: me.id, name_style: value }]);
      toast("Username style saved", "success");
    }
    setDraft(null);
  };

  return (
    <div>
      <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Username style</div>
      <div className="mb-3 rounded-xl bg-rail px-4 py-3">
        <span data-i18n-skip className={cn("text-lg font-bold", fx.className)} style={fx.style as React.CSSProperties}>
          {style.effect === "wave" ? <FxLetters text={me.display_name} /> : me.display_name}
        </span>
        <span className="ml-2 text-sm text-sub">@{me.username}</span>
      </div>

      <div className="mb-1 text-sm font-semibold">Name color</div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setDraft({ ...style, color: null, gradient: null })}
          className={cn("h-9 rounded-full px-3 text-xs font-semibold", !style.color && !style.gradient ? "bg-accent text-white" : "bg-hover text-sub")}
        >
          Default
        </button>
        {NAME_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            onClick={() => setDraft({ ...style, color: c, gradient: null })}
            className={cn("size-9 rounded-full transition hover:scale-110", style.color === c && !style.gradient && "ring-2 ring-white ring-offset-2 ring-offset-side")}
            style={{ background: c }}
          />
        ))}
        <label className="relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" title="Custom color">
          <input
            type="color"
            value={style.color ?? "#e63946"}
            onChange={(e) => setDraft({ ...style, color: e.target.value, gradient: null })}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>

      <div className="mb-1 text-sm font-semibold">Name gradient</div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {NAME_GRADIENTS.map((g) => (
          <button
            key={g.id}
            type="button"
            title={g.name}
            aria-label={g.name}
            onClick={() => setDraft({ ...style, gradient: g.id })}
            className={cn("size-9 rounded-full transition hover:scale-110", style.gradient === g.id && "ring-2 ring-white ring-offset-2 ring-offset-side")}
            style={{ background: `linear-gradient(90deg, ${g.from}, ${g.to})` }}
          />
        ))}
        <span className="text-xs text-faint">Two-colour fill — Glow and Neon use the first colour.</span>
      </div>

      <div className="mb-1 text-sm font-semibold">Name font</div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {Object.entries(NAME_FONTS).map(([id, f]) => (
          <button
            key={id}
            type="button"
            onClick={() => setDraft({ ...style, font: id })}
            className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", style.font === id ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
            style={f.stack ? { fontFamily: f.stack } : undefined}
          >
            {f.name}
          </button>
        ))}
      </div>

      <div className="mb-1 text-sm font-semibold">Name animation</div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {NAME_EFFECTS.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => setDraft({ ...style, effect: e.id })}
            className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", style.effect === e.id ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
          >
            {e.name}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void save()}
          className="min-h-10 rounded-lg bg-ok px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save username style"}
        </button>
        {dirty && (
          <button type="button" onClick={() => setDraft(null)} className="min-h-10 rounded-lg bg-hover px-4 py-2 text-sm font-semibold text-sub">
            Undo
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-faint">Shown in chat, member lists and your profile. Animations respect Reduce motion.</p>
    </div>
  );
}
