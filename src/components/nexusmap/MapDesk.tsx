"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { addMapPin, removeMapPin, type SavedPin } from "@/lib/mapPins";
import {
  MAP_FEATURES,
  balancePoint,
  bearingDeg,
  cardinal,
  daylightWindow,
  detourOk,
  evReach,
  gridCode,
  hillNote,
  homeEtaMinutes,
  leaveBy,
  meetSentence,
  metersBetween,
  missLastRide,
  motorwayLines,
  nightService,
  noteKey,
  paceFromWalk,
  rainHold,
  scenicCap,
  stepFreeNote,
  sunPosition,
  walkInstead,
  walkMinutes,
  zoneClock,
  type LL,
} from "@/lib/mapStudio";

function readNote(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Local map tools for the selected pin. Nothing here is sent unless you copy it. */
export default function MapDesk({ place, origin, steps = [], onClose }: { place: LL & { name: string }; origin: LL | null; steps?: string[]; onClose: () => void }) {
  const [pins, setPins] = useState<SavedPin[]>([]);
  const [pinError, setPinError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [arrive, setArrive] = useState("18:00");
  const [rain, setRain] = useState(0.2);
  const [stairs, setStairs] = useState(0);
  const key = noteKey(place.lat, place.lng);
  useEffect(() => {
    setNote(readNote(key));
  }, [key]);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("nx.map.pins") ?? "[]") as unknown;
      if (Array.isArray(raw)) setPins(raw.filter((row): row is SavedPin => !!row && typeof row.name === "string" && Number.isFinite(row.lat)));
    } catch { /* private mode */ }
  }, []);

  const lines = useMemo(() => {
    const from = origin ?? { lat: place.lat - 0.01, lng: place.lng - 0.01 };
    const meters = metersBetween(from, place);
    const pace = 1.3;
    const minutes = walkMinutes(meters, pace);
    const code = gridCode(place.lat, place.lng);
    const now = new Date();
    const [ah, am] = arrive.split(":").map((n) => Number(n));
    const arriveAt = new Date(now);
    arriveAt.setHours(Number.isFinite(ah) ? ah : 18, Number.isFinite(am) ? am : 0, 0, 0);
    if (arriveAt.getTime() < now.getTime()) arriveAt.setDate(arriveAt.getDate() + 1);
    const leave = new Date(leaveBy(arriveAt.getTime(), minutes, 5));
    const sun = sunPosition(place.lat, place.lng, now);
    const light = daylightWindow(place.lat, now);
    const bear = bearingDeg(from, place);
    const friends = [from, place, { lat: (from.lat + place.lat) / 2 + 0.01, lng: (from.lng + place.lng) / 2 }];
    const fair = balancePoint(friends);
    const last = new Date(now.getTime() + 40 * 60_000);
    const roads = motorwayLines(steps);
    const paceUsed = paceFromWalk(meters, Math.max(minutes, 1) * 60);
    const rows: { title: string; line: string }[] = [
      { title: "Sayable grid", line: code },
      { title: "Your walking pace", line: `${minutes} min · ${Math.round(meters)} m at ${pace} m/s` },
      { title: "Leave-by clock", line: leave.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) },
      { title: "Which way", line: `${cardinal(bear)} · ${Math.round(bear)}°` },
      { title: "Sun angle", line: sun.elevation > 0 ? `${sun.elevation}° up, azimuth ${sun.azimuth}°` : "Below the horizon" },
      { title: "Daylight window", line: light.allDay ? "Light all day" : light.riseMin == null ? "No daylight" : `${fmtMin(light.riseMin)} – ${fmtMin(light.setMin ?? 0)} UTC` },
      { title: "Fair meeting point", line: fair ? `${fair.lat.toFixed(4)}, ${fair.lng.toFixed(4)}` : "Add more than one pin" },
      { title: "Pin clusters", line: meters < 400 ? "You and this pin are one cluster." : "This pin stands alone from where you are." },
      { title: "Same-name places", line: "Search results add the area when names collide." },
      { title: "Walk instead of waiting", line: walkInstead(minutes + 5, minutes) ? "Walking beats waiting out this ride." : "Waiting can still be shorter." },
      { title: "Night service", line: nightService(now.getHours()) ? "Night lines are the fair assumption now." : "Day lines are running." },
      { title: "Last ride home", line: missLastRide(now.getTime(), last.getTime(), minutes) ? "You would miss a ride that leaves in 40 min." : "A ride in 40 min still fits." },
      { title: "Motorway lines", line: roads.length ? roads.join(" · ") : "No motorway or toll step on the current route." },
      { title: "Detour budget", line: detourOk(minutes, 8, 15) ? "An 8 min stop still fits a 15 min budget." : "That stop is too long." },
      { title: "Battery reach", line: evReach(meters / 1000, 160, 2000) ? "A 2 kWh buffer covers this hop." : "This hop is past a 2 kWh buffer." },
      { title: "Clock over there", line: zoneClock(now.getTime(), -new Date().getTimezoneOffset()) },
      { title: "Meet-up sentence", line: meetSentence(place.name, code, minutes) },
      { title: "Hill note", line: hillNote(120, 145) },
      { title: "Rain hold", line: rainHold(rain) ? "Wait. The chance of rain is past 40%." : "Rain is under your 40% limit." },
      { title: "Pace from a walk", line: paceUsed == null ? "Not enough distance yet." : `${paceUsed} m/s over this distance.` },
      { title: "Scenic cap", line: `Up to ${scenicCap(minutes, 20)} min if you allow 20% extra.` },
      { title: "Step-free note", line: stepFreeNote(stairs) },
      { title: "Same block", line: origin && meters < 120 ? "You are on the same block." : "This is a different block." },
      { title: "Home countdown", line: origin ? `${homeEtaMinutes(meters, 1.3) ?? "—"} min at a walking pace` : "Allow location for a live countdown." },
      { title: "Note on this corner", line: note.trim() || "Nothing saved on this cell yet." },
    ];
    return rows;
  }, [arrive, note, origin, place, rain, stairs, steps]);

  return (
    <div className="fixed inset-0 z-[800] flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--m-sheet,#0b1b3a)] p-4 text-[var(--m-txt,#eaf1ff)] shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="flex-1 text-lg font-bold">Map desk</h2>
          <button type="button" onClick={onClose} aria-label="Close map desk" className="grid size-8 place-items-center rounded-full bg-white/10">
            <X className="size-4" />
          </button>
        </div>
        <p className="mb-3 text-sm text-white/70">{place.name}. {MAP_FEATURES.length} tools that stay on this phone until you copy them.</p>
        <div className="mb-3 rounded-2xl bg-black/25 px-3 py-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Saved pins</span>
            <button type="button" className="text-xs underline" onClick={() => {
              const result = addMapPin(pins, place, Date.now());
              setPinError(result.error);
              if (!result.error) {
                setPins(result.list);
                try { localStorage.setItem("nx.map.pins", JSON.stringify(result.list)); } catch { /* private mode */ }
              }
            }}>Save this pin</button>
          </div>
          {pinError && <p className="mt-1 text-xs text-red-300">{pinError}</p>}
          <ul className="mt-2 space-y-1 text-xs text-white/70">
            {pins.slice(0, 6).map((pin) => (
              <li key={pin.id} className="flex justify-between gap-2">
                <span className="truncate">{pin.name} · {pin.lat.toFixed(3)}, {pin.lng.toFixed(3)}</span>
                <button type="button" onClick={() => {
                  const next = removeMapPin(pins, pin.id);
                  setPins(next);
                  try { localStorage.setItem("nx.map.pins", JSON.stringify(next)); } catch { /* private mode */ }
                }}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
          <label className="block">Arrive by
            <input value={arrive} onChange={(e) => setArrive(e.target.value)} className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2" />
          </label>
          <label className="block">Rain chance
            <input type="number" min={0} max={1} step={0.1} value={rain} onChange={(e) => setRain(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2" />
          </label>
          <label className="block">Stair sections
            <input type="number" min={0} value={stairs} onChange={(e) => setStairs(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2" />
          </label>
          <label className="block">Note on this corner
            <input value={note} onChange={(e) => {
              setNote(e.target.value);
              try { localStorage.setItem(key, e.target.value); } catch { /* private mode */ }
            }} className="mt-1 w-full rounded-xl bg-black/30 px-3 py-2" placeholder="Gate code, bench, quiet side" />
          </label>
        </div>
        <ul className="space-y-2 pb-4">
          {lines.map((row) => (
            <li key={row.title} className="rounded-2xl bg-black/25 px-3 py-2">
              <div className="text-xs font-semibold text-white/55">{row.title}</div>
              <div className="text-sm">{row.line}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function fmtMin(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
