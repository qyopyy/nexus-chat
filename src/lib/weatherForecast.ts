/** Open-Meteo forecast fields the weather app actually shows. No invented readings. */

export type ForecastNow = { tempC: number; code: number; isDay: boolean; time: string };
export type ForecastHour = { time: string; tempC: number; code: number };
export type ForecastDay = { date: string; maxC: number; minC: number; code: number };
export type PlaceForecast = {
  name: string;
  country: string;
  lat: number;
  lng: number;
  now: ForecastNow;
  hours: ForecastHour[];
  days: ForecastDay[];
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parseForecast(raw: unknown, place: { name: string; country: string; lat: number; lng: number }): PlaceForecast | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as {
    current?: { temperature_2m?: unknown; weather_code?: unknown; is_day?: unknown; time?: unknown };
    hourly?: { time?: unknown[]; temperature_2m?: unknown[]; weather_code?: unknown[] };
    daily?: { time?: unknown[]; temperature_2m_max?: unknown[]; temperature_2m_min?: unknown[]; weather_code?: unknown[] };
  };
  const temp = num(body.current?.temperature_2m);
  if (temp == null) return null;
  const hours: ForecastHour[] = [];
  const times = body.hourly?.time ?? [];
  const temps = body.hourly?.temperature_2m ?? [];
  const codes = body.hourly?.weather_code ?? [];
  for (let i = 0; i < times.length && hours.length < 24; i++) {
    const hourTemp = num(temps[i]);
    if (typeof times[i] !== "string" || hourTemp == null) continue;
    hours.push({ time: times[i] as string, tempC: Math.round(hourTemp), code: num(codes[i]) ?? 0 });
  }
  const days: ForecastDay[] = [];
  const dates = body.daily?.time ?? [];
  const maxes = body.daily?.temperature_2m_max ?? [];
  const mins = body.daily?.temperature_2m_min ?? [];
  const dayCodes = body.daily?.weather_code ?? [];
  for (let i = 0; i < dates.length && days.length < 7; i++) {
    const maxC = num(maxes[i]);
    const minC = num(mins[i]);
    if (typeof dates[i] !== "string" || maxC == null || minC == null) continue;
    days.push({ date: dates[i] as string, maxC: Math.round(maxC), minC: Math.round(minC), code: num(dayCodes[i]) ?? 0 });
  }
  return {
    ...place,
    now: { tempC: Math.round(temp * 10) / 10, code: num(body.current?.weather_code) ?? 0, isDay: body.current?.is_day !== 0, time: typeof body.current?.time === "string" ? body.current.time : "" },
    hours,
    days,
  };
}

/** A shared forecast is just the place. The page loads a fresh reading from that point. */
export function weatherSharePath(place: { name: string; country: string; lat: number; lng: number }): string {
  const params = new URLSearchParams();
  params.set("lat", place.lat.toFixed(4));
  params.set("lng", place.lng.toFixed(4));
  params.set("name", place.name.slice(0, 80));
  if (place.country) params.set("country", place.country.slice(0, 80));
  return `/weather?${params.toString()}`;
}

export function weatherPlaceFromSearch(search: string): { name: string; country: string; lat: number; lng: number } | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const name = (params.get("name") || "Shared place").trim().slice(0, 80) || "Shared place";
  const country = (params.get("country") || "").trim().slice(0, 80);
  return { name, country, lat, lng };
}
