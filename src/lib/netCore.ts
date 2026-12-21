/**
 * Networking core (1.31.0) — pure logic shared by the connection
 * status center, the offline outbox, smart retry and diagnostics.
 * No browser globals in here so everything is unit-tested.
 */

// ── backoff ─────────────────────────────────────────────────────────

export type BackoffOpts = { baseMs?: number; capMs?: number; jitter?: number };

/**
 * Exponential backoff with optional jitter. `rand` is injectable so
 * tests are deterministic. Attempt 0 is the first retry wait.
 */
export function backoffMs(attempt: number, opts: BackoffOpts = {}, rand: () => number = Math.random): number {
  const base = Math.max(50, opts.baseMs ?? 800);
  const cap = Math.max(base, opts.capMs ?? 30_000);
  const raw = Math.min(cap, base * 2 ** Math.min(Math.max(0, attempt), 10));
  const jitter = Math.min(0.5, Math.max(0, opts.jitter ?? 0.25));
  if (jitter === 0) return Math.round(raw);
  const spread = raw * jitter;
  return Math.round(raw - spread / 2 + rand() * spread);
}

/** Should a failed request be retried, or is it a permanent refusal? */
export function isRetryableError(err: unknown): boolean {
  if (err === null || err === undefined) return true; // unknown → one more try is fair
  const e = err as { status?: number; code?: string; message?: string; name?: string };
  const status = typeof e.status === "number" ? e.status : undefined;
  if (status !== undefined) {
    if (status === 408 || status === 429) return true;
    if (status >= 500) return true;
    if (status >= 400) return false; // other 4xx are the server saying no
  }
  const msg = `${e.name ?? ""} ${e.message ?? ""} ${e.code ?? ""}`.toLowerCase();
  if (/abort|timeout|timed out|network|fetch|econn|socket|offline|connection|dns|net::/.test(msg)) return true;
  if (/permission|denied|unauthor|forbidden|invalid|violates|check constraint|duplicate|not found|payload too large/.test(msg)) return false;
  return false;
}

/** Run `fn`, retrying retryable failures with backoff. */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: BackoffOpts & { retries?: number; sleep?: (ms: number) => Promise<void>; rand?: () => number } = {},
): Promise<T> {
  const retries = Math.max(0, opts.retries ?? 3);
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt >= retries || !isRetryableError(err)) throw err;
      await sleep(backoffMs(attempt, opts, opts.rand));
    }
  }
  throw lastErr;
}

// ── offline outbox ──────────────────────────────────────────────────

export type OutboxEntry = {
  /** id of the optimistic bubble in the chat store (temp-…) */
  id: string;
  convId: string;
  content: string;
  replyToId: string | null;
  effect: string | null;
  mode: "hidden" | "spoiler" | null;
  queuedAt: number;
  attempts: number;
  /** epoch ms before which the next flush should skip this entry */
  nextTryAt: number;
  failed: boolean;
};

export const MAX_OUTBOX_ATTEMPTS = 5;
export const MAX_OUTBOX_ENTRIES = 50;

export function makeOutboxEntry(p: {
  id: string;
  convId: string;
  content: string;
  replyToId?: string | null;
  effect?: string | null;
  mode?: "hidden" | "spoiler" | null;
  now?: number;
}): OutboxEntry {
  return {
    id: p.id,
    convId: p.convId,
    content: p.content,
    replyToId: p.replyToId ?? null,
    effect: p.effect ?? null,
    mode: p.mode ?? null,
    queuedAt: p.now ?? Date.now(),
    attempts: 0,
    nextTryAt: 0,
    failed: false,
  };
}

/** Add an entry (replacing any with the same id), capped, oldest first. */
export function enqueueEntry(list: OutboxEntry[], entry: OutboxEntry): OutboxEntry[] {
  const next = [...list.filter((e) => e.id !== entry.id), entry].sort((a, b) => a.queuedAt - b.queuedAt);
  return next.slice(-MAX_OUTBOX_ENTRIES);
}

export function removeEntry(list: OutboxEntry[], id: string): OutboxEntry[] {
  return list.filter((e) => e.id !== id);
}

