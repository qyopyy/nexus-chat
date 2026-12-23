/**
 * Collab Brief Board (slate 2026-12-23) — post a beat brief (BPM/key,
 * vibe tags, references, deadline), collect verse offers and notes from
 * collaborators, and export the whole thing as share text. Everything is
 * stored on THIS device only — the board is a local workspace, not a
 * synced room, and the UI says so.
 */

export type BriefOffer = { id: string; name: string; note: string; link: string; createdAt: number };

export type CollabBrief = {
  id: string;
  title: string;
  bpm: number;
  musicalKey: string;
  vibeTags: string[];
  references: string; // free text, one ref per line
  deadline: string; // yyyy-mm-dd, "" = open
  status: "open" | "closed";
  offers: BriefOffer[];
  createdAt: number;
  updatedAt: number;
};

let seq = 0;
export function briefId(): string {
  seq += 1;
  return `cb${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyBrief(): CollabBrief {
  return {
    id: briefId(),
    title: "",
    bpm: 0,
    musicalKey: "",
    vibeTags: [],
    references: "",
    deadline: "",
    status: "open",
    offers: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function emptyOffer(): BriefOffer {
  return { id: briefId(), name: "", note: "", link: "", createdAt: Date.now() };
}

/** Parse a comma/space separated tag string into clean unique tags. */
export function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const tag = part.trim().replace(/^#+/, "").toLowerCase();
    if (tag && !seen.has(tag) && out.length < 12) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function validateBrief(b: CollabBrief): string[] {
  const issues: string[] = [];
  if (!b.title.trim()) issues.push("Give the brief a title");
  if (b.bpm > 0 && (b.bpm < 40 || b.bpm > 300)) issues.push("BPM looks off (40–300)");
  if (b.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(b.deadline)) issues.push("Deadline must be yyyy-mm-dd");
  return issues;
}

/** Days until the deadline (negative = overdue); null when no deadline. */
export function daysUntil(deadline: string, nowMs: number = Date.now()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  const [y, m, d] = deadline.split("-").map(Number);
  const target = new Date(y, m - 1, d, 23, 59, 59).getTime();
  return Math.ceil((target - nowMs) / 86_400_000);
}

const esc = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function briefToText(b: CollabBrief): string {
  const days = daysUntil(b.deadline);
  const lines = [
    `🎧 COLLAB BRIEF — ${esc(b.title) || "Untitled beat"}`,
    [
      b.bpm > 0 ? `${b.bpm} BPM` : null,
      b.musicalKey ? `Key: ${esc(b.musicalKey)}` : null,
      b.deadline ? `Deadline: ${b.deadline}${days !== null ? (days < 0 ? ` (${Math.abs(days)}d overdue)` : days === 0 ? " (today!)" : ` (${days}d left)`) : ""}` : null,
      `Status: ${b.status}`,
    ]
      .filter(Boolean)
      .join(" · "),
  ];
  if (b.vibeTags.length) lines.push(`Vibe: ${b.vibeTags.map((t) => `#${t}`).join(" ")}`);
  const refs = b.references.split("\n").map((r) => r.trim()).filter(Boolean);
  if (refs.length) lines.push("", "References:", ...refs.map((r) => `  • ${r}`));
  if (b.offers.length) {
    lines.push("", `Offers / notes (${b.offers.length}):`);
    for (const o of b.offers) {
      lines.push(`  • ${esc(o.name) || "Anonymous"}: ${esc(o.note)}${o.link ? ` — ${esc(o.link)}` : ""}`);
    }
  }
  lines.push("", "Reply with your verse offer — made with Nexus Collab Briefs (stored on the sender's device).");
  return lines.join("\n");
}

const KEY = "nexus.collabBriefs.v1";

export function loadBriefs(): CollabBrief[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as CollabBrief[];
    return Array.isArray(arr) ? arr.filter((b) => b && typeof b.id === "string" && Array.isArray(b.offers)) : [];
  } catch {
    return [];
  }
}

export function saveBriefs(briefs: CollabBrief[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(briefs.slice(0, 50)));
  } catch {
    /* storage full/blocked */
  }
}
