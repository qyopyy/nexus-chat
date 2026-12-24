/**
 * Sunrise / sunset for the Wump sun chip (v1.73.0).
 *
 * Pure solar math (the standard NOAA sunrise equation) computed on-device
 * from the user's own coordinates — no weather API, no key, no network.
 * Accurate to a few minutes, which is all a HUD chip needs. Polar day /
 * polar night are reported honestly instead of inventing times.
 */

export type SunTimes = {
  sunrise: Date | null;
  sunset: Date | null;
  /** "day" = the sun never sets on this date, "night" = it never rises. */
  polar: "day" | "night" | null;
};

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const norm360 = (d: number) => ((d % 360) + 360) % 360;
const norm24 = (d: number) => ((d % 24) + 24) % 24;

/** One side (rise or set) of the NOAA equation, in UTC hours. */
function sunEventUtcHours(lat: number, lng: number, dayOfYear: number, isRise: boolean): { hours: number } | { polar: "day" | "night" } {
  const lngHour = lng / 15;
  const t = dayOfYear + ((isRise ? 6 : 18) - lngHour) / 24;
  const meanAnomaly = 0.9856 * t - 3.289;
  let trueLong = meanAnomaly + 1.916 * Math.sin(rad(meanAnomaly)) + 0.02 * Math.sin(rad(2 * meanAnomaly)) + 282.634;
  trueLong = norm360(trueLong);
  let rightAsc = deg(Math.atan(0.91764 * Math.tan(rad(trueLong))));
  rightAsc = norm360(rightAsc);
  rightAsc += Math.floor(trueLong / 90) * 90 - Math.floor(rightAsc / 90) * 90;
  rightAsc /= 15;
  const sinDec = 0.39782 * Math.sin(rad(trueLong));
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(lat))) / (cosDec * Math.cos(rad(lat)));
  if (cosH > 1) return { polar: "night" };
  if (cosH < -1) return { polar: "day" };
  let hourAngle = isRise ? 360 - deg(Math.acos(cosH)) : deg(Math.acos(cosH));
  hourAngle /= 15;
  const localMeanTime = hourAngle + rightAsc - 0.06571 * t - 6.622;
  return { hours: norm24(localMeanTime - lngHour) };
}

function dayOfYear(d: Date): number {
  const start = Date.UTC(d.getFullYear(), 0, 0);
  const cur = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((cur - start) / 86_400_000);
}

function utcHoursToLocalDate(day: Date, utcHours: number): Date {
  const base = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  return new Date(base + utcHours * 3_600_000);
}

/** Sunrise and sunset for a place on a local date. Null times only in polar day/night. */
export function sunTimes(lat: number, lng: number, day = new Date()): SunTimes {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { sunrise: null, sunset: null, polar: null };
  }
  const n = dayOfYear(day);
  const rise = sunEventUtcHours(lat, lng, n, true);
  if ("polar" in rise) return { sunrise: null, sunset: null, polar: rise.polar };
  const set = sunEventUtcHours(lat, lng, n, false);
  if ("polar" in set) return { sunrise: null, sunset: null, polar: set.polar };
  return { sunrise: utcHoursToLocalDate(day, rise.hours), sunset: utcHoursToLocalDate(day, set.hours), polar: null };
}

const hhmm = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Short chip text: "☀ 07:28 · 🌙 15:55", or the polar truth. */
export function sunChipLabel(times: SunTimes): string {
  if (times.polar === "day") return "☀ Polar day";
  if (times.polar === "night") return "🌙 Polar night";
  if (!times.sunrise || !times.sunset) return "☀ —";
  return `☀ ${hhmm(times.sunrise)} · 🌙 ${hhmm(times.sunset)}`;
}

/** "Daylight until 20:44" / "Dark until 04:47" — the next event from now. */
export function sunNextLabel(times: SunTimes, now = new Date()): string | null {
  if (times.polar === "day") return "The sun stays up today";
  if (times.polar === "night") return "The sun stays down today";
  if (!times.sunrise || !times.sunset) return null;
  if (now < times.sunrise) return `Sunrise ${hhmm(times.sunrise)}`;
  if (now < times.sunset) return `Daylight until ${hhmm(times.sunset)}`;
  return `Sunrise ${hhmm(times.sunrise)} tomorrow`;
}
