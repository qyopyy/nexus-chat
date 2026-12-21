"use client";

import { useApp } from "@/store/app";
import { setAppearance, useAppearance } from "@/store/appearance";
import { setPref, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import {
  GREETING_STYLES,
  SOUND_PACKS,
  VOICE_TYPES,
  effectiveChristmasSound,
  effectiveWelcomeFx,
  effectiveWelcomeVoice,
  resolveSoundPack,
  type SoundPackId,
} from "@/lib/soundFx";
import { playChristmasSound } from "@/lib/winterSound";
import { effectiveFxSounds } from "@/lib/profileClean";
import { previewVoice } from "@/lib/welcomeVoice";
import { sfx } from "@/lib/sounds";
import { Label, Select, Slider, Toggle } from "./settingsUi";

/**
 * Sound update settings: Christmas sound (on by default), welcome
 * boss TTS voice + voice type, UI sound packs, volume + master mute.
 * Choices persist in appearance (server-synced) / prefs (device).
 */
export default function SoundSettings() {
  const t = useT();
  const a = useAppearance((s) => s);
  const p = usePrefs((s) => s);
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name || s.profiles[s.userId]?.username : null));
  const christmasOn = effectiveChristmasSound(a.christmasSoundChoice);
  const welcomeOn = effectiveWelcomeVoice(a.welcomeVoice);
  const pack = resolveSoundPack(a.soundPack, a.theme);

  return (
    <div>
      <Label>Sound FX & voice 🔊</Label>
      <Toggle
        label="FX sounds"
        hint="On by default for everyone — UI clicks, send/receive, Christmas bells and the welcome jingle. Turn it off here and it stays off on all your devices. (Ringtones and the welcome voice have their own toggles.)"
        checked={effectiveFxSounds(a.fxSoundsChoice)}
        onChange={(v) => {
          setAppearance({ fxSoundsChoice: v });
          setPref("buttonFx", v);
          if (v) sfx.success();
        }}
      />
      <Toggle
        label="Christmas sound FX"
        hint="Sleigh bells, chime and gentle wind — on by default for the season. Starts after your first tap (browser autoplay rules)."
        checked={christmasOn}
        onChange={(v) => {
          setAppearance({ christmasSoundChoice: v, christmasSound: v });
          if (v) playChristmasSound(p.uiVolume);
          else sfx.toggleOff();
        }}
      />
      <Toggle
        label="Welcome boss voice"
        hint="Speaks “Welcome back, boss” when Nexus opens. On by default."
        checked={welcomeOn}
        onChange={(v) => {
          setAppearance({ welcomeVoice: v });
          if (v) void previewVoice(a.voiceType, name, a.greetingStyle, p.welcomeVolume);
        }}
      />
      <Toggle
        label="Welcome sound FX"
        hint="A short jingle when Nexus opens — sleigh bells on the Christmas theme, a welcome chime otherwise. On by default, plays before the boss voice."
        checked={effectiveWelcomeFx(a.welcomeFx)}
        onChange={(v) => {
          setAppearance({ welcomeFx: v });
          if (v) {
            if (a.theme === "christmas") playChristmasSound(p.uiVolume * p.welcomeVolume);
            else sfx.welcomeSuccess(p.welcomeVolume);
          } else sfx.toggleOff();
        }}
      />
      <div className="grid gap-4 py-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-sm text-sub">{t("Voice type")}</div>
          <Select
            value={a.voiceType || "female"}
            onChange={(v) => {
              setAppearance({ voiceType: v });
              void previewVoice(v, name, a.greetingStyle, p.welcomeVolume);
            }}
            options={VOICE_TYPES.map((v) => ({ value: v.id, label: `${v.name} — ${v.hint}` }))}
          />
        </div>
        <div>
          <div className="mb-1 text-sm text-sub">{t("Greeting style")}</div>
          <Select
            value={a.greetingStyle || "boss"}
            onChange={(v) => {
              setAppearance({ greetingStyle: v });
              void previewVoice(a.voiceType, name, v, p.welcomeVolume);
            }}
            options={GREETING_STYLES.map((g) => ({ value: g.id, label: g.name }))}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => void previewVoice(a.voiceType, name, a.greetingStyle, p.welcomeVolume)}
        className="mb-2 min-h-10 rounded-lg bg-hover px-3 py-2 text-sm font-semibold text-sub hover:text-txt"
      >
        🎙️ {t("Play voice preview")}
      </button>

      <div className="mt-2 mb-1 text-sm font-semibold text-txt">{t("UI sound pack")}</div>
      <div className="mb-2 text-xs text-sub">
        {t("Clicks, send/receive, notifications, success/error, toggles, panels and game wins. Auto follows your theme until you pick one.")}
      </div>
      <div className="mb-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setAppearance({ soundPack: null });
            sfx.previewPack(resolveSoundPack(null, a.theme));
          }}
          className={cn("min-h-10 rounded-lg px-3 py-2 text-sm font-semibold", a.soundPack == null ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
        >
          {t("Auto")} ({SOUND_PACKS.find((x) => x.id === pack)?.name})
        </button>
        {SOUND_PACKS.map((sp) => (
          <button
            key={sp.id}
            type="button"
            title={sp.hint}
            onClick={() => {
              setAppearance({ soundPack: sp.id });
              if (sp.id !== "off") sfx.previewPack(sp.id as SoundPackId);
            }}
            className={cn("min-h-10 rounded-lg px-3 py-2 text-sm font-semibold", a.soundPack === sp.id ? "bg-accent text-white" : "bg-hover text-sub hover:text-txt")}
          >
            {sp.name}
          </button>
        ))}
      </div>

      <Toggle
        label="App sounds (master)"
        hint="Master mute for all UI sounds, Christmas FX and the welcome voice."
        checked={p.uiSounds}
        onChange={(v) => setPref("uiSounds", v)}
      />
      <div className="py-3">
        <div className="mb-1 font-medium">{t("Sound volume")}</div>
        <Slider value={p.uiVolume} max={1} onChange={(v) => setPref("uiVolume", v)} format={(v) => `${Math.round(v * 100)}%`} />
      </div>
      <div className="py-3">
        <div className="mb-1 font-medium">{t("Welcome volume")}</div>
        <div className="mb-2 text-xs text-sub">{t("How loud the “Welcome back, boss” voice and the welcome jingle play. 50% by default — half the old level.")}</div>
        <Slider value={p.welcomeVolume} max={1} onChange={(v) => setPref("welcomeVolume", v)} format={(v) => `${Math.round(v * 100)}%`} />
      </div>
      <button
        type="button"
        onClick={() => playChristmasSound(p.uiVolume)}
        className="min-h-10 rounded-lg bg-hover px-3 py-2 text-sm font-semibold text-sub hover:text-txt"
      >
        🔔 {t("Play Christmas preview")}
      </button>
    </div>
  );
}
