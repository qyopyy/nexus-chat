/**
 * Admin / Power tools (1.52.0) — pure models for the storage quota
 * dashboard, the backup/export checker, the release-day checklist and
 * the new-member onboarding checklist. Data fetching lives in the panels.
 */

// ────────────────────────── storage quota dashboard ─────────────────────────

export type StorageUserRow = { id: string; username: string; usedBytes: number; quotaBytes: number | null };

export type StorageSummary = {
  totalUsed: number;
  totalQuota: number; // finite quotas only
  unlimitedUsers: number;
  overPct: { user: StorageUserRow; pct: number }[];
  top: StorageUserRow[];
};

export function storageSummary(rows: StorageUserRow[], topN = 8): StorageSummary {
  const totalUsed = rows.reduce((a, r) => a + Math.max(0, r.usedBytes), 0);
  let totalQuota = 0;
  let unlimitedUsers = 0;
  const over: { user: StorageUserRow; pct: number }[] = [];
  for (const r of rows) {
    if (r.quotaBytes === null || r.quotaBytes <= 0) {
      unlimitedUsers++;
      continue;
    }
    totalQuota += r.quotaBytes;
    const pct = Math.round((r.usedBytes / r.quotaBytes) * 100);
    if (pct >= 80) over.push({ user: r, pct });
  }
  over.sort((a, b) => b.pct - a.pct);
  const top = [...rows].sort((a, b) => b.usedBytes - a.usedBytes).slice(0, topN);
  return { totalUsed, totalQuota, unlimitedUsers, overPct: over, top };
}

export function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

// ─────────────────────────── backup/export checker ──────────────────────────

export type ExportFacts = {
  generatedAt: number | null; // epoch ms
  tables: number;
  rows: number;
  hasChecksum: boolean;
  hasMediaManifest: boolean;
  sizeBytes: number;
};

export type BackupCheck = { id: string; label: string; ok: boolean; detail: string };

export function backupChecks(f: ExportFacts, now: number): BackupCheck[] {
  const ageH = f.generatedAt ? Math.max(0, (now - f.generatedAt) / 3_600_000) : Infinity;
  return [
    {
      id: "exists",
      label: "An export exists",
      ok: f.generatedAt !== null,
      detail: f.generatedAt ? `Generated ${new Date(f.generatedAt).toLocaleString()}` : "No export has been recorded yet",
    },
    {
      id: "fresh",
      label: "Export is fresh (< 7 days)",
      ok: ageH <= 24 * 7,
      detail: f.generatedAt ? `${ageH < 48 ? `${Math.round(ageH)} h` : `${Math.round(ageH / 24)} d`} old` : "—",
    },
    {
      id: "tables",
      label: "Covers the core tables",
      ok: f.tables >= 10,
      detail: `${f.tables} tables in the manifest`,
    },
    {
      id: "rows",
      label: "Row counts look sane",
      ok: f.rows > 0,
      detail: `${f.rows.toLocaleString("en-US")} rows`,
    },
    {
      id: "checksum",
      label: "Checksum recorded",
      ok: f.hasChecksum,
      detail: f.hasChecksum ? "SHA-256 stored with the export" : "No checksum — a corrupt export would look fine",
    },
    {
      id: "media",
      label: "Media manifest included",
      ok: f.hasMediaManifest,
      detail: f.hasMediaManifest ? "Storage objects listed" : "Database only — Drive/Gram files are not in this export",
    },
    {
      id: "size",
      label: "Size is non-trivial",
      ok: f.sizeBytes > 10_000,
      detail: sizeText(f.sizeBytes),
    },
  ];
}

export function backupVerdict(checks: BackupCheck[]): { ok: number; total: number; label: string } {
  const ok = checks.filter((c) => c.ok).length;
  const label = ok === checks.length ? "Backup ready ✅" : ok >= checks.length - 2 ? "Mostly covered — check the gaps" : "Backup at risk ⚠️";
  return { ok, total: checks.length, label };
}

// ─────────────────────────── release-day checklist ──────────────────────────

export type ReleaseCheckItem = { id: string; label: string; hint: string; auto?: "health" | "version" };

export const RELEASE_DAY_ITEMS: ReleaseCheckItem[] = [
  { id: "merged", label: "Batch PR merged to main", hint: "One PR per batch, checks green before merge." },
  { id: "deployed", label: "Production deployment READY", hint: "Vercel shows the merge commit as the live deployment.", auto: "health" },
  { id: "version", label: "Live version matches What's New", hint: "The Updates tab version equals the release notes version.", auto: "version" },
  { id: "health", label: "Health endpoint OK (DB ok)", hint: "/api/health returns ok with db ok.", auto: "health" },
  { id: "migration", label: "Migration applied + verified (if the batch has one)", hint: "Run in a fresh SQL tab, then read the objects back." },
  { id: "smoke", label: "Smoke test: sign in, send a message, open Apps", hint: "Two minutes on the live site beats any dashboard." },
  { id: "announce", label: "Announced in the Updates tab / changelog", hint: "What's New entry shipped with the batch." },
  { id: "hq", label: "HQ board updated", hint: "Move the batch card to Done with PR + version." },
];

export function releaseProgress(done: Record<string, boolean>): { done: number; total: number; pct: number } {
  const total = RELEASE_DAY_ITEMS.length;
  const n = RELEASE_DAY_ITEMS.filter((i) => done[i.id]).length;
  return { done: n, total, pct: Math.round((n / total) * 100) };
}

// ─────────────────────────── onboarding checklist ───────────────────────────

export type OnboardingFacts = {
  hasAvatar: boolean;
  hasDisplayName: boolean;
  friendCount: number;
  sentMessage: boolean;
  joinedSpace: boolean;
  postedStory: boolean;
  playedGame: boolean;
  notificationsOn: boolean;
};

export type OnboardingStep = { id: keyof OnboardingFacts; label: string; hint: string; done: boolean };

export function onboardingSteps(f: OnboardingFacts): OnboardingStep[] {
  const steps: { id: keyof OnboardingFacts; label: string; hint: string }[] = [
    { id: "hasDisplayName", label: "Pick a display name", hint: "Settings → My Account" },
    { id: "hasAvatar", label: "Add a profile photo (or a V-Avatar)", hint: "Tap your avatar on your profile card" },
    { id: "friendCount", label: "Add your first friend", hint: "Friends → search by any username" },
    { id: "sentMessage", label: "Send your first message", hint: "Open a chat and say hi" },
    { id: "joinedSpace", label: "Join a space", hint: "Discover in the left rail" },
    { id: "postedStory", label: "Post a story", hint: "The + in the status tray or NexusGram" },
    { id: "playedGame", label: "Play a game", hint: "Games hub — 40+ games with leaderboards" },
    { id: "notificationsOn", label: "Turn on notifications", hint: "So replies find you" },
  ];
  return steps.map((s) => ({ ...s, done: s.id === "friendCount" ? f.friendCount > 0 : Boolean(f[s.id]) }));
}

export function onboardingProgress(steps: OnboardingStep[]): number {
  if (steps.length === 0) return 100;
  return Math.round((steps.filter((s) => s.done).length / steps.length) * 100);
}
