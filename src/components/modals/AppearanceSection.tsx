"use client";

import { useEffect, useRef, useState } from "react";
import { Check, FileCode2, ImagePlus, RotateCcw, Sparkles, Trash2, Upload } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { useAppearance, setAppearance, resetAppearance } from "@/store/appearance";
import { setPref, usePrefs } from "@/lib/prefs";
import { BG_ANIMS, FONT_GROUPS, FONTS, THEME_GROUPS, THEMES, parseDiscordThemeCss, type ThemeColors } from "@/lib/theme";
import { CHRISTMAS_THEME_ID, DEFAULT_THEME_ID, christmasCountdown, type SnowFx } from "@/lib/winter";
import SoundSettings from "./SoundSettings";
import { supabase, errorText } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import { getPerfMode, isLiteNow, onPerfChange, setPerfMode } from "@/lib/perfClient";
import type { PerfMode } from "@/lib/perf";

const ACCENTS = ["#2aabee", "#5865f2", "#ff4da6", "#eb459e", "#ed4245", "#faa61a", "#3ba55d", "#1abc9c", "#9b59b6", "#ff8a5b", "#ff71ce", "#ffffff"];

const H = ({ children }: { children: React.ReactNode }) => {
  const t = useT();
  return <h2 className="mb-5 text-xl font-bold">{typeof children === "string" ? t(children) : children}</h2>;
};
const Label = ({ children, hint }: { children: React.ReactNode; hint?: string }) => {
  const t = useT();
  return (
    <div className="mb-2">
      <div className="text-xs font-bold tracking-wide text-sub uppercase">{typeof children === "string" ? t(children.trim()) : children}</div>
      {hint && <div className="mt-0.5 text-xs text-faint">{t(hint)}</div>}
    </div>
  );
};

function Range({ value, min, max, step, onChange, fmt }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="vol flex-1"
        style={{ ["--fill" as string]: `${((value - min) / (max - min)) * 100}%` }}
      />
      <span className="w-14 text-right text-sm text-sub tabular-nums">{fmt(value)}</span>
    </div>
  );
}

