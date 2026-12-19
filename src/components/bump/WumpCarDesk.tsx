"use client";

import { useEffect, useState } from "react";
import { Bluetooth, Car, Headphones, MapPin } from "lucide-react";
import { useTeslaVehicles } from "@/components/tesla/TeslaMapPins";
import { listItems, setAirpodsBattery, addItem, setItemPlace, type NexusItem } from "@/lib/nexusItems";
import { applePlaceUrl, fixAge } from "@/lib/locateDesk";
import { getWumpLocation } from "@/lib/location";
import { wumpMyTrail, type WumpTrailPoint } from "@/lib/wumpTogether";
import { knownBatteryPct } from "@/lib/wumpEdge";
import { CAR_MODE_EVENT, CAR_STORAGE_KEY } from "@/lib/carMode";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";

type Layout = "phone" | "carplay" | "auto";
type Bt = { id: string; name: string; live: boolean };

const BT_KEY = "wump.bluetooth.v1";

function loadBt(): Bt[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BT_KEY) || "[]") as Bt[];
    return Array.isArray(raw) ? raw.filter((d) => d && d.name) : [];
  } catch {
    return [];
  }
}

function pct(n: number | null | undefined) {
  const v = knownBatteryPct(n);
  return v == null ? "—" : `${v}%`;
}

