/** Apps wave (1.42.0) — pure logic for Stopwatch, Sound Meter, Focus
 *  Sounds and the Interval Timer. Audio/DOM live in the components. */

// ── Stopwatch ─────────────────────────────────────────────────────────────
export type Lap = { n: number; totalMs: number; splitMs: number };

export function lapFromTotals(totals: number[]): Lap[] {
  return totals.map((totalMs, i) => ({
    n: i + 1,
    totalMs,
    splitMs: totalMs - (i > 0 ? totals[i - 1]! : 0),
  }));
}

export function formatStopwatch(ms: number): string {
  const t = Math.max(0, Math.floor(ms));
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const cs = Math.floor((t % 1000) / 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function lapExtremes(laps: Lap[]): { fastest: Lap | null; slowest: Lap | null } {
  if (laps.length < 2) return { fastest: laps[0] ?? null, slowest: laps[0] ?? null };
  let fastest = laps[0]!;
  let slowest = laps[0]!;
  for (const l of laps) {
    if (l.splitMs < fastest.splitMs) fastest = l;
    if (l.splitMs > slowest.splitMs) slowest = l;
  }
  return { fastest, slowest };
}

// ── Sound Meter ───────────────────────────────────────────────────────────
/** dBFS from an RMS sample (0..1). Silence floors at -80 dBFS. */
export function dbFromRms(rms: number): number {
  if (!rms || rms <= 0) return -80;
  return Math.max(-80, Math.round(20 * Math.log10(rms) * 10) / 10);
}

/** Rough real-world loudness estimate: dBFS + a typical phone-mic offset.
 *  Labelled as an estimate in the UI — phone mics are not calibrated. */
export function estimateDbSpl(dbFs: number): number {
  return Math.max(0, Math.round(dbFs + 95));
}

export function loudnessLabel(dbSpl: number): string {
  if (dbSpl < 30) return "Quiet room";
  if (dbSpl < 50) return "Soft conversation";
  if (dbSpl < 65) return "Conversation";
  if (dbSpl < 80) return "Loud — vacuum / busy street";
  if (dbSpl < 95) return "Very loud — club / shouting";
  if (dbSpl < 110) return "Concert front rows";
  return "Hearing risk — protect your ears";
}

/** Peak-hold with slow decay, like a real meter bridge. */
export function peakDecay(peak: number, current: number, elapsedMs: number): number {
  if (current >= peak) return current;
  return Math.max(current, peak - elapsedMs * 0.01);
}

// ── Focus Sounds ──────────────────────────────────────────────────────────
export type SoundLayer = { id: string; name: string; emoji: string; kind: "noise" | "tone"; color: string; freq?: number };

export const SOUND_LAYERS: SoundLayer[] = [
  { id: "rain", name: "Rain", emoji: "🌧️", kind: "noise", color: "#38bdf8" },
  { id: "brown", name: "Deep rumble", emoji: "🌊", kind: "noise", color: "#a16207" },
  { id: "pink", name: "Soft hiss", emoji: "🌸", kind: "noise", color: "#f472b6" },
  { id: "wind", name: "Wind", emoji: "🍃", kind: "noise", color: "#4ade80" },
  { id: "hum40", name: "40 Hz hum", emoji: "🎛️", kind: "tone", color: "#818cf8", freq: 40 },
  { id: "hum432", name: "432 Hz tone", emoji: "🎵", kind: "tone", color: "#c084fc", freq: 432 },
];

export type MixPreset = { name: string; mix: Record<string, number> };

export const MIX_PRESETS: MixPreset[] = [
  { name: "Rainy studio", mix: { rain: 0.7, brown: 0.25 } },
  { name: "Deep focus", mix: { brown: 0.6, pink: 0.3, hum40: 0.2 } },
  { name: "Night train", mix: { brown: 0.5, wind: 0.35, rain: 0.2 } },
  { name: "Cafe air", mix: { pink: 0.45, wind: 0.2 } },
];

/** Total mix gain, soft-clamped so stacked layers don't clip harshly. */
export function mixGain(mix: Record<string, number>): number {
  const sum = Object.values(mix).reduce((a, v) => a + Math.max(0, v), 0);
  return sum <= 1 ? sum : 1 / Math.sqrt(sum);
}

export function parseMix(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, number>;
    const out: Record<string, number> = {};
    for (const l of SOUND_LAYERS) {
      const n = Number(v[l.id]);
      if (Number.isFinite(n) && n > 0) out[l.id] = Math.min(1, n);
    }
    return out;
  } catch {
    return {};
  }
}

// ── Interval Timer ────────────────────────────────────────────────────────
export type IntervalConfig = { workSec: number; restSec: number; rounds: number; warmupSec: number };

export type IntervalPhase = { kind: "warmup" | "work" | "rest" | "done"; round: number; secLeft: number; totalSec: number };

export function intervalTotalSec(cfg: IntervalConfig): number {
  return cfg.warmupSec + cfg.rounds * cfg.workSec + Math.max(0, cfg.rounds - 1) * cfg.restSec;
}

/** Where are we `elapsed` seconds into the plan? */
export function intervalPhaseAt(cfg: IntervalConfig, elapsed: number): IntervalPhase {
  const total = intervalTotalSec(cfg);
  if (elapsed >= total) return { kind: "done", round: cfg.rounds, secLeft: 0, totalSec: total };
  if (elapsed < cfg.warmupSec) return { kind: "warmup", round: 0, secLeft: Math.ceil(cfg.warmupSec - elapsed), totalSec: total };
  let t = elapsed - cfg.warmupSec;
  for (let round = 1; round <= cfg.rounds; round++) {
    if (t < cfg.workSec) return { kind: "work", round, secLeft: Math.ceil(cfg.workSec - t), totalSec: total };
    t -= cfg.workSec;
    if (round < cfg.rounds) {
      if (t < cfg.restSec) return { kind: "rest", round, secLeft: Math.ceil(cfg.restSec - t), totalSec: total };
      t -= cfg.restSec;
    }
  }
  return { kind: "done", round: cfg.rounds, secLeft: 0, totalSec: total };
}