function PerfPicker() {
  const t = useT();
  const [mode, setMode] = useState<PerfMode>("auto");
  const [lite, setLite] = useState(false);
  useEffect(() => {
    const read = () => {
      setMode(getPerfMode());
      setLite(isLiteNow());
    };
    read();
    return onPerfChange(() => setTimeout(read, 0));
  }, []);
  const opts: { id: PerfMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "lite", label: "Lite" },
    { id: "full", label: "Full" },
  ];
  return (
    <div className="mb-4">
      <div className="mb-1 text-sm font-semibold text-txt">{t("Performance")}</div>
      <div className="mb-2 text-xs text-sub">
        {t("Lite turns off blur glass, looping decorations and the video wallpaper so Nexus runs smoothly on slower laptops and phones.")}{" "}
        {t("Auto picks for you")}
        {mode === "auto" ? ` — ${t("right now")}: ${t(lite ? "Lite" : "Full")}` : ""}.
      </div>
      <div className="flex gap-2">
        {opts.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => setPerfMode(o.id)}
            className={"min-h-10 flex-1 rounded-lg px-3 py-2 text-sm font-semibold " + (mode === o.id ? "bg-accent text-white" : "bg-side text-sub hover:text-txt")}
          >
            {t(o.label)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const t = useT();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 border-b border-line/60 py-3">
      <span>
        <span className="block font-medium">{t(label)}</span>
        {hint && <span className="block text-sm text-sub">{t(hint)}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn("relative h-6 w-10 shrink-0 rounded-full transition", checked ? "bg-ok" : "bg-faint")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export default function AppearanceSection() {
  const t = useT();
  const a = useAppearance((s) => s);
  const me = useApp((s) => s.userId);
  const welcomeSplash = usePrefs((s) => s.welcomeSplash !== false);
  const [bgUrl, setBgUrl] = useState(a.bgImage ?? "");
  const [bgVideo, setBgVideo] = useState(a.bgVideo ?? "");
  const [css, setCss] = useState(a.customCss);
  const [bdPaste, setBdPaste] = useState("");
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const videoFile = useRef<HTMLInputElement>(null);
  const themeFile = useRef<HTMLInputElement>(null);

  // preview every font in its own face
  useEffect(() => {
    for (const [k, f] of Object.entries(FONTS)) {
      if (!f.url || document.getElementById(`font-preview-${k}`)) continue;
      const l = document.createElement("link");
      l.id = `font-preview-${k}`;
      l.rel = "stylesheet";
      l.href = f.url;
      document.head.appendChild(l);
    }
  }, []);

  // debounce QuickCSS
  useEffect(() => {
    const t = setTimeout(() => css !== useAppearance.getState().customCss && setAppearance({ customCss: css }), 400);
    return () => clearTimeout(t);
  }, [css]);

  async function uploadBg(file: File, kind: "image" | "video") {
    if (!me) return;
    let f = file;
    if (kind === "video") {
      // .mov (iPhone) → .mp4 so the wallpaper plays in every browser
      setUploading(true);
      f = await (await import("@/lib/compressMedia")).ensureMp4(file);
      setUploading(false);
    }
    const max = kind === "video" ? 40 * 1024 * 1024 : 10 * 1024 * 1024;
    if (f.size > max) return toast(kind === "video" ? "Max 40 MB for video wallpapers" : "Max 10 MB", "error");
    const { malwareGate } = await import("@/lib/malwareGuard");
    if (await malwareGate(f, { fileName: f.name, context: kind === "video" ? "media" : "image" })) return;
    setUploading(true);
    const path = `${me}/background-${Date.now()}.${f.name.split(".").pop() || (kind === "video" ? "mp4" : "jpg")}`;
    const { error } = await supabase.storage.from("avatars").upload(path, f, { contentType: f.type || (kind === "video" ? "video/mp4" : "image/jpeg"), upsert: true });
    setUploading(false);
    if (error) return toast(errorText(error), "error");
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    if (kind === "video") {
      setBgVideo(url);
      setAppearance({ bgVideo: url, bgAnim: null });
    } else {
      setBgUrl(url);
      setAppearance({ bgImage: url, bgAnim: null });
    }
  }

  function applyDiscordTheme(raw: string) {
    const parsed = parseDiscordThemeCss(raw);
    const patch: Parameters<typeof setAppearance>[0] = {};
    if (parsed.customCss) {
      patch.customCss = parsed.customCss;
      setCss(parsed.customCss);
    }
    // If we extracted enough hex colors, inject as a one-off QuickCSS override of Nexus vars
    if (parsed.colors && Object.keys(parsed.colors).length >= 3) {
      const lines = Object.entries(parsed.colors as Partial<ThemeColors>)
        .map(([k, v]) => {
          const map: Record<string, string> = {
            rail: "rail", side: "side", chat: "chat", panel: "panel", hover: "hover", active: "active",
            input: "input", line: "line", txt: "txt", sub: "sub", faint: "faint", accent: "accent",
            accent2: "accent-2", bubbleMe: "bubble-me", bubble: "bubble", menu: "menu", wall: "wall",
          };
          return map[k] ? `--color-${map[k]}: ${v} !important;` : "";
        })
        .filter(Boolean);
      const block = `/* Imported Discord theme${parsed.themeName ? `: ${parsed.themeName}` : ""} */\n:root {\n  ${lines.join("\n  ")}\n}`;
      patch.customCss = (parsed.customCss ? parsed.customCss + "\n\n" : "") + block;
      setCss(patch.customCss);
    }
    if (!patch.customCss) return toast("Couldn't read that theme — paste a BetterDiscord .theme.css or :root CSS", "error");
    setAppearance(patch);
    toast(parsed.themeName ? `Imported “${parsed.themeName}”` : "Discord theme imported", "success");
    setBdPaste("");
  }

  return (
    <>
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-xl font-bold">{t("Appearance")}</h2>
        <button onClick={() => (resetAppearance(), setBgUrl(""), setBgVideo(""), setCss(""))} className="flex items-center gap-1.5 text-sm text-sub hover:text-txt">
          <RotateCcw className="size-4" /> {t("Reset all")}
        </button>
      </div>

      {/* live preview */}
      <div className="chat-wallpaper mb-8 overflow-hidden rounded-xl border border-line p-4">
        <div className="flex items-end gap-2">
          <div className="size-8 rounded-full bg-accent" />
          <div className="bubble-tail relative rounded-2xl rounded-bl-md bg-bubble px-3 py-1.5">
            <div className="text-sm font-semibold text-accent">Anna</div>
            <span className="msg-text">yo, the new theme looks clean 🔥</span>
          </div>
        </div>
        <div className="mt-2 flex justify-end">
          <div className="bubble-tail-me relative rounded-2xl rounded-br-md bg-bubble-me px-3 py-1.5 text-white">
            <span className="msg-text">thanks! made it myself ✨</span>
          </div>
        </div>
      </div>

      <Label hint="Shown once when Nexus opens in a tab">Launch</Label>
      <div className="mb-8">
        <Switch
          label="Welcome screen"
          hint="Discord-style splash with a soft chime when Nexus opens. On by default — turn it off here if you don't want it."
          checked={welcomeSplash}
          onChange={(v) => setPref("welcomeSplash", v)}
        />
      </div>

      <Label hint="On by default for the season. Pick any theme below — or go back to Default — and your choice sticks.">Winter Christmas 🎄</Label>
      <div className="mb-8 rounded-xl border border-line bg-side/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">{christmasCountdown().label}</div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAppearance({ theme: CHRISTMAS_THEME_ID })}
              className={cn("min-h-10 rounded-lg px-3 py-2 text-sm font-semibold", a.theme === CHRISTMAS_THEME_ID ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
            >
              {t("Winter Christmas")}
            </button>
            <button
              type="button"
              onClick={() => setAppearance({ theme: DEFAULT_THEME_ID })}
              className={cn("min-h-10 rounded-lg px-3 py-2 text-sm font-semibold", a.theme === DEFAULT_THEME_ID ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
            >
              {t("Back to Default")}
            </button>
          </div>
        </div>
        <div className="mb-1 text-sm font-semibold text-txt">{t("Snow FX")}</div>
        <div className="mb-2 text-xs text-sub">{t("Falling snow over Nexus. Pauses in hidden tabs and respects Reduce motion.")}</div>
        <div className="mb-2 flex gap-2">
          {([
            { id: "off", label: "Off" },
            { id: "light", label: "Light" },
            { id: "heavy", label: "Heavy" },
          ] as { id: SnowFx; label: string }[]).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setAppearance({ snowFx: o.id })}
              className={cn("min-h-10 flex-1 rounded-lg px-3 py-2 text-sm font-semibold", a.snowFx === o.id ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
            >
              {t(o.label)}
            </button>
          ))}
        </div>
        <Switch label="Christmas lights" hint="Twinkling garland across the top while the Christmas theme is on." checked={a.christmasLights} onChange={(v) => setAppearance({ christmasLights: v })} />
        <SoundSettings />
      </div>

      <Label hint="Seasonal, Core, Vibe, Ksubi and Glow packs — Pentagon and Obsidian bring their own animated glow background, and Ksubi Pulse brings a pulsing one you can switch off below.">Theme</Label>
      <div className="mb-8 space-y-5">
        {THEME_GROUPS.map((group) => (
          <div key={group.id}>
            <div className="mb-2 text-[11px] font-bold tracking-wide text-faint uppercase">{group.label}</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {group.themes.map((id) => {
                const t = THEMES[id];
                if (!t) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAppearance({ theme: id, ...(id === "ksubiPink" && !a.bgAnim ? { bgAnim: "ksubiPink" } : {}), ...(id === "ksubiPulse" && !a.bgAnim ? { bgAnim: "ksubiPulse" } : {}), ...(id === "pentagon" ? { bgAnim: "pentagon" } : {}), ...(id === "obsidian" ? { bgAnim: "obsidian" } : {}) })}
                    className={cn("group overflow-hidden rounded-xl border-2 text-left transition", a.theme === id ? "border-accent" : "border-transparent hover:border-line")}
                  >
                    <div className="flex h-16" style={{ background: t.colors.chat }}>
                      <div className="w-4" style={{ background: t.colors.rail }} />
                      <div className="w-10" style={{ background: t.colors.side }} />
                      <div className="flex flex-1 flex-col justify-center gap-1 px-2">
                        <div className="h-2.5 w-3/4 rounded-full" style={{ background: t.colors.bubble }} />
                        <div className="ml-auto h-2.5 w-1/2 rounded-full" style={{ background: t.colors.bubbleMe }} />
                        <div className="h-1.5 w-8 rounded-full" style={{ background: t.colors.accent }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between bg-side px-2.5 py-1.5 text-sm">
                      {t.name}
                      {a.theme === id && <Check className="size-4 text-accent" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {a.theme === "ksubiPulse" && (
        <div className="mb-8">
          <Switch
            label="Background pulse"
            hint="The Ksubi Pulse theme's signature: a slow purple glow pulsing behind the app. Turn it off to keep the dark purple colours with a still background."
            checked={a.bgAnim === "ksubiPulse"}
            onChange={(v) => setAppearance({ bgAnim: v ? "ksubiPulse" : null })}
          />
        </div>
      )}

      <Label hint="Overrides the theme's accent (buttons, links, highlights).">Accent color</Label>
      <div className="mb-8 flex flex-wrap items-center gap-2">
        {ACCENTS.map((c) => (
          <button
            key={c}
            onClick={() => setAppearance({ accent: c })}
            className={cn("size-8 rounded-full transition hover:scale-110", a.accent === c && "ring-2 ring-white ring-offset-2 ring-offset-chat")}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
        <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-sub" title="Custom color">
          <input type="color" value={a.accent ?? "#2aabee"} onChange={(e) => setAppearance({ accent: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          <span className="grid size-full place-items-center text-xs text-sub">+</span>
        </label>
        {a.accent && (
          <button onClick={() => setAppearance({ accent: null })} className="ml-1 text-sm text-sub hover:text-txt">
            Use theme default
          </button>
        )}
      </div>

      <Label hint="Static image, GIF/WebP, or URL — panels go glass like a modded Discord client.">Background image</Label>
      <div className="mb-3 flex gap-2">
        <input
          value={bgUrl}
          onChange={(e) => setBgUrl(e.target.value)}
          onBlur={() => setAppearance({ bgImage: bgUrl.trim() || null, bgAnim: bgUrl.trim() ? null : a.bgAnim })}
          onKeyDown={(e) => e.key === "Enter" && setAppearance({ bgImage: bgUrl.trim() || null, bgAnim: bgUrl.trim() ? null : a.bgAnim })}
          placeholder="https://…/wallpaper.jpg or .gif"
          className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60"
        />
        <input ref={file} type="file" accept="image/*,.gif,.webp" hidden onChange={(e) => e.target.files?.[0] && void uploadBg(e.target.files[0], "image")} />
        <button onClick={() => file.current?.click()} disabled={uploading} className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-50">
          <ImagePlus className="size-4" /> {uploading ? "…" : "Upload"}
        </button>
        {a.bgImage && (
          <button onClick={() => (setBgUrl(""), setAppearance({ bgImage: null }))} className="rounded-md bg-hover px-3 text-sub hover:text-dnd" title="Remove background">
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <Label hint="Looping MP4/WebM wallpaper (mobile + PC). Cleared when you pick an animated preset.">Animated video background</Label>
      <div className="mb-3 flex gap-2">
        <input
          value={bgVideo}
          onChange={(e) => setBgVideo(e.target.value)}
          onBlur={() => setAppearance({ bgVideo: bgVideo.trim() || null, bgAnim: bgVideo.trim() ? null : a.bgAnim })}
          onKeyDown={(e) => e.key === "Enter" && setAppearance({ bgVideo: bgVideo.trim() || null, bgAnim: bgVideo.trim() ? null : a.bgAnim })}
          placeholder="https://…/wallpaper.mp4"
          className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60"
        />
        <input ref={videoFile} type="file" accept="video/mp4,video/webm,video/*" hidden onChange={(e) => e.target.files?.[0] && void uploadBg(e.target.files[0], "video")} />
        <button onClick={() => videoFile.current?.click()} disabled={uploading} className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-50">
          <Upload className="size-4" /> Video
        </button>
        {a.bgVideo && (
          <button onClick={() => (setBgVideo(""), setAppearance({ bgVideo: null }))} className="rounded-md bg-hover px-3 text-sub hover:text-dnd" title="Remove video">
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <Label hint="Built-in animated wallpapers — works on phone and desktop. Respects Reduce motion.">Animated presets</Label>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button
          onClick={() => setAppearance({ bgAnim: null })}
          className={cn("rounded-lg border-2 px-3 py-2.5 text-left text-sm", !a.bgAnim ? "border-accent bg-accent/10" : "border-line hover:border-sub")}
        >
          Off
        </button>
        {Object.entries(BG_ANIMS).map(([id, p]) => (
          <button
            key={id}
            onClick={() => setAppearance({ bgAnim: id, bgImage: null, bgVideo: null })}
            className={cn("flex items-center gap-1.5 rounded-lg border-2 px-3 py-2.5 text-left text-sm", a.bgAnim === id ? "border-accent bg-accent/10" : "border-line hover:border-sub")}
          >
            <Sparkles className="size-3.5 shrink-0 text-accent" /> {p.name}
          </button>
        ))}
      </div>

      {(a.bgImage || a.bgVideo || a.bgAnim) && (
        <div className="mb-8 grid gap-4 rounded-xl bg-side p-4 sm:grid-cols-3">
          <div>
            <Label>Blur</Label>
            <Range value={a.bgBlur} min={0} max={24} step={1} onChange={(v) => setAppearance({ bgBlur: v })} fmt={(v) => `${v}px`} />
          </div>
          <div>
            <Label>Brightness</Label>
            <Range value={a.bgDim} min={0.2} max={1} step={0.05} onChange={(v) => setAppearance({ bgDim: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          </div>
          <div>
            <Label>Panel opacity</Label>
            <Range value={a.panelOpacity} min={0.3} max={1} step={0.02} onChange={(v) => setAppearance({ panelOpacity: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          </div>
        </div>
      )}
      {!(a.bgImage || a.bgVideo || a.bgAnim) && <div className="mb-8" />}

      <H>Text</H>
      <Label hint="Applies across chat, Bump, and the whole app.">Font</Label>
      <div className="mb-6 space-y-5">
        {FONT_GROUPS.map((group) => (
          <div key={group.id}>
            <div className="mb-2 text-[11px] font-bold tracking-wide text-faint uppercase">{group.label}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {group.fonts.map((id) => {
                const f = FONTS[id];
                if (!f) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAppearance({ font: id })}
                    className={cn("rounded-lg border-2 px-3 py-2.5 text-left transition", a.font === id ? "border-accent bg-accent/10" : "border-line hover:border-sub")}
                    style={{ fontFamily: f.stack }}
                  >
                    <div className="truncate text-[15px] font-semibold">{f.name}</div>
                    <div className="truncate text-xs text-sub">The quick brown fox 0123</div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="mb-6 grid gap-6 sm:grid-cols-2">
        <div>
          <Label hint="Scales the whole interface, on top of the automatic phone fit.">UI zoom</Label>
          <Range value={a.uiScale} min={13} max={19} step={1} onChange={(v) => setAppearance({ uiScale: v })} fmt={(v) => `${Math.round((v / 16) * 100)}%`} />
        </div>
        <div>
          <Label hint="Chat & Bump message text.">Message text size</Label>
          <Range value={a.messageSize} min={12} max={22} step={1} onChange={(v) => setAppearance({ messageSize: v })} fmt={(v) => `${v}px`} />
        </div>
      </div>
      <Switch label="Message bubbles" hint="Rounded chat bubbles with tails (Discord / Telegram style). Off = flatter rows." checked={a.messageBubbles !== false} onChange={(v) => setAppearance({ messageBubbles: v })} />
      <Switch label="Compact mode" hint="Tighter spacing between message groups." checked={a.compact} onChange={(v) => setAppearance({ compact: v })} />
      <PerfPicker />
      <Switch label="Reduce motion" hint="Stops animated name colors, avatar decorations and transitions." checked={a.reduceMotion} onChange={(v) => setAppearance({ reduceMotion: v })} />
      <div className="mt-4 rounded-2xl bg-rail p-3">
        <div className="mb-1 text-sm font-bold">Accessibility pack</div>
        <Switch label="Underline links" hint="Links in messages are always underlined, not just coloured." checked={!!a.underlineLinks} onChange={(v) => setAppearance({ underlineLinks: v })} />
        <Switch label="Strong focus ring" hint="A thick, high-contrast outline on the focused control — easier keyboard and switch navigation." checked={!!a.strongFocus} onChange={(v) => setAppearance({ strongFocus: v })} />
        <Switch label="Reduce transparency" hint="Solid panels instead of glass blur over wallpapers — text stays readable on busy backgrounds." checked={!!a.reduceTransparency} onChange={(v) => setAppearance({ reduceTransparency: v })} />
      </div>

      <div className="mt-8">
        <Label hint="Import a BetterDiscord / Vencord .theme.css (paste or upload). Maps Discord colors onto Nexus, or keeps @import QuickCSS.">
          Import Discord theme
        </Label>
        <textarea
          value={bdPaste}
          onChange={(e) => setBdPaste(e.target.value)}
          spellCheck={false}
          rows={5}
          placeholder={`/* Name: My BD Theme */\n:root {\n  --background-primary: #1e1f22;\n  --brand-experiment: #5865f2;\n}\n\nor @import url("https://…/theme.css");`}
          className="mb-2 w-full rounded-lg bg-rail p-3 font-mono text-sm outline-none focus:ring-2 focus:ring-accent/60"
        />
        <div className="mb-6 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!bdPaste.trim()}
            onClick={() => applyDiscordTheme(bdPaste)}
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            <FileCode2 className="size-4" /> Apply import
          </button>
          <input
            ref={themeFile}
            type="file"
            accept=".css,text/css,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              applyDiscordTheme(await f.text());
            }}
          />
          <button type="button" onClick={() => themeFile.current?.click()} className="rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active">
            Upload .theme.css
          </button>
        </div>
      </div>

      <div className="mt-4">
        <Label hint="Like Vencord QuickCSS. Paste a theme or @import a BetterDiscord-style theme URL. Applies to this device only.">Custom CSS</Label>
        <textarea
          value={css}
          onChange={(e) => setCss(e.target.value)}
          spellCheck={false}
          rows={8}
          placeholder={`@import url("https://example.com/my-theme.css"); /* imports must come first */\n\n:root { --color-accent: #ff73fa !important; }\n.bg-side { backdrop-filter: blur(12px); }`}
          className="w-full rounded-lg bg-rail p-3 font-mono text-sm outline-none focus:ring-2 focus:ring-accent/60"
        />
      </div>
    </>
  );
}
