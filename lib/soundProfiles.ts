// Sound profiles (pure): 5-band EQ presets for the Nexus music player (80 Hz, 250 Hz, 1 kHz, 4 kHz, 12 kHz, ±12 dB).
// Apps cannot change AirPods' own noise control or system EQ on iPhone; these shape what Nexus plays into them.

export type SoundProfile = { id: string; label: string; hint: string; eq: [number, number, number, number, number] };

export const SOUND_PROFILES: readonly SoundProfile[] = [
  { id: "flat", label: "Flat", hint: "No change", eq: [0, 0, 0, 0, 0] },
  { id: "pro", label: "AirPods Pro tune", hint: "Gentle warmth, clearer highs", eq: [-1, -1, 1, 2, 2] },
  { id: "bass", label: "Bass mode", hint: "Deep, heavy low end", eq: [10, 6, -1, 1, 3] },
  { id: "hiphop", label: "Hip hop", hint: "Hard sub-bass, voices forward", eq: [8, 3, 1, 3, 2] },
  { id: "electronic", label: "Electronic", hint: "Punchy lows, glassy highs", eq: [6, 2, -2, 2, 6] },
  { id: "grammy", label: "Grammy nomination master", hint: "Polished mastering curve: tight low end, clean mids, air on top", eq: [3, -2, 1, 3, 4] },
  { id: "rock", label: "Rock", hint: "Crunchy mids, bright top", eq: [5, 2, -2, 3, 4] },
  { id: "pop", label: "Pop", hint: "Warm, forward, friendly", eq: [1, 2, 3, 1, -1] },
  { id: "rnb", label: "R&B", hint: "Smooth low end, soft highs", eq: [6, 4, 1, 1, 1] },
  { id: "jazz", label: "Jazz", hint: "Rounded and airy", eq: [3, 1, -1, 2, 4] },
  { id: "classical", label: "Classical", hint: "Natural, gentle sparkle", eq: [2, 1, 0, 1, 3] },
  { id: "acoustic", label: "Acoustic", hint: "Wood and strings come alive", eq: [3, 2, 1, 3, 3] },
  { id: "lofi", label: "Lo-fi", hint: "Dusty, warm, rolled-off highs", eq: [4, 3, -1, -5, -8] },
  { id: "metal", label: "Metal", hint: "Tight lows, scooped mids, bite", eq: [4, -1, -3, 5, 5] },
  { id: "kpop", label: "K-pop", hint: "Punchy bass, shiny vocals", eq: [5, 1, 1, 3, 5] },
  { id: "latin", label: "Latin", hint: "Rhythm and percussion up", eq: [6, 3, 0, 2, 3] },
  { id: "workout", label: "Workout", hint: "Drive and energy", eq: [7, 3, 0, 4, 4] },
  { id: "gaming", label: "Gaming", hint: "Footsteps and cues clearer", eq: [-3, -2, 3, 6, 3] },
  { id: "cinema", label: "Cinema", hint: "Rumble and clear dialogue", eq: [6, 3, -1, 1, 3] },
  { id: "focus", label: "Deep focus", hint: "Calm, no harsh edges", eq: [-3, 0, 2, 0, -3] },
  { id: "speaker", label: "Small speakers", hint: "Cuts bass tiny speakers can't play", eq: [-6, 2, 3, 3, 1] },
  { id: "vocal", label: "Vocal boost", hint: "Voices up front", eq: [-2, 1, 5, 4, 1] },
  { id: "treble", label: "Treble boost", hint: "Crisp and bright", eq: [-2, -1, 0, 4, 8] },
  { id: "podcast", label: "Podcast", hint: "Clear speech, less rumble", eq: [-6, 0, 5, 3, -2] },
  { id: "night", label: "Late night", hint: "Softer boom and hiss", eq: [-2, 0, 0, -3, -5] },
];

/** Which preset these 5 gains equal (±0.5 dB each), else "custom". */
export function matchProfile(eq: number[]): string {
  if (!Array.isArray(eq) || eq.length !== 5) return "custom";
  const hit = SOUND_PROFILES.find((p) => p.eq.every((g, i) => Math.abs(g - (Number(eq[i]) || 0)) <= 0.5));
  return hit ? hit.id : "custom";
}

export const profileById = (id: string) => SOUND_PROFILES.find((p) => p.id === id);

const KEY = "nexus.soundprofile";
/** Each pair of headphones remembers its own chosen profile on this device. */
export function getItemProfile(itemId: string): string | null {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, string>;
    return profileById(m[itemId]) ? m[itemId] : null;
  } catch {
    return null;
  }
}
export function setItemProfile(itemId: string, profileId: string) {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, string>;
    m[itemId] = profileId;
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* private mode */
  }
}
