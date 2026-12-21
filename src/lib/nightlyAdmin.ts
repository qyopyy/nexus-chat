// nightlyAdmin.ts — pure, dependency-free logic for admin / Power Desk tools.
//
// Five features live here:
//   1. Moderation digest      — copy-ready daily moderation summary text.
//   2. Welcome DM builder     — templates + rendering + sanity checks.
//   3. Word-filter sandbox    — test a word list against sample text safely.
//   4. Status widget builder  — copy-ready public status block.
//   5. My-data export         — manifest for a personal data export.
// Nothing here touches storage, the network, or the DOM, so every function
// can be unit-tested and reused from any UI surface.

// ---------------------------------------------------------------------------
// 1. Moderation digest
// ---------------------------------------------------------------------------

export type DigestInput = {
  openReports: number;
  oldestReportHours: number;
  actionsToday: number;
  actionsByKind: Record<string, number>;
  topReasons: { reason: string; count: number }[];
  slaBreaches: number;
  activeStaff: number;
};

export type ModerationDigest = {
  headline: string;
  lines: string[];
  text: string;
};

/**
 * Risk level thresholds (documented so staff can predict the headline):
 *   - "critical": slaBreaches >= 3 OR openReports >= 50
 *   - "busy":     slaBreaches >= 1 OR openReports >= 20
 *   - "normal":   openReports >= 5
 *   - "calm":     anything below that
 * The first matching level (checked critical -> calm) wins.
 */
export function riskLevel(input: DigestInput): "calm" | "normal" | "busy" | "critical" {
  if (input.slaBreaches >= 3 || input.openReports >= 50) return "critical";
  if (input.slaBreaches >= 1 || input.openReports >= 20) return "busy";
  if (input.openReports >= 5) return "normal";
  return "calm";
}

export function moderationDigest(input: DigestInput, dateLabel: string): ModerationDigest {
  const level = riskLevel(input);
  const headline =
    `Moderation digest — ${dateLabel}: ${level} ` +
    `(${input.openReports} open report${input.openReports === 1 ? "" : "s"}, ` +
    `${input.slaBreaches} SLA breach${input.slaBreaches === 1 ? "" : "es"})`;

  const reasons = [...input.topReasons].sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
  const kinds = Object.entries(input.actionsByKind).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const kindTotal = kinds.reduce((sum, [, n]) => sum + n, 0);

  const lines: string[] = [
    headline,
    `Open reports: ${input.openReports} (oldest ${input.oldestReportHours}h old)`,
    `SLA breaches: ${input.slaBreaches}`,
    `Active staff: ${input.activeStaff}`,
    `Actions today: ${input.actionsToday} (by kind total: ${kindTotal})`,
  ];
  if (kinds.length > 0) {
    lines.push(`Actions by kind: ${kinds.map(([kind, n]) => `${kind} ${n}`).join(", ")}`);
  } else {
    lines.push("Actions by kind: none recorded");
  }
  if (reasons.length > 0) {
    lines.push("Top reasons:");
    for (const { reason, count } of reasons) lines.push(`- ${reason}: ${count}`);
  } else {
    lines.push("Top reasons: none");
  }

  return { headline, lines, text: lines.join("\n") };
}

// ---------------------------------------------------------------------------
// 2. Welcome DM builder
// ---------------------------------------------------------------------------

export type WelcomeTemplate = { id: string; name: string; body: string };

export const WELCOME_TEMPLATES: WelcomeTemplate[] = [
  {
    id: "friendly",
    name: "Friendly",
    body: "Hey {name}, welcome to {server}! 🎉 Please check {rules} first, then say hi in {channels}. Glad you're here!",
  },
  {
    id: "short",
    name: "Short & sweet",
    body: "Welcome to {server}, {name}! Read {rules} and jump into {channels}.",
  },
  {
    id: "creator",
    name: "Creator focused",
    body: "Welcome {name} to {server} — a home for creators. Start with {rules}, share your work in {channels}, and enjoy!",
  },
  {
    id: "formal",
    name: "Formal",
    body: "Hello {name}, and welcome to {server}. Please review {rules} before posting, and find the main conversations in {channels}.",
  },
];

export type WelcomeVars = {
  name: string;
  server: string;
  rules?: string;
  channels?: string;
};

/** Replace {name}, {server}, {rules} and {channels}; missing optional vars get sensible defaults. */
export function renderWelcome(
  templateBody: string,
  vars: WelcomeVars & { rules?: string; channels?: string },
): string {
  const values: Record<string, string> = {
    name: vars.name?.trim() ? vars.name : "friend",
    server: vars.server?.trim() ? vars.server : "Nexus Chat",
    rules: vars.rules?.trim() ? vars.rules : "#rules",
    channels: vars.channels?.trim() ? vars.channels : "#general",
  };
  return templateBody.replace(/\{(name|server|rules|channels)\}/g, (_m, key: string) => values[key] ?? _m);
}

