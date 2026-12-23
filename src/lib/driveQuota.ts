// Drive storage quotas (1.58.0) — pure planner for the storage system that
// already lives in the database (migration 20261129150323):
//   nexus_storage_policy.default_bytes      — the default quota for everyone
//   nexus_storage_limits                    — per-user overrides
//   storage_limit_info(user)                — custom → staff/premium/founder → default
//   vault_usage()                           — my used / limit / unlimited / source
//   admin_set_default_storage(bytes|null)   — rank ≥3 server-side
//   admin_set_user_storage(user, mode, …)   — rank ≥3 server-side
// The database trigger (vault_quota) enforces the limit when a file is
// registered; this planner lets the upload queues refuse early — counting
// bytes already queued — with a clear message instead of a failed upload at
// the end. RPC wrappers live in driveQuotaClient.ts.

/** vault_limit()/vault_usage() sentinel for "unlimited" (100 TiB) — mirrors VAULT_UNLIMITED_BYTES in protect.ts. */
export const UNLIMITED_SENTINEL = 109951162777600;

const fmt = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(n >= 10737418240 ? 0 : 1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** A quota limit as the client reasons about it: bytes, or null = unlimited. */
export type QuotaLimit = number | null;

/** Normalise vault_usage()'s sentinel-based limit into bytes | null. */
export function effectiveLimit(limit: number | null | undefined, unlimited?: boolean | null): QuotaLimit {
  if (unlimited) return null;
  if (limit == null) return null;
  if (limit >= UNLIMITED_SENTINEL * 0.5) return null;
  return limit;
}

export type QuotaMeter = {
  unlimited: boolean;
  used: number;
  limit: QuotaLimit;
  /** used + bytes already queued/uploading */
  projected: number;
  /** 0–1 for the meter bar (0 when unlimited) */
  ratio: number;
  /** "2.3 GB of 5 GB used" / "2.3 GB · Unlimited storage" */
  label: string;
};

export function quotaMeter(used: number, limit: QuotaLimit, pendingBytes = 0): QuotaMeter {
  if (limit == null) {
    return { unlimited: true, used, limit: null, projected: used + pendingBytes, ratio: 0, label: `${fmt(used)} · Unlimited storage` };
  }
  const projected = used + Math.max(0, pendingBytes);
  return {
    unlimited: false,
    used,
    limit,
    projected,
    ratio: Math.min(1, Math.max(0, projected / Math.max(1, limit))),
    label: `${fmt(used)} of ${fmt(limit)} used`,
  };
}

export type UploadVerdict = { name: string; size: number; ok: boolean; reason?: string };

/**
 * Decide, in order, which files of a batch fit under the quota — counting
 * the bytes already used, the bytes already pending in the queue, and the
 * files accepted earlier in this same batch. Blocked files get a plain
 * reason. Unlimited quotas accept everything.
 */
export function planUploads(used: number, limit: QuotaLimit, pendingBytes: number, files: { name: string; size: number }[]): UploadVerdict[] {
  if (limit == null) return files.map((f) => ({ name: f.name, size: f.size, ok: true }));
  let committed = used + Math.max(0, pendingBytes);
  return files.map((f) => {
    if (committed + f.size <= limit) {
      committed += f.size;
      return { name: f.name, size: f.size, ok: true };
    }
    return {
      name: f.name,
      size: f.size,
      ok: false,
      reason: `Not enough Drive storage — “${f.name}” is ${fmt(f.size)}, but only ${fmt(Math.max(0, limit - committed))} of your ${fmt(limit)} is free. Free some space or ask the founder for a bigger quota.`,
    };
  });
}

/** One-line summary for a toast when part of a batch was refused. */
export function blockedSummary(verdicts: UploadVerdict[]): string | null {
  const blocked = verdicts.filter((v) => !v.ok);
  if (!blocked.length) return null;
  const first = blocked[0]!;
  if (blocked.length === 1) return first.reason!;
  return `${blocked.length} files don't fit your Drive storage — the first is “${first.name}” (${fmt(first.size)}). Free some space or ask the founder for a bigger quota.`;
}
