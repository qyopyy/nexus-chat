"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/store/app";
import { useAppearance } from "@/store/appearance";
import { prefs } from "@/lib/prefs";
import { CHRISTMAS_THEME_ID } from "@/lib/winter";
import { effectiveChristmasSound, effectiveWelcomeFx, effectiveWelcomeVoice, effectiveWelcomeVolume } from "@/lib/soundFx";
import { createOnceGuard, effectiveFxSounds } from "@/lib/profileClean";
import { playChristmasSound, startChristmasAmbient, stopChristmasAmbient } from "@/lib/winterSound";
import { speakWelcome } from "@/lib/welcomeVoice";

// Welcome voice/FX: once per page load only. Module state resets on a
// manual refresh (may play once again) but survives remounts,
// navigation, reconnects and tab focus within the same load.
const welcomeGuard = createOnceGuard();

/**
 * Sound update boot:
 * - Christmas sound FX are ON by default; ambient sleigh bells start
 *   after the first user gesture (browser autoplay policy) while the
 *   Christmas theme is active, and stop when theme/sound turns off.
 * - The "Welcome back, boss" TTS greeting speaks once per session on
 *   app open (after the first gesture if autoplay blocks speech),
 *   in the selected voice type (Female by default). Once per page
 *   load only; a manual refresh may play it once again.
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
  const fxOn = useAppearance((s) => effectiveFxSounds(s.fxSoundsChoice));
  const unlocked = useRef(false);
  const welcomed = useRef(false);

  const christmasOn = fxOn && theme === CHRISTMAS_THEME_ID && effectiveChristmasSound(soundChoice) && !reduceMotion;
  const welcomeOn = effectiveWelcomeVoice(welcomeChoice);
  const welcomeFxOn = fxOn && effectiveWelcomeFx(welcomeFxChoice);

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
      // Welcome boss greeting, once per page load. Claim the guard
      // before playing so concurrent triggers can never double-play.
      const already = welcomed.current || welcomeGuard.claimed();
      if ((welcomeOn || welcomeFxOn) && !already && welcomeGuard.claim()) {
        welcomed.current = true;
        // Welcome FX first (bells on Christmas theme, chime otherwise),
        // then the boss voice so they never clash. Both play at the
        // welcome volume (slider, 50% by default) × master volume.
        const welcomeVol = effectiveWelcomeVolume(p.uiVolume, p.welcomeVolume);
        if (welcomeFxOn) {
          setTimeout(() => {
            if (cancelled) return;
            if (theme === CHRISTMAS_THEME_ID) playChristmasSound(welcomeVol);
            else void import("@/lib/sounds").then((m) => m.sfx.welcomeSuccess(p.welcomeVolume ?? 0.5));
          }, 250);
        }
        if (welcomeOn) {
          setTimeout(() => {
            if (!cancelled) void speakWelcome(name, { voiceType, greetingStyle, volume: welcomeVol });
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
    // because welcomed/unlocked refs + the once-guard prevent repeats.
  }, [userId, name, theme, christmasOn, welcomeOn, welcomeFxOn, voiceType, greetingStyle]);

  useEffect(() => () => stopChristmasAmbient(), []);
  return null;
}
