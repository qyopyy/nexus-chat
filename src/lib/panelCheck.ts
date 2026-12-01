"use client";

import { supabase, errorText } from "./supabase";
import { matchPanelRelease, panelBotMessage, parsePanelCatalog, parseStoreLinks, type PanelStage } from "./panelRelease";

const PANEL = "https://panel.nexusproject.cc";

async function panelJson(path: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${PANEL}${path}`, { credentials: "include" });
  } catch {
    throw new Error("Nexus could not read panel.nexusproject.cc from this page. Sign in there in this browser, then check again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body && typeof body === "object" && "error" in body ? String((body as { error?: unknown }).error) : "";
    if (res.status === 401 || code === "unauthenticated") throw new Error("Sign in at panel.nexusproject.cc in this browser, then check again.");
    throw new Error("The panel did not return this release.");
  }
  return body;
}

export async function checkPanelRelease(release: { id: string; title: string; presave?: string | null }): Promise<{ stage: PanelStage; message: string; changed: boolean }> {
  const catalog = parsePanelCatalog(await panelJson("/api/pages/artist/releases.php"));
  const hit = matchPanelRelease(catalog, release.title);
  if (!hit) throw new Error(`No release named “${release.title}” is on the panel yet.`);
  let stores: { name: string; url: string }[] = [];
  if (hit.stage === "live" || hit.stage === "approved") {
    try {
      stores = parseStoreLinks(await panelJson(`/api/pages/artist/delivery-status.php?id=${encodeURIComponent(hit.id)}`));
    } catch {
      stores = [];
    }
  }
  const storeMap = Object.fromEntries(stores.map((store) => [store.name, store.url]));
  const { error } = await supabase.rpc("notify_panel_release", {
    p_release: release.id,
    p_stage: hit.stage,
    p_stores: storeMap,
    p_presave: release.presave ?? null,
  });
  const message = panelBotMessage({ title: release.title, stage: hit.stage, stores, presave: release.presave });
  if (error) {
    const text = errorText(error);
    if (!/notify_panel_release|schema cache|does not exist/i.test(text)) throw new Error(text);
  }
  return { stage: hit.stage, message, changed: !error };
}