function ago(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const min = Math.round(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Driving screen, linked cars, Bluetooth names, AirPods readings, and the recent trail. */
export default function WumpCarDesk({
  onClose,
  onShow,
}: {
  onClose: () => void;
  onShow?: (lat: number, lng: number) => void;
}) {
  const cars = useTeslaVehicles(true);
  const [layout, setLayout] = useState<Layout>("phone");
  const [bt, setBt] = useState<Bt[]>([]);
  const [buds, setBuds] = useState<NexusItem[]>([]);
  const [trail, setTrail] = useState<WumpTrailPoint[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [levels, setLevels] = useState({ l: "", r: "", c: "" });

  useEffect(() => {
    setBt(loadBt());
    void listItems()
      .then((rows) => setBuds(rows.filter((row) => row.kind === "airpods")))
      .catch(() => setNote("AirPods list isn’t available yet."));
    void wumpMyTrail(24).then((rows) => setTrail(rows.slice(-8).reverse()));
  }, []);

  function applyLayout(next: Layout) {
    setLayout(next);
    const on = next !== "phone";
    try {
      localStorage.setItem(CAR_STORAGE_KEY, on ? "on" : "off");
    } catch {
      /* private mode */
    }
    document.documentElement.classList.toggle("car-mode", on);
    if (on) document.documentElement.setAttribute("data-car", "1");
    else document.documentElement.removeAttribute("data-car");
    window.dispatchEvent(new Event(CAR_MODE_EVENT));
  }

  async function scanBluetooth() {
    const nav = navigator as Navigator & {
      bluetooth?: {
        getDevices?: () => Promise<{ id: string; name?: string }[]>;
        requestDevice?: (o: { acceptAllDevices: boolean }) => Promise<{ id: string; name?: string }>;
      };
    };
    if (!nav.bluetooth?.requestDevice) {
      setNote("This phone can’t list Bluetooth devices to Wump. iPhone doesn’t give apps that list. Add a name below if you want it on this screen.");
      return;
    }
    try {
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      const row = { id: device.id || device.name || "bt", name: device.name || "Bluetooth device", live: true };
      const next = [row, ...loadBt().filter((d) => d.id !== row.id)].slice(0, 8);
      localStorage.setItem(BT_KEY, JSON.stringify(next));
      setBt(next);
    } catch {
      setNote("Bluetooth picker was closed.");
    }
  }

  function saveName(name: string) {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    const next = [{ id: clean.toLowerCase(), name: clean, live: false }, ...loadBt().filter((d) => d.name !== clean)].slice(0, 8);
    localStorage.setItem(BT_KEY, JSON.stringify(next));
    setBt(next);
  }

  async function saveBuds(id: string) {
    const l = levels.l === "" ? null : Number(levels.l);
    const r = levels.r === "" ? null : Number(levels.r);
    const c = levels.c === "" ? null : Number(levels.c);
    await setAirpodsBattery(id, { l, r, c });
    const rows = await listItems();
    setBuds(rows.filter((row) => row.kind === "airpods"));
    toast("AirPods reading saved", "success");
  }

  const large = layout !== "phone";

  return (
    <div className={cn("wump-glass absolute inset-x-3 z-40 max-h-[78%] overflow-y-auto rounded-3xl p-4 text-white", large && "text-base")} style={{ bottom: "calc(var(--wump-dock, 0px) + 0.75rem)" }}>
      <div className="mb-2 flex items-center gap-2">
        <Car className="size-4 text-[#7af6ff]" />
        <div className="flex-1 font-black">Car & audio</div>
        <button type="button" className="text-xs font-bold text-white/60" onClick={onClose}>Close</button>
      </div>
      <p className="mb-3 text-[11px] leading-relaxed text-white/60">
        Driving layout for a phone mount or the Tesla browser. Wump does not appear on the car’s CarPlay or Android Auto screen — Apple and Google don’t allow that on this sideload build.
      </p>
      <div className="mb-3 flex gap-2">
        {(
          [
            ["phone", "Phone"],
            ["carplay", "CarPlay"],
            ["auto", "Android Auto"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" onClick={() => applyLayout(id)} className={cn("rounded-full px-3 py-1.5 text-[11px] font-bold", layout === id ? "bg-[#ff2bd6] text-white" : "bg-white/10 text-white/80")}>
            {label}
          </button>
        ))}
      </div>

      <section className="mb-3">
        <h3 className="mb-1 text-xs font-bold tracking-wide text-[#7af6ff]">Cars</h3>
        {cars.length === 0 ? <p className="text-[11px] text-white/55">No Tesla is linked. Connect one from the Tesla card when it has a location.</p> : (
          <ul className="space-y-1">
            {cars.map((car) => (
              <li key={car.id} className="rounded-xl bg-white/5 px-3 py-2 text-sm">
                <span className="font-bold">{car.name}</span>
                <span className="text-white/60"> · {knownBatteryPct(car.usableBattery ?? car.battery) != null ? `${knownBatteryPct(car.usableBattery ?? car.battery)}%` : "battery hidden"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-3">
        <h3 className="mb-1 flex items-center gap-1 text-xs font-bold tracking-wide text-[#7af6ff]"><Bluetooth className="size-3.5" /> Bluetooth</h3>
        <div className="flex gap-2">
          <button type="button" onClick={() => void scanBluetooth()} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold">Find a device</button>
          <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); saveName(String(data.get("name") || "")); e.currentTarget.reset(); }} className="flex min-w-0 flex-1 gap-1">
            <input name="name" placeholder="Save a name" className="min-w-0 flex-1 rounded-full bg-black/30 px-3 py-1.5 text-[11px] outline-none" />
            <button type="submit" className="rounded-full bg-white px-2 text-[11px] font-bold text-[#120818]">Save</button>
          </form>
        </div>
        <ul className="mt-2 space-y-1">
          {bt.map((d) => (
            <li key={d.id} className="text-[12px] text-white/80">{d.name}{d.live ? " · allowed in this browser" : " · saved name"}</li>
          ))}
        </ul>
      </section>

      <section className="mb-3">
        <h3 className="mb-1 flex items-center gap-1 text-xs font-bold tracking-wide text-[#7af6ff]"><Headphones className="size-3.5" /> AirPods</h3>
        <p className="mb-2 text-[11px] text-white/55">iPhone doesn’t give Wump a live AirPods percentage. This shows the last reading you saved.</p>
        {buds.length === 0 ? (
          <button type="button" className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold" onClick={() => void addItem({ name: "AirPods", kind: "airpods" }).then(() => listItems().then((rows) => setBuds(rows.filter((row) => row.kind === "airpods")))).catch((e: Error) => toast(e.message, "error"))}>Add AirPods</button>
        ) : buds.map((item) => (
          <div key={item.id} className="rounded-xl bg-white/5 p-3">
            <div className="font-bold">{item.name}</div>
            <div className="mt-1 text-sm">Left {pct(item.battery_l)} · Right {pct(item.battery_r)} · Case {pct(item.battery_c)}</div>
            <div className="text-[11px] text-white/50">{item.battery_at ? `Saved ${ago(item.battery_at)}` : "No reading yet"}{item.place ? ` · last place ${item.place}` : ""}{item.seen_at ? ` · ${fixAge(item.seen_at, Date.now())}` : ""}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                className="rounded-full bg-[#c084fc] px-2.5 py-1 text-[11px] font-bold text-[#1a1024]"
                onClick={() => {
                  void getWumpLocation()
                    .then((loc) => setItemPlace(item.id, { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, seenBy: "Wump" }))
                    .then(() => {
                      toast("AirPods stamped with this fix", "success");
                      return listItems().then((rows) => setBuds(rows.filter((row) => row.kind === "airpods")));
                    })
                    .catch(() => toast("Couldn't read this phone’s location", "error"));
                }}
              >
                Stamp here
              </button>
              {item.lat != null && item.lng != null && (
                <>
                  <button type="button" className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold" onClick={() => onShow?.(item.lat as number, item.lng as number)}>
                    Show
                  </button>
                  <a className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-[#7af6ff]" href={applePlaceUrl(item.lat, item.lng, item.name)} target="_blank" rel="noreferrer">
                    Maps
                  </a>
                </>
              )}
            </div>
            <form className="mt-2 flex gap-1" onSubmit={(e) => { e.preventDefault(); void saveBuds(item.id); }}>
              <input inputMode="numeric" placeholder="L" value={levels.l} onChange={(e) => setLevels({ ...levels, l: e.target.value })} className="w-12 rounded-lg bg-black/30 px-2 py-1 text-xs" />
              <input inputMode="numeric" placeholder="R" value={levels.r} onChange={(e) => setLevels({ ...levels, r: e.target.value })} className="w-12 rounded-lg bg-black/30 px-2 py-1 text-xs" />
              <input inputMode="numeric" placeholder="Case" value={levels.c} onChange={(e) => setLevels({ ...levels, c: e.target.value })} className="w-14 rounded-lg bg-black/30 px-2 py-1 text-xs" />
              <button type="submit" className="rounded-full bg-[#00e5ff] px-2 text-[11px] font-bold text-[#041018]">Save</button>
            </form>
          </div>
        ))}
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-1 text-xs font-bold tracking-wide text-[#7af6ff]"><MapPin className="size-3.5" /> Recent locations</h3>
        {trail.length === 0 ? <p className="text-[11px] text-white/55">No trail yet. Turn on Record my trail in Privacy, then walk while Live.</p> : (
          <ul className="space-y-1">
            {trail.map((point) => (
              <li key={point.recorded_at}>
                <button type="button" className="w-full rounded-xl bg-white/5 px-3 py-2 text-left text-[12px]" onClick={() => onShow?.(point.lat, point.lng)}>
                  <span className="font-semibold text-white">{point.lat.toFixed(4)}, {point.lng.toFixed(4)}</span>
                  <span className="text-white/55"> · {ago(point.recorded_at)}{point.activity ? ` · ${point.activity}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {note && <p className="mt-2 text-[11px] text-white/60">{note}</p>}
      </section>
    </div>
  );
}
