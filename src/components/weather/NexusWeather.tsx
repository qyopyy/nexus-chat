"use client";

import { useState } from "react";
import { tempText, weatherText } from "@/lib/deviceBar";
import type { PlaceForecast } from "@/lib/weatherForecast";

export default function NexusWeather({ onBack }: { onBack?: () => void }) {
  const [q, setQ] = useState("");
  const [unitF, setUnitF] = useState(false);
  const [place, setPlace] = useState<PlaceForecast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(params: URLSearchParams) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/weather/forecast?${params.toString()}`);
      const body = (await res.json()) as PlaceForecast & { error?: string };
      if (!res.ok) throw new Error(body.error || "Weather is unavailable");
      setPlace(body);
    } catch (err) {
      setPlace(null);
      setError(err instanceof Error ? err.message : "Weather is unavailable");
    } finally {
      setBusy(false);
    }
  }

  const here = () => {
    if (!navigator.geolocation) {
      setError("This device cannot share its location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => void load(new URLSearchParams({ lat: String(pos.coords.latitude), lng: String(pos.coords.longitude) })),
      () => setError("Location permission is needed to use this device."),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const now = place ? weatherText(place.now.code, place.now.isDay) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#07111f] text-white">
      <header className="flex shrink-0 items-center gap-2 px-4 pt-safe-3 pb-3">
        {onBack && <button type="button" onClick={onBack} className="text-sm text-white/70">Back</button>}
        <div className="min-w-0">
          <h1 className="truncate text-xl font-black">Nexus Weather</h1>
          <p className="text-xs text-white/50">Live readings from Open-Meteo. Nothing is guessed.</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-8">
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void load(new URLSearchParams({ q })); }}>
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="City" className="min-w-0 flex-1 rounded-2xl bg-white/10 px-4 py-3 text-sm outline-none" />
          <button type="submit" disabled={busy} className="rounded-full bg-sky-400 px-4 py-3 text-sm font-bold text-black disabled:opacity-50">Search</button>
          <button type="button" onClick={here} className="rounded-full bg-white/10 px-4 py-3 text-sm font-semibold">Here</button>
          <button type="button" aria-pressed={unitF} onClick={() => setUnitF((value) => !value)} className="rounded-full bg-white/10 px-4 py-3 text-sm font-semibold">{unitF ? "°F" : "°C"}</button>
        </form>
        {error && <p className="rounded-2xl bg-red-500/15 px-4 py-3 text-sm text-red-100">{error}</p>}
        {place && now && (
          <>
            <section className="rounded-3xl bg-gradient-to-br from-sky-500/30 to-indigo-900/40 p-5">
              <p className="text-sm text-white/70">{place.name}{place.country ? `, ${place.country}` : ""}</p>
              <p className="mt-2 text-5xl font-black tracking-tight">{now.icon} {tempText(place.now.tempC, unitF)}</p>
              <p className="mt-1 text-lg">{now.text}</p>
            </section>
            <section>
              <h2 className="mb-2 text-sm font-bold tracking-wide text-white/50 uppercase">Next hours</h2>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {place.hours.slice(0, 12).map((hour) => (
                  <div key={hour.time} className="w-16 shrink-0 rounded-2xl bg-white/10 px-2 py-3 text-center">
                    <p className="text-[11px] text-white/60">{hour.time.slice(11, 16)}</p>
                    <p className="text-lg">{weatherText(hour.code, place.now.isDay).icon}</p>
                    <p className="text-sm font-bold">{tempText(hour.tempC, unitF)}</p>
                  </div>
                ))}
              </div>
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-bold tracking-wide text-white/50 uppercase">Seven days</h2>
              {place.days.map((day) => (
                <div key={day.date} className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2">
                  <span className="w-24 text-sm">{day.date.slice(5)}</span>
                  <span className="text-lg">{weatherText(day.code).icon}</span>
                  <span className="ml-auto text-sm tabular-nums">{tempText(day.minC, unitF)} – {tempText(day.maxC, unitF)}</span>
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
