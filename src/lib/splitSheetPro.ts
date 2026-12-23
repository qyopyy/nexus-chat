/**
 * Split Sheet Pro (slate 2026-12-23) — a full royalty split-sheet document
 * builder: collaborators with roles and shares, legal/PRO details, a hard
 * 100% check, per-person payout maths for any royalty amount, and plain-text
 * + CSV exports a lawyer/distributor can read. Pure and device-local; the
 * lightweight estimator in MoreApps/Pro tools stays untouched.
 */

export type SplitRole = "Artist" | "Featured artist" | "Producer" | "Songwriter" | "Composer" | "Publisher" | "Label" | "Other";

export type SplitPerson = {
  id: string;
  name: string;
  role: SplitRole;
  /** share of the whole, in percent (0–100, one decimal allowed) */
  share: number;
  legalName: string;
  pro: string; // performing rights org, e.g. ASCAP / BMI / PRS / ARTISJUS
  ipi: string; // IPI/CAE number, free text
  email: string;
};

export type SplitSheet = {
  id: string;
  title: string;
  artist: string;
  isrc: string;
  date: string; // yyyy-mm-dd
  people: SplitPerson[];
  notes: string;
  updatedAt: number;
};

export const SPLIT_ROLES: SplitRole[] = ["Artist", "Featured artist", "Producer", "Songwriter", "Composer", "Publisher", "Label", "Other"];

let seq = 0;
export function splitId(): string {
  seq += 1;
  return `sp${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyPerson(role: SplitRole = "Artist"): SplitPerson {
  return { id: splitId(), name: "", role, share: 0, legalName: "", pro: "", ipi: "", email: "" };
}

export function emptySheet(): SplitSheet {
  return {
    id: splitId(),
    title: "",
    artist: "",
    isrc: "",
    date: new Date().toISOString().slice(0, 10),
    people: [emptyPerson("Artist"), emptyPerson("Producer")],
    notes: "",
    updatedAt: Date.now(),
  };
}

/** Total of all shares, rounded to one decimal so 33.3+33.3+33.4 reads 100. */
export function shareTotal(people: readonly SplitPerson[]): number {
  return Math.round(people.reduce((a, p) => a + (Number.isFinite(p.share) ? p.share : 0), 0) * 10) / 10;
}

export type SplitIssue = { personId?: string; message: string };

export function validateSheet(sheet: SplitSheet): SplitIssue[] {
  const issues: SplitIssue[] = [];
  if (!sheet.title.trim()) issues.push({ message: "Add the song title" });
  if (sheet.people.length === 0) issues.push({ message: "Add at least one collaborator" });
  for (const p of sheet.people) {
    if (!p.name.trim()) issues.push({ personId: p.id, message: "A collaborator is missing a name" });
    if (!(p.share > 0)) issues.push({ personId: p.id, message: `${p.name.trim() || "A collaborator"} has a 0% share` });
    if (p.share > 100) issues.push({ personId: p.id, message: `${p.name.trim() || "A collaborator"} is over 100%` });
    if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) issues.push({ personId: p.id, message: `${p.name.trim() || "A collaborator"}'s email looks invalid` });
  }
  const total = shareTotal(sheet.people);
  if (sheet.people.length > 0 && Math.abs(total - 100) > 0.001) {
    issues.push({ message: `Shares add up to ${total}% — a split sheet must total exactly 100%` });
  }
  return issues;
}

/** Even out shares so they total exactly 100 (last person absorbs rounding). */
export function evenSplit(people: SplitPerson[]): SplitPerson[] {
  if (people.length === 0) return people;
  const each = Math.floor((100 / people.length) * 10) / 10;
  const out = people.map((p) => ({ ...p, share: each }));
  const drift = Math.round((100 - shareTotal(out)) * 10) / 10;
  out[out.length - 1] = { ...out[out.length - 1], share: Math.round((out[out.length - 1].share + drift) * 10) / 10 };
  return out;
}

/** What each person earns from a royalty amount, in the same currency unit. */
export function payouts(sheet: SplitSheet, amount: number): { person: SplitPerson; amount: number }[] {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  return sheet.people.map((person) => ({ person, amount: Math.round(((safe * person.share) / 100) * 100) / 100 }));
}

const esc = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function sheetToText(sheet: SplitSheet): string {
  const lines: string[] = [
    `SPLIT SHEET — ${esc(sheet.title) || "Untitled"}`,
    `Artist: ${esc(sheet.artist) || "—"}${sheet.isrc ? ` · ISRC: ${esc(sheet.isrc)}` : ""} · Date: ${sheet.date}`,
    "",
    "Collaborators:",
    ...sheet.people.map((p, i) => {
      const bits = [`${i + 1}. ${esc(p.name) || "—"} — ${p.role} — ${p.share}%`];
      if (p.legalName) bits.push(`legal: ${esc(p.legalName)}`);
      if (p.pro) bits.push(`PRO: ${esc(p.pro)}${p.ipi ? ` ${esc(p.ipi)}` : ""}`);
      if (p.email) bits.push(esc(p.email));
      return "  " + bits.join(" · ");
    }),
    "",
    `Total: ${shareTotal(sheet.people)}%`,
  ];
  if (sheet.notes.trim()) lines.push("", "Notes:", sheet.notes.trim());
  lines.push("", "Signatures:", ...sheet.people.map((p) => `  ${esc(p.name) || "—"}: ______________________  Date: __________`));
  return lines.join("\n");
}

export function sheetToCsv(sheet: SplitSheet): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [
    ["Song", "Artist", "ISRC", "Date", "Name", "Role", "Share %", "Legal name", "PRO", "IPI/CAE", "Email"].map(q).join(","),
    ...sheet.people.map((p) =>
      [sheet.title, sheet.artist, sheet.isrc, sheet.date, p.name, p.role, String(p.share), p.legalName, p.pro, p.ipi, p.email].map(q).join(","),
    ),
  ];
  return rows.join("\n");
}

const KEY = "nexus.splitSheets.v1";

export function loadSheets(): SplitSheet[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as SplitSheet[];
    return Array.isArray(arr) ? arr.filter((s) => s && typeof s.id === "string" && Array.isArray(s.people)) : [];
  } catch {
    return [];
  }
}

export function saveSheets(sheets: SplitSheet[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(sheets.slice(0, 50)));
  } catch {
    /* storage full/blocked — the builder still works in-memory */
  }
}
