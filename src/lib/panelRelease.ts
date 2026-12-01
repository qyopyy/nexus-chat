/** Panel statuses from panel.nexusproject.cc, turned into the four updates Nexus Bot sends. */

export type PanelStage = "pending" | "qc" | "approved" | "live";

export function mapPanelStatus(raw: string): PanelStage | null {
  const status = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (status === "pending") return "pending";
  if (status === "pending_review" || status === "qc" || status === "qc_review" || status === "in_qc" || status === "quality_control") return "qc";
  if (status === "approved" || status === "delivered" || status === "sent_for_delivery" || status === "processing") return "approved";
  if (status === "live") return "live";
  return null;
}

export function panelBotMessage(input: { title: string; stage: PanelStage; stores?: { name: string; url: string }[]; presave?: string | null }): string {
  const title = input.title.trim() || "Your release";
  const line = {
    pending: `⏳ ${title} is pending at the panel.`,
    qc: `🔎 ${title} moved from pending to QC review.`,
    approved: `✅ ${title} was approved. It is on the way to stores.`,
    live: `🎉 ${title} is live.`,
  }[input.stage];
  const stores = (input.stores ?? []).filter((store) => store.name.trim() && /^https:\/\//i.test(store.url)).map((store) => `${store.name.trim()}: ${store.url.trim()}`);
  const extra = [...stores];
  if (input.presave && /^https:\/\//i.test(input.presave)) extra.push(`Pre-save: ${input.presave}`);
  return extra.length ? `${line}\n${extra.join("\n")}` : line;
}

export type PanelReleaseRow = { id: string; title: string; stage: PanelStage };

export function parsePanelCatalog(raw: unknown): PanelReleaseRow[] {
  const body = raw as { data?: { releases?: unknown }; releases?: unknown };
  const releases = Array.isArray(body?.data?.releases) ? body.data.releases : Array.isArray(body?.releases) ? body.releases : [];
  const out: PanelReleaseRow[] = [];
  for (const row of releases) {
    if (!row || typeof row !== "object") continue;
    const item = row as { id?: unknown; title?: unknown; grid_status?: unknown; table_status?: unknown; status?: unknown };
    const stage = mapPanelStatus(String(item.grid_status || item.table_status || item.status || ""));
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!stage || !title) continue;
    out.push({ id: String(item.id ?? title), title, stage });
  }
  return out;
}

export function parseStoreLinks(raw: unknown): { name: string; url: string }[] {
  const body = raw as { data?: { records?: unknown }; records?: unknown };
  const records = Array.isArray(body?.data?.records) ? body.data.records : Array.isArray(body?.records) ? body.records : [];
  const out: { name: string; url: string }[] = [];
  for (const row of records) {
    if (!row || typeof row !== "object") continue;
    const item = row as { name?: unknown; live_url?: unknown; status?: unknown };
    const url = typeof item.live_url === "string" ? item.live_url.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (item.status === "live" && name && /^https:\/\//i.test(url)) out.push({ name, url });
  }
  return out;
}

export function matchPanelRelease(rows: PanelReleaseRow[], title: string): PanelReleaseRow | null {
  const wanted = title.trim().toLowerCase();
  if (!wanted) return null;
  return rows.find((row) => row.title.trim().toLowerCase() === wanted) ?? null;
}
