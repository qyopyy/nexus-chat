import { prefs } from "./prefs";
import type { CallLinkPhase } from "./callLink";

const LINE: Record<CallLinkPhase, string> = {
  connecting: "Connecting",
  waiting: "Waiting",
  connected: "Connected",
  disconnecting: "Disconnecting",
  "high-ping": "High ping",
};

const FEMALE = /female|samantha|karen|moira|serena|fiona|victoria|allison|ava|susan|zira|kate|jenny|aria|libby|sonia|martha|hazel|tessa|veena|kathy|salli|joanna|ivy|kimberly|kendra|nicole|raveena|amy|emma|nicky/i;
const MALE = /\bmale\b|\bdaniel\b|\balex\b|\bfred\b|\btom\b|\brishi\b|\barthur\b/i;

function femaleVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const pool = english.length ? english : voices;
  return (
    pool.find((v) => FEMALE.test(v.name) && !MALE.test(v.name)) ??
    pool.find((v) => !MALE.test(v.name)) ??
    pool[0] ??
    null
  );
}

let queued: string | null = null;

function speakNow(text: string) {
  const synth = window.speechSynthesis;
  const voice = femaleVoice();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 1;
  if (voice) {
    utter.voice = voice;
    utter.lang = voice.lang;
    utter.pitch = FEMALE.test(voice.name) ? 1 : 1.12;
  } else {
    utter.lang = "en-US";
    utter.pitch = 1.15;
  }
  synth.cancel();
  synth.speak(utter);
}

/** Spoken call status. Uses the device's female text-to-speech voice, not a chime. */
export function announceCallLink(phase: CallLinkPhase | null) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  if (!phase) return;
  if (!prefs().uiSounds) return;
  const text = LINE[phase];
  const synth = window.speechSynthesis;
  if (!synth.getVoices().length) {
    queued = text;
    const onVoices = () => {
      synth.removeEventListener("voiceschanged", onVoices);
      const pending = queued;
      queued = null;
      if (pending) speakNow(pending);
    };
    synth.addEventListener("voiceschanged", onVoices);
    synth.getVoices();
    return;
  }
  queued = null;
  try {
    speakNow(text);
  } catch {
    /* this device has no speech voice */
  }
}
