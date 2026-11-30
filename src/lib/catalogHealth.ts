/** Gaps in a Distro catalog the overview can point at. Drafts are allowed to lack a UPC. */

export type CatalogRow = {
  id: string;
  title: string;
  status: string;
  upc: string | null;
  artwork_path: string | null;
  updated_at: string;
};

export const STALE_DRAFT_MS = 14 * 24 * 60 * 60 * 1000;

export type CatalogHealth = {
  missingUpc: CatalogRow[];
  missingArt: CatalogRow[];
  staleDrafts: CatalogRow[];
};

export function catalogHealth(releases: CatalogRow[], now = Date.now()): CatalogHealth {
  const missingUpc = releases.filter((row) => row.status !== "draft" && !row.upc?.trim());
  const missingArt = releases.filter((row) => !row.artwork_path);
  const staleDrafts = releases.filter((row) => {
    if (row.status !== "draft") return false;
    const updated = Date.parse(row.updated_at);
    return Number.isFinite(updated) && now - updated > STALE_DRAFT_MS;
  });
  return { missingUpc, missingArt, staleDrafts };
}
