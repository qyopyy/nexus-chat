/**
 * Small pure helpers for the Wump ×30 round (v1.73.0): map scale bar,
 * guidance arrows, the check-in calendar model and compass calibration.
 * Everything here is deterministic and unit-tested; components stay thin.
 */

/* ---------------- scale bar ---------------- */

const SCALE_STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

/**
 * Pick the widest "nice" distance that fits `maxPx` at the given
 * meters-per-pixel. Returns null when the scale is off the chart.
 */
export function scaleBar(metersPerPixel: number, maxPx = 84): { meters: number; px: number; label: string } | null {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return null;
  let best: number | null = null;
  for (const m of SCALE_STEPS) {
    if (m / metersPerPixel <= maxPx) best = m;
  }
  if (best == null) return null;
  return {
    meters: best,
    px: Math.max(14, Math.round(best / metersPerPixel)),
    label: best >= 1000 ? `${best / 1000} km` : `${best} m`,
  };
}

/** Meters per pixel at a map center, measured through the map's own projection. */
export function metersPerPixel(
  project: (c: [number, number]) => { x: number; y: number },
  center: { lat: number; lng: number },
): number | null {
  try {
    const a = project([center.lat, center.lng]);
    const b = project([center.lat, center.lng + 0.01]);
    const px = Math.abs(b.x - a.x);
    if (!Number.isFinite(px) || px < 0.5) return null;
    const meters = 0.01 * 111_320 * Math.cos((center.lat * Math.PI) / 180);
    return meters / px;
  } catch {
    return null;
  }
}

/* ---------------- guidance arrow ---------------- */

/** Turn arrow for a route step, read from the step's own wording. */
export function stepArrow(text: string): { glyph: string; label: string } {
  const t = ` ${text.toLowerCase()} `;
  if (/u-turn|uturn|make a u/.test(t)) return { glyph: "↩", label: "U-turn" };
  if (/roundabout|rotary/.test(t)) return { glyph: "🔄", label: "Roundabout" };
  if (/arriv|destination|you have reached/.test(t)) return { glyph: "🏁", label: "Arrive" };
  if (/sharp left/.test(t)) return { glyph: "↙", label: "Sharp left" };
  if (/sharp right/.test(t)) return { glyph: "↘", label: "Sharp right" };
  if (/slight left|bear left|keep left/.test(t)) return { glyph: "↖", label: "Bear left" };
  if (/slight right|bear right|keep right/.test(t)) return { glyph: "↗", label: "Bear right" };
  if (/ left/.test(t)) return { glyph: "⬅", label: "Turn left" };
  if (/ right/.test(t)) return { glyph: "➡", label: "Turn right" };
  if (/merge/.test(t)) return { glyph: "⤴", label: "Merge" };
  if (/fork/.test(t)) return { glyph: "⑂", label: "Fork" };
  if (/ramp/.test(t)) return { glyph: "↗", label: "Ramp" };
  return { glyph: "⬆", label: "Straight on" };
}

/* ---------------- check-in calendar ---------------- */

export type CalendarCell = { iso: string | null; day: number | null; marked: boolean; today: boolean };

const isoOf = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * A Monday-first month grid. `marked` holds ISO dates (yyyy-mm-dd) with at
 * least one check-in. Leading/trailing cells are nulls so weeks stay 7 wide.
 */
export function monthGrid(year: number, month: number, marked: ReadonlySet<string>, todayIso: string): CalendarCell[][] {
  const first = new Date(year, month, 1);
  const leadBlanks = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadBlanks; i++) cells.push({ iso: null, day: null, marked: false, today: false });
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = isoOf(year, month, d);
    cells.push({ iso, day: d, marked: marked.has(iso), today: iso === todayIso });
  }
  while (cells.length % 7 !== 0) cells.push({ iso: null, day: null, marked: false, today: false });
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Set of yyyy-mm-dd days from a list of ISO timestamps. */
export function markedDays(timestamps: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const t of timestamps) {
    if (typeof t === "string" && t.length >= 10) out.add(t.slice(0, 10));
  }
  return out;
}

/* ---------------- compass calibration ---------------- */

export const normalizeDeg = (d: number): number => ((d % 360) + 360) % 360;

/** Offset to store so the dial reads north while the device reports `heading`. */
export const calibrationOffset = (heading: number): number => normalizeDeg(-heading);

/** Apply a stored calibration offset to a raw heading. */
export const calibratedHeading = (heading: number, offset: number): number => normalizeDeg(heading + offset);