/** Entries a flush should try now (not failed, backoff elapsed). */
export function dueEntries(list: OutboxEntry[], now = Date.now()): OutboxEntry[] {
  return list.filter((e) => !e.failed && e.nextTryAt <= now);
}

/**
 * Record a failed send attempt: bumps the counter, schedules the next
 * try with backoff, and marks the entry failed once attempts run out.
 */
export function markAttempt(entry: OutboxEntry, now = Date.now(), rand: () => number = Math.random): OutboxEntry {
  const attempts = entry.attempts + 1;
  const failed = attempts >= MAX_OUTBOX_ATTEMPTS;
  return {
    ...entry,
    attempts,
    failed,
    nextTryAt: failed ? Number.POSITIVE_INFINITY : now + backoffMs(attempts - 1, { baseMs: 2000, capMs: 60_000 }, rand),
  };
}

/** Manual retry: clear the failed flag and make the entry due now. */
export function reviveEntry(entry: OutboxEntry): OutboxEntry {
  return { ...entry, attempts: 0, failed: false, nextTryAt: 0 };
}

function cleanEntry(raw: unknown): OutboxEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<OutboxEntry>;
  if (typeof r.id !== "string" || typeof r.convId !== "string" || typeof r.content !== "string") return null;
  if (!r.content.trim()) return null;
  return {
    id: r.id,
    convId: r.convId,
    content: r.content.slice(0, 20_000),
    replyToId: typeof r.replyToId === "string" ? r.replyToId : null,
    effect: typeof r.effect === "string" ? r.effect : null,
    mode: r.mode === "hidden" || r.mode === "spoiler" ? r.mode : null,
    queuedAt: Number.isFinite(r.queuedAt) ? Number(r.queuedAt) : Date.now(),
    attempts: Math.max(0, Math.floor(Number(r.attempts) || 0)),
    nextTryAt: Number.isFinite(r.nextTryAt) ? Number(r.nextTryAt) : 0,
    failed: r.failed === true,
  };
}

/** Parse a persisted outbox; anything malformed is dropped, never throws. */
export function parseOutbox(raw: string | null | undefined): OutboxEntry[] {
  if (!raw) return [];
  try {
    const j = JSON.parse(raw) as unknown;
    if (!Array.isArray(j)) return [];
    const out: OutboxEntry[] = [];
    for (const item of j) {
      const e = cleanEntry(item);
      if (e) out.push(e);
    }
    return out.sort((a, b) => a.queuedAt - b.queuedAt).slice(-MAX_OUTBOX_ENTRIES);
  } catch {
    return [];
  }
}

// ── connection snapshot ─────────────────────────────────────────────

export type ConnectionSnapshot = {
  online: boolean;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
  /** last measured /api/health round trip, null when unmeasured or failed */
  pingMs: number | null;
};

export type ConnectionQuality = "offline" | "slow" | "ok" | "great" | "unknown";

export function connectionQuality(s: ConnectionSnapshot): ConnectionQuality {
  if (!s.online) return "offline";
  const t = (s.effectiveType ?? "").toLowerCase();
  if (t === "slow-2g" || t === "2g") return "slow";
  if (t === "3g") return "ok";
  if (s.pingMs !== null && s.pingMs > 1500) return "slow";
  if (t === "4g" || t === "5g") return s.pingMs !== null && s.pingMs > 600 ? "ok" : "great";
  if (s.pingMs !== null) return s.pingMs <= 300 ? "great" : s.pingMs <= 800 ? "ok" : "slow";
  return "unknown";
}

export function qualityLabel(q: ConnectionQuality): string {
  switch (q) {
    case "offline":
      return "Offline";
    case "slow":
      return "Slow connection";
    case "ok":
      return "Connected";
    case "great":
      return "Connected · fast";
    default:
      return "Connected";
  }
}

// ── network-aware media policy ──────────────────────────────────────

export type MediaPolicy = {
  /** max image width to request/render at */
  imageWidth: number;
  /** let videos/GIF backgrounds autoplay */
  autoplayVideo: boolean;
  /** prefetch hubs / heavy surfaces ahead of time */
  prefetch: boolean;
};

/**
 * One policy for media surfaces: Data Saver is the strongest signal,
 * then the live connection type. Extends the dataSaver caps with
 * connection awareness (3g also trims, 2g is saver-like).
 */
