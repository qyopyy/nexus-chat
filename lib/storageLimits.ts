// Storage limits: size parsing and wording shared by the admin panel (pure, tested).

export const MB = 1024 ** 2;
export const GB = 1024 ** 3;
export const TB = 1024 ** 4;
export const MIN_LIMIT = MB;
export const MAX_LIMIT = 100 * TB;

/** "5", "5gb", "500 MB", "1.5 TB" → bytes. A bare number means GB. null if it isn't a size or is outside 1 MB – 100 TB. */
export function parseSize(input: string): number | null {
  const m = input.trim().toLowerCase().replace(/,/g, ".").match(/^(\d+(?:\.\d+)?)\s*(kb|mb|gb|tb|k|m|g|t)?b?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2]?.[0] ?? "g";
  const k = u === "k" ? 1024 : u === "m" ? MB : u === "t" ? TB : GB;
  const bytes = Math.round(n * k);
  return Number.isFinite(bytes) && bytes >= MIN_LIMIT && bytes <= MAX_LIMIT ? bytes : null;
}

export function sizeText(bytes: number | null | undefined): string {
  if (bytes == null) return "Unlimited";
  if (bytes >= TB) return `${+(bytes / TB).toFixed(2)} TB`;
  if (bytes >= GB) return `${+(bytes / GB).toFixed(2)} GB`;
  if (bytes >= MB) return `${Math.round(bytes / MB)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function sourceText(source: string): string {
  switch (source) {
    case "custom": return "Custom size";
    case "custom-unlimited": return "Unlimited (set by admin)";
    case "role": return "Unlimited (staff / VIP)";
    case "premium": return "Unlimited (Premium)";
    case "founder": return "Unlimited (Founder)";
    default: return "Default";
  }
}

/** 0–1 of the limit used; 0 when unlimited. */
export function usedRatio(used: number, limit: number | null): number {
  if (limit == null || limit <= 0) return 0;
  return Math.min(1, Math.max(0, used / limit));
}
