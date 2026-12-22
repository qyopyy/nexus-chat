/**
 * Incident banner data path (1.52.0) — reads/writes the site_settings
 * incident columns. Until the nightly23 migration is applied the reads
 * fail soft: no banner, no errors in anyone's face. Pure model in
 * incidentCore.ts.
 */
import { supabase, errorText } from "./supabase";
import { cleanIncident, type Incident } from "./incidentCore";

export { cleanIncident, incidentVisible, INCIDENT_TONES, type Incident, type IncidentTone } from "./incidentCore";

let cache: { at: number; value: Incident | null } | null = null;

export async function loadIncident(force = false): Promise<Incident | null> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.value;
  const { data, error } = await supabase
    .from("site_settings")
    .select("incident_text, incident_tone, incident_until")
    .eq("id", 1)
    .maybeSingle();
  let value: Incident | null = null;
  if (!error && data) {
    const row = data as { incident_text?: string | null; incident_tone?: string | null; incident_until?: string | null };
    if (row.incident_text) {
      value = cleanIncident(row.incident_text, row.incident_tone ?? "info", row.incident_until ? Date.parse(row.incident_until) : null);
    }
  }
  cache = { at: Date.now(), value };
  return value;
}

/** Staff write path (rank >= 3 enforced by the RPC). Pass empty text to clear. */
export async function setIncident(i: Incident): Promise<void> {
  const { error } = await supabase.rpc("admin_set_incident", {
    p_text: i.text || null,
    p_tone: i.tone,
    p_until: i.until ? new Date(i.until).toISOString() : null,
  });
  if (error) throw new Error(errorText(error));
  cache = null;
}
