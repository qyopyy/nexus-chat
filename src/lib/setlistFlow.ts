/**
 * Setlist Flow (slate 2026-12-23) — a setlist builder that thinks in flow:
 * every track carries BPM + Camelot key, transitions are scored for harmonic
 * compatibility and tempo jumps, and the set gets an energy arc. Builds on
 * the same Camelot maths as the harmonic-mixing tool. Pure; device-local.
 */

export type SetTrack = {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  /** Camelot code like "8A" / "11B"; "" when unknown */
  camelot: string;
  /** length in seconds */
  seconds: number;
  energy: number; // 1–10
};

export type Setlist = { id: string; name: string; tracks: SetTrack[]; updatedAt: number };

let seq = 0;
export function setId(): string {
  seq += 1;
  return `sl${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptySetlist(): Setlist {
  return { id: setId(), name: "", tracks: [], updatedAt: Date.now() };
}

export function emptyTrack(): SetTrack {
  return { id: setId(), title: "", artist: "", bpm: 0, camelot: "", seconds: 210, energy: 5 };
}

/** Parse "8a", "11B", " 8A " → { num, letter } or null. */
export function parseCamelot(code: string): { num: number; letter: "A" | "B" } | null {
  const m = /^\s*(1[0-2]|[1-9])\s*([AB])\s*$/i.exec(code ?? "");
  if (!m) return null;
  return { num: Number(m[1]), letter: m[2].toUpperCase() as "A" | "B" };
}

export type TransitionScore = {
  /** 0–100, higher = smoother */
  score: number;
  label: "Perfect" | "Smooth" | "Workable" | "Clash";
  notes: string[];
};

/**
 * Score a transition: same key or ±1 on the wheel with the same letter is
 * perfect; a relative major/minor flip (same number, other letter) is smooth;
 * tempo doubles/halves count as in-time.
 */
export function scoreTransition(a: SetTrack, b: SetTrack): TransitionScore {
  const notes: string[] = [];
  let score = 100;
  const ka = parseCamelot(a.camelot);
  const kb = parseCamelot(b.camelot);
  if (ka && kb) {
    const step = Math.min((kb.num - ka.num + 12) % 12, (ka.num - kb.num + 12) % 12);
    if (step === 0 && ka.letter === kb.letter) notes.push("Same key");
    else if (step === 0) {
      score -= 12;
      notes.push("Relative major/minor flip — smooth if the melody rests");
    } else if (step === 1 && ka.letter === kb.letter) {
      score -= 8;
      notes.push("One step on the Camelot wheel — classic energy lift/drop");
    } else if (step === 1) {
      score -= 28;
      notes.push("Wheel step plus a mode flip — noticeable");
    } else if (step === 6) {
      score -= 45;
      notes.push("Tritone jump — the harshest key clash");
    } else {
      score -= 20 + step * 4;
      notes.push(`${step} steps away on the wheel`);
    }
  } else if (a.camelot || b.camelot) {
    score -= 10;
    notes.push("One key unknown — score is tempo-only");
  }
  if (a.bpm > 0 && b.bpm > 0) {
    const ratio = Math.max(a.bpm, b.bpm) / Math.min(a.bpm, b.bpm);
    const eff = ratio >= 1.9 && ratio <= 2.1 ? 1 : ratio; // double/half-time reads as matched
    const pct = Math.abs(eff - 1) * 100;
    if (pct <= 3) notes.push("Tempos nearly identical");
    else if (pct <= 6) score -= 10;
    else if (pct <= 12) {
      score -= 25;
      notes.push(`${pct.toFixed(0)}% tempo jump — pitch faders will work hard`);
    } else {
      score -= 40;
      notes.push(`${pct.toFixed(0)}% tempo jump — plan a breakdown or echo-out`);
    }
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const label = score >= 85 ? "Perfect" : score >= 65 ? "Smooth" : score >= 40 ? "Workable" : "Clash";
  return { score, label, notes };
}

export function setStats(tracks: readonly SetTrack[]): { seconds: number; avgBpm: number; avgScore: number | null; clashes: number } {
  const seconds = tracks.reduce((a, t) => a + (t.seconds || 0), 0);
  const bpms = tracks.filter((t) => t.bpm > 0);
  const avgBpm = bpms.length ? Math.round(bpms.reduce((a, t) => a + t.bpm, 0) / bpms.length) : 0;
  if (tracks.length < 2) return { seconds, avgBpm, avgScore: null, clashes: 0 };
  let sum = 0;
  let clashes = 0;
  for (let i = 0; i < tracks.length - 1; i++) {
    const s = scoreTransition(tracks[i], tracks[i + 1]);
    sum += s.score;
    if (s.label === "Clash") clashes += 1;
  }
  return { seconds, avgBpm, avgScore: Math.round(sum / (tracks.length - 1)), clashes };
}

/** Suggest the index a new track fits best at (smoothest neighbours). */
export function bestSlot(tracks: readonly SetTrack[], candidate: SetTrack): number {
  if (tracks.length === 0) return 0;
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i <= tracks.length; i++) {
    let s = 0;
    let n = 0;
    if (i > 0) {
      s += scoreTransition(tracks[i - 1], candidate).score;
      n += 1;
    }
    if (i < tracks.length) {
      s += scoreTransition(candidate, tracks[i]).score;
      n += 1;
    }
    const avg = n ? s / n : 0;
    if (avg > bestScore) {
      bestScore = avg;
      best = i;
    }
  }
  return best;
}

export function setlistToText(list: Setlist): string {
  const stats = setStats(list.tracks);
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const lines = [
    `SETLIST — ${list.name || "Untitled set"}`,
    `${list.tracks.length} tracks · ${mm(stats.seconds)}${stats.avgBpm ? ` · avg ${stats.avgBpm} BPM` : ""}${stats.avgScore !== null ? ` · flow score ${stats.avgScore}/100` : ""}`,
    "",
    ...list.tracks.flatMap((t, i) => {
      const row = `${String(i + 1).padStart(2, "0")}. ${t.title || "—"}${t.artist ? ` — ${t.artist}` : ""} · ${t.bpm ? `${t.bpm} BPM` : "— BPM"} · ${t.camelot || "—"} · ${mm(t.seconds || 0)} · energy ${t.energy}/10`;
      if (i === list.tracks.length - 1) return [row];
      const tr = scoreTransition(t, list.tracks[i + 1]);
      return [row, `    → ${tr.label} (${tr.score})${tr.notes.length ? ` — ${tr.notes[0]}` : ""}`];
    }),
  ];
  return lines.join("\n");
}

const KEY = "nexus.setlistsFlow.v1";

export function loadSetlists(): Setlist[] {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Setlist[];
    return Array.isArray(arr) ? arr.filter((s) => s && typeof s.id === "string" && Array.isArray(s.tracks)) : [];
  } catch {
    return [];
  }
}

export function saveSetlists(lists: Setlist[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(lists.slice(0, 30)));
  } catch {
    /* in-memory only */
  }
}