export function welcomeCheck(body: string): { ok: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (!body || body.trim().length === 0) warnings.push("Welcome message is empty.");
  if (body.length > 1000) warnings.push(`Welcome message is too long (${body.length} characters, max 1000).`);
  const leftover = body.match(/\{[a-zA-Z][a-zA-Z0-9_]*\}/g);
  if (leftover && leftover.length > 0) {
    warnings.push(`Unreplaced variable${leftover.length === 1 ? "" : "s"}: ${[...new Set(leftover)].join(", ")}`);
  }
  return { ok: warnings.length === 0, warnings };
}

// ---------------------------------------------------------------------------
// 3. Word-filter sandbox
// ---------------------------------------------------------------------------

export type FilterHit = { word: string; index: number; severity: "low" | "high" };
export type FilterWord = { word: string; severity: "low" | "high" };

/**
 * Neutral stand-in sample words for testing the sandbox. These are NOT real
 * slurs or profanity — they exist only so staff can try the filter safely.
 */
export const DEFAULT_FILTER_WORDS: FilterWord[] = [
  { word: "spamword", severity: "low" },
  { word: "freemoney", severity: "low" },
  { word: "scamlink", severity: "high" },
  { word: "badphrase", severity: "high" },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive matching. Verdict: any high -> block, any low -> review, none -> clean. */
export function testWordFilter(
  text: string,
  words: { word: string; severity: "low" | "high" }[],
): { hits: FilterHit[]; masked: string; verdict: "clean" | "review" | "block" } {
  const hits: FilterHit[] = [];
  for (const entry of words) {
    const word = entry.word?.trim();
    if (!word) continue;
    const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, "gi");
    for (const match of text.matchAll(re)) {
      hits.push({ word, index: match.index ?? 0, severity: entry.severity });
    }
  }
  hits.sort((a, b) => a.index - b.index || a.word.localeCompare(b.word));

  const chars = [...text];
  for (const hit of hits) {
    for (let i = hit.index; i < hit.index + hit.word.length && i < chars.length; i++) {
      chars[i] = "*";
    }
  }
  const masked = chars.join("");

  const verdict: "clean" | "review" | "block" = hits.some((h) => h.severity === "high")
    ? "block"
    : hits.length > 0
      ? "review"
      : "clean";
  return { hits, masked, verdict };
}

// ---------------------------------------------------------------------------
// 4. Status widget builder
// ---------------------------------------------------------------------------

export type StatusState = "operational" | "degraded" | "outage" | "maintenance";

export const STATUS_META: Record<StatusState, { label: string; emoji: string; color: string }> = {
  operational: { label: "Operational", emoji: "🟢", color: "#22c55e" },
  degraded: { label: "Degraded", emoji: "🟡", color: "#eab308" },
  outage: { label: "Outage", emoji: "🔴", color: "#ef4444" },
  maintenance: { label: "Maintenance", emoji: "🔧", color: "#3b82f6" },
};

// Worst-wins ranking: outage > degraded > maintenance > operational.
const STATUS_RANK: Record<StatusState, number> = {
  operational: 0,
  maintenance: 1,
  degraded: 2,
  outage: 3,
};

export function overallStatus(services: { name: string; state: StatusState }[]): StatusState {
  let worst: StatusState = "operational";
  for (const service of services) {
    if (STATUS_RANK[service.state] > STATUS_RANK[worst]) worst = service.state;
  }
  return worst;
}

export function statusWidgetText(
  services: { name: string; state: StatusState }[],
  updatedLabel: string,
): string {
  const overall = overallStatus(services);
  const meta = STATUS_META[overall];
  const lines: string[] = [
    `**Status: ${meta.emoji} ${meta.label}**`,
    `Updated: ${updatedLabel}`,
    "",
    ...services.map((s) => `- ${STATUS_META[s.state].emoji} ${s.name}: ${STATUS_META[s.state].label}`),
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 5. My-data export
// ---------------------------------------------------------------------------

/** Human-friendly byte size: one decimal place, trailing ".0" removed (e.g. 1536 -> "1.5 KB"). */
export function formatBytes(n: number): string {
  const value = Number.isFinite(n) && n > 0 ? n : 0;
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value;
  let unit = "B";
  for (const next of units) {
    if (size < 1024) break;
    size /= 1024;
    unit = next;
  }
  const rounded = size.toFixed(1).replace(/\.0$/, "");
  return `${rounded} ${unit}`;
}

function prettifyKey(key: string): string {
  const stripped = key.startsWith("nexus:") ? key.slice("nexus:".length) : key;
  const spaced = stripped
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  if (!spaced) return "Data";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function dataExportManifest(
  entries: { key: string; bytes: number }[],
): { files: { key: string; bytes: number; label: string }[]; totalBytes: number; text: string } {
  const files = entries
    .map((e) => ({ key: e.key, bytes: e.bytes, label: prettifyKey(e.key) }))
    .sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const lines: string[] = [
    `Data export: ${files.length} file${files.length === 1 ? "" : "s"}, ${formatBytes(totalBytes)} total`,
    ...files.map((f) => `- ${f.label} (${f.key}): ${formatBytes(f.bytes)}`),
  ];
  return { files, totalBytes, text: lines.join("\n") };
}
