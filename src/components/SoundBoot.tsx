"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/store/app";
import { useAppearance } from "@/store/appearance";
import { prefs } from "@/lib/prefs";
import { CHRISTMAS_THEME_ID } from "@/lib/winter";
import { effectiveChristmasSound, effectiveWelcomeFx, effectiveWelcomeVoice } from "@/lib/soundFx";
import { playChristmasSound, startChristmasAmbient, stopChristmasAmbient } from "@/lib/winterSound";
import { speakWelcome } from "@/lib/welcomeVoice";

const WELCOME_KEY = "nexus.welcome.voice.shown";

/**
 * Sound update boot:
 * - Christmas sound FX are ON by default; ambient sleigh bells start
 *   after the first user gesture (browser autoplay policy) while the
 *   Christmas theme is active, and stop when theme/sound turns off.
 * - The "Welcome back, boss" TTS greeting speaks once per session on
 *   app open (after the first gesture if autoplay blocks speech),
 *   in the selected voice type (Female by default).
 * Explicit Settings choices always win; master App sounds + volume
 * are respected.
 */
export default function SoundBoot() {
  const userId = useApp((s) => s.userId);
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name || s.profiles[s.userId]?.username : null));
  const theme = useAppearance((s) => s.theme);
  const soundChoice = useAppearance((s) => s.christmasSoundChoice);
  const welcomeChoice = useAppearance((s) => s.welcomeVoice);
  const welcomeFxChoice = useAppearance((s) => s.welcomeFx);
  const voiceType = useAppearance((s) => s.voiceType);
  const greetingStyle = useAppearance((s) => s.greetingStyle);
  const reduceMotion = useAppearance((s) => s.reduceMotion);
  const unlocked = useRef(false);
  const welcomed = useRef(false);

  const christmasOn = theme === CHRISTMAS_THEME_ID && effectiveChristmasSound(soundChoice) && !reduceMotion;
  const welcomeOn = effectiveWelcomeVoice(welcomeChoice);
  const welcomeFxOn = effectiveWelcomeFx(welcomeFxChoice);

  // Ambient bells follow theme/sound state once audio is unlocked.
  useEffect(() => {
    if (!unlocked.current) return;
    if (christmasOn && prefs().uiSounds) startChristmasAmbient(prefs().uiVolume);
    else stopChristmasAmbient();
  }, [christmasOn]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const run = () => {
      if (cancelled || unlocked.current) return;
      unlocked.current = true;
      const p = prefs();
      if (!p.uiSounds) return;
      // Welcome boss greeting, once per session.
      let already = welcomed.current;
      try {
        already = already || sessionStorage.getItem(WELCOME_KEY) === "1";
      } catch {
        /* private mode */
      }
      if ((welcomeOn || welcomeFxOn) && !already) {
        welcomed.current = true;
        try {
          sessionStorage.setItem(WELCOME_KEY, "1");
        } catch {
          /* ignore */
        }
        // Welcome FX first (bells on Christmas theme, chime otherwise),
        // then the boss voice so they never clash.
        if (welcomeFxOn) {
          setTimeout(() => {
            if (cancelled) return;
            if (theme === CHRISTMAS_THEME_ID) playChristmasSound(p.uiVolume);
            else void import("@/lib/sounds").then((m) => m.sfx.success());
          }, 250);
        }
        if (welcomeOn) {
          setTimeout(() => {
            if (!cancelled) void speakWelcome(name, { voiceType, greetingStyle, volume: Math.max(0.35, p.uiVolume) });
          }, welcomeFxOn ? 1500 : 450);
        }
      }
      if (christmasOn) {
        // Let the greeting finish first, then the ambient bells.
        setTimeout(() => {
          if (!cancelled) startChristmasAmbient(p.uiVolume);
        }, (welcomeOn || welcomeFxOn) && !already ? 4200 : 600);
      }
    };

    // Try immediately (installed apps / engaged browsers may allow
    // speech), otherwise unlock on the first gesture.
    const probe = setTimeout(() => {
      try {
        const s = window.speechSynthesis;
        if (s && s.getVoices().length && welcomeOn) run();
      } catch {
        /* wait for gesture */
      }
    }, 900);
    const onGesture = () => run();
    window.addEventListener("pointerdown", onGesture, { once: true, capture: true });
    window.addEventListener("keydown", onGesture, { once: true, capture: true });
    window.addEventListener("touchstart", onGesture, { once: true, capture: true, passive: true });
    return () => {
      cancelled = true;
      clearTimeout(probe);
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      window.removeEventListener("touchstart", onGesture, true);
    };
    // name/voice read at unlock time; re-running on profile load is fine
    // because welcomed/unlocked refs + session key prevent repeats.
  }, [userId, name, theme, christmasOn, welcomeOn, welcomeFxOn, voiceType, greetingStyle]);

  useEffect(() => () => stopChristmasAmbient(), []);
  return null;
}
