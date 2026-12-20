"use client";

/**
 * "Welcome back, boss" TTS greeting — device speechSynthesis only,
 * no paid TTS and no external service. Female voice by default;
 * Male / Deep boss / Robot AI / Chipmunk / Narrator presets pick the
 * closest device voice and shape it with pitch/rate, so every device
 * gets a working voice even with a tiny voice list.
 */
import { bossGreeting, pickVoice, voicePreset } from "./soundFx";

function synth(): SpeechSynthesis | null {
  try {
    return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  } catch {
    return null;
  }
}

function voicesReady(s: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const now = s.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(s.getVoices());
    const timer = setTimeout(done, 600);
    s.addEventListener(
      "voiceschanged",
      () => {
        clearTimeout(timer);
        done();
      },
      { once: true },
    );
  });
}

export async function speakText(text: string, voiceType: string | null | undefined, volume = 1): Promise<boolean> {
  const s = synth();
  if (!s || volume <= 0) return false;
  try {
    const preset = voicePreset(voiceType);
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(await voicesReady(s), preset.id);
    if (voice) {
      utter.voice = voice;
      if (voice.lang) utter.lang = voice.lang;
    }
    utter.pitch = preset.pitch;
    utter.rate = preset.rate;
    utter.volume = Math.max(0, Math.min(1, volume));
    s.cancel(); // never queue greetings on top of each other
    s.speak(utter);
    return true;
  } catch {
    return false;
  }
}

/** Speak the boss greeting for this user. Returns false if TTS is unavailable/blocked. */
export function speakWelcome(
  name: string | null | undefined,
  opts: { voiceType?: string | null; greetingStyle?: string | null; volume?: number } = {},
): Promise<boolean> {
  return speakText(bossGreeting(name, opts.greetingStyle), opts.voiceType, opts.volume ?? 1);
}

/** Settings preview: hear the selected voice type right away. */
export function previewVoice(voiceType: string | null | undefined, name?: string | null, greetingStyle?: string | null) {
  return speakWelcome(name, { voiceType, greetingStyle, volume: 1 });
}

export function stopWelcomeVoice() {
  try {
    synth()?.cancel();
  } catch {
    /* ignore */
  }
}
