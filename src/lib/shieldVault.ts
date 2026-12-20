/** Shield vault objects stay under the live Storage cap. Larger originals are stored as parts plus a manifest. */

/** Stay under the Free-plan 50 MiB global object cap, with room for TUS framing. */
export const SHIELD_OBJECT_MAX = 48 * 1024 * 1024;

export type VaultPlan = {
  filePath: string;
  manifest: boolean;
  parts: { path: string; start: number; end: number }[];
};

export type VaultManifest = {
  v: 1;
  bytes: number;
  mime: string;
  parts: string[];
};

export function isVaultManifestPath(path: string | null | undefined): boolean {
  return !!path && path.endsWith(".parts.json");
}

export function planVaultUpload(basePath: string, size: number, max = SHIELD_OBJECT_MAX): VaultPlan {
  if (!Number.isFinite(size) || size < 0) throw new Error("That file has no readable size.");
  if (size <= max) return { filePath: basePath, manifest: false, parts: [{ path: basePath, start: 0, end: size }] };
  const parts: VaultPlan["parts"] = [];
  for (let start = 0, i = 0; start < size; start += max, i++) {
    parts.push({ path: `${basePath}.part${String(i).padStart(3, "0")}`, start, end: Math.min(size, start + max) });
  }
  return { filePath: `${basePath}.parts.json`, manifest: true, parts };
}

export function vaultManifest(bytes: number, mime: string, parts: string[]): VaultManifest {
  return { v: 1, bytes, mime: mime || "application/octet-stream", parts };
}

export function parseVaultManifest(raw: unknown): VaultManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Partial<VaultManifest>;
  if (m.v !== 1 || !Array.isArray(m.parts) || !m.parts.length) return null;
  if (!m.parts.every((p) => typeof p === "string" && p.length > 0 && p.length <= 500)) return null;
  return { v: 1, bytes: Number(m.bytes) || 0, mime: typeof m.mime === "string" ? m.mime : "application/octet-stream", parts: m.parts };
}

export function vaultObjectPaths(filePath: string, manifest?: VaultManifest | null): string[] {
  if (!isVaultManifestPath(filePath)) return [filePath];
  return [...(manifest?.parts ?? []), filePath];
}