export function mediaPolicy(p: { saver: boolean; effectiveType?: string | null; online: boolean }): MediaPolicy {
  if (!p.online) return { imageWidth: 320, autoplayVideo: false, prefetch: false };
  const t = (p.effectiveType ?? "").toLowerCase();
  if (p.saver || t === "slow-2g" || t === "2g") return { imageWidth: 480, autoplayVideo: false, prefetch: false };
  if (t === "3g") return { imageWidth: 800, autoplayVideo: false, prefetch: false };
  return { imageWidth: 1600, autoplayVideo: true, prefetch: true };
}

// ── diagnostics ─────────────────────────────────────────────────────

export type DiagEntry = { at: number; kind: string; message: string };

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const BEARER_RE = /bearer\s+[a-z0-9._~+/=-]+/gi;
const KEYVAL_RE = /\b(api[_-]?key|apikey|token|secret|password|passwd|auth|session|cookie)\b\s*[:=]\s*[^\s,;]+/gi;
const LONG_SECRET_RE = /\b[a-f0-9]{32,}\b|\b[a-zA-Z0-9_-]{40,}\b/g;
const URL_QUERY_RE = /(https?:\/\/[^\s?]+)\?[^\s]+/g;

/**
 * Strip anything that looks like a credential or personal identifier
 * from free text before it goes into a diagnostics export. Message
 * contents are never passed here — callers pass error/status text.
 */
export function sanitizeDiagText(text: string, maxLen = 300): string {
  const clean = String(text ?? "")
    .replace(URL_QUERY_RE, "$1?…")
    .replace(EMAIL_RE, "[email]")
    .replace(BEARER_RE, "Bearer [redacted]")
    .replace(KEYVAL_RE, "$1=[redacted]")
    .replace(LONG_SECRET_RE, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

export type DiagnosticsInput = {
  appVersion: string;
  build: string | null;
  userAgent: string;
  platform: string;
  language: string;
  connection: ConnectionSnapshot;
  quality: ConnectionQuality;
  linkState: string;
  realtimeState: string;
  outboxCount: number;
  usageToday: string;
  usageTotal: string;
  dataSaver: boolean;
  recentErrors: DiagEntry[];
  now?: Date;
};

/** Copy-ready support report. No secrets, no message contents, no PII. */
export function buildDiagnosticsReport(d: DiagnosticsInput): string {
  const c = d.connection;
  const lines = [
    "Nexus diagnostics",
    `Generated: ${(d.now ?? new Date()).toISOString()}`,
    `App: Nexus ${d.appVersion}${d.build ? ` (build ${d.build.slice(0, 12)})` : ""}`,
    `Platform: ${sanitizeDiagText(d.platform, 80)}`,
    `Browser: ${sanitizeDiagText(d.userAgent, 160)}`,
    `Language: ${d.language}`,
    "",
    "Connection",
    `- Status: ${c.online ? "online" : "offline"} · ${qualityLabel(d.quality)}`,
    `- Link: ${d.linkState} · Realtime: ${d.realtimeState}`,
    `- Type: ${c.effectiveType ?? "unknown"} · Downlink: ${c.downlinkMbps !== null ? `${c.downlinkMbps} Mbps` : "unknown"} · RTT: ${c.rttMs !== null ? `${c.rttMs} ms` : "unknown"}`,
    `- Nexus ping: ${c.pingMs !== null ? `${c.pingMs} ms` : "unreachable / not measured"}`,
    `- Save-Data: ${c.saveData ? "on" : "off"} · Data Saver: ${d.dataSaver ? "on" : "off"}`,
    `- Queued messages waiting: ${d.outboxCount}`,
    `- Data used (this device, estimate): today ${d.usageToday} · total ${d.usageTotal}`,
  ];
  if (d.recentErrors.length) {
    lines.push("", "Recent errors (this device only)");
    for (const e of d.recentErrors.slice(-15)) {
      lines.push(`- ${new Date(e.at).toISOString()} [${sanitizeDiagText(e.kind, 40)}] ${sanitizeDiagText(e.message)}`);
    }
  }
  return lines.join("\n");
}
