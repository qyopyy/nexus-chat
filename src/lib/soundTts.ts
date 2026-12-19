/** Spoken sound-pad lines. Playback uses the browser voice on each listener. */

export type TtsPreset = { id: string; name: string; emoji: string; text: string };

export const TTS_PRESETS: TtsPreset[] = [
  { id: "welcome", name: "Welcome", emoji: "👋", text: "Welcome in." },
  { id: "hello", name: "Hello", emoji: "🙂", text: "Hello, everyone." },
  { id: "thanks", name: "Thanks", emoji: "🙏", text: "Thank you." },
  { id: "brb", name: "Be right back", emoji: "⏳", text: "I'll be right back." },
  { id: "mute", name: "Please mute", emoji: "🔇", text: "Please mute your microphone." },
  { id: "ready", name: "Ready", emoji: "✅", text: "I'm ready." },
  { id: "go", name: "Let's go", emoji: "🚀", text: "Let's go." },
  { id: "gg", name: "Good game", emoji: "🏁", text: "Good game." },
  { id: "sorry", name: "Sorry", emoji: "💬", text: "Sorry about that." },
  { id: "birthday", name: "Birthday", emoji: "🎂", text: "Happy birthday." },
  { id: "congrats", name: "Congrats", emoji: "🎉", text: "Congratulations." },
  { id: "later", name: "Talk later", emoji: "🕒", text: "Talk to you later." },
];

export function cleanTts(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, 280);
}

export function speakTts(text: string, volume = 1) {
  const line = cleanTts(text);
  if (!line || typeof window === "undefined" || !window.speechSynthesis) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(line);
  utter.volume = Math.max(0, Math.min(1, volume));
  utter.rate = 1;
  window.speechSynthesis.speak(utter);
  return true;
}

export function stopTts() {
  if (typeof window === "undefined") return;
  window.speechSynthesis?.cancel();
}
