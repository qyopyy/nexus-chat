/** Shift notes (1.42.0) — Admin Ops. Timestamped handover notes kept on the
 *  staff member's device and folded into the shift-brief copy, so context
 *  survives a shift change even before it reaches the audit log. */

export type ShiftNote = { id: string; at: number; author: string; text: string };

export const MAX_SHIFT_NOTES = 50;

export function parseShiftNotes(raw: string | null): ShiftNote[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as ShiftNote[];
    if (!Array.isArray(v)) return [];
    return v
      .filter((n) => n && typeof n.text === "string" && n.text.trim() && Number.isFinite(n.at))
      .map((n) => ({ id: String(n.id ?? n.at), at: n.at, author: String(n.author ?? "staff"), text: n.text.trim().slice(0, 500) }))
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_SHIFT_NOTES);
  } catch {
    return [];
  }
}

export function addShiftNote(notes: ShiftNote[], note: ShiftNote): ShiftNote[] {
  return [note, ...notes].slice(0, MAX_SHIFT_NOTES);
}

/** Notes from the last `hours`, oldest first, ready to paste into a handover. */
export function shiftNotesDigest(notes: ShiftNote[], now: number, hours = 24): string {
  const since = now - hours * 3600000;
  const recent = notes.filter((n) => n.at >= since).sort((a, b) => a.at - b.at);
  if (!recent.length) return "";
  const lines = recent.map((n) => {
    const d = new Date(n.at);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `• ${hh}:${mm} ${n.author}: ${n.text}`;
  });
  return `Shift notes (last ${hours}h):\n${lines.join("\n")}`;
}
