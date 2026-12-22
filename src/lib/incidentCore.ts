/**
 * Uptime incident banner (1.52.0) — pure model. Staff set a short
 * incident/status line in Admin Ops; it rides three site_settings columns
 * added by supabase/migrations/20261222235900_nightly23.sql. The Supabase
 * read/write lives in incident.ts; this file stays node-testable.
 */

export type IncidentTone = "info" | "warning" | "outage" | "resolved";

export type Incident = { text: string; tone: IncidentTone; until: number | null };

export const INCIDENT_TONES: { id: IncidentTone; label: string }[] = [
  { id: "info", label: "Info" },
  { id: "warning", label: "Warning" },
  { id: "outage", label: "Outage" },
  { id: "resolved", label: "Resolved" },
];

/** Pure visibility rule: text present and not past its expiry. */
export function incidentVisible(i: Incident | null, now: number): boolean {
  if (!i || !i.text.trim()) return false;
  if (i.until !== null && i.until <= now) return false;
  return true;
}

export function cleanIncident(text: string, tone: string, until: number | null): Incident {
  const tones: IncidentTone[] = ["info", "warning", "outage", "resolved"];
  return {
    text: text.trim().slice(0, 240),
    tone: tones.includes(tone as IncidentTone) ? (tone as IncidentTone) : "info",
    until: until !== null && Number.isFinite(until) ? until : null,
  };
}
