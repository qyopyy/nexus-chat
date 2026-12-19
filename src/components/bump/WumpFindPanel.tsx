"use client";

import { useEffect, useState } from "react";
import { Headphones, MapPin, Radio, Smartphone } from "lucide-react";
import { myDevices, locatorOptIn, refreshLocationNow, setDeviceFlags, setLocatorOptIn } from "@/lib/locator";
import { addItem, listItems, markItemHere, needsSetup, setItemPlace, type NexusItem } from "@/lib/nexusItems";
import { sendCommand } from "@/lib/phoneLink";
import { applePlaceUrl, fixAge, isBudKind } from "@/lib/locateDesk";
import { thisDeviceId, platformLabel, type Handset } from "@/lib/handset";
import { getWumpLocation } from "@/lib/location";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";

export default function WumpFindPanel({
  here,
  onClose,
  onShow,
}: {
  here: { lat: number; lng: number; accuracy?: number | null } | null;
  onClose: () => void;
  onShow?: (lat: number, lng: number) => void;
}) {
  const [devices, setDevices] = useState<Handset[]>([]);
  const [items, setItems] = useState<NexusItem[]>([]);
  const [share, setShare] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const mine = thisDeviceId();

  async function reload() {
    try {
      setDevices(await myDevices());
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Devices aren’t available yet.");
    }
    try {
      setItems(await listItems());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Items aren’t available yet.";
      setNote(needsSetup(msg) ? "Locate items aren’t set up on this database yet." : msg);
    }
  }

  useEffect(() => {
    setShare(locatorOptIn());
    void reload();
    const t = window.setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === "visible") void reload();
    }, 30_000);
    const onVis = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const buds = items.filter((item) => isBudKind(item.kind));

  async function run(id: string, work: () => Promise<void>, ok?: string) {
    setBusy(id);
    try {
      await work();
      await reload();
      if (ok) toast(ok, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't update Find", "error");
    } finally {
      setBusy(null);
    }
  }

  async function stampBuds(item: NexusItem) {
    const loc = here ?? (await getWumpLocation());
    await setItemPlace(item.id, {
      lat: loc.lat,
      lng: loc.lng,
      accuracy: "accuracy" in loc ? loc.accuracy ?? null : null,
      seenBy: "Wump",
    });
  }

  return (
    <div className="wump-glass absolute inset-x-3 z-40 max-h-[78%] overflow-y-auto rounded-3xl p-4 text-white" style={{ bottom: "calc(var(--wump-dock, 0px) + 0.75rem)" }}>
      <div className="mb-2 flex items-center gap-2">
        <Radio className="size-4 text-[#7af6ff]" />
        <div className="flex-1 font-black">Find</div>
        <button type="button" className="text-xs font-bold text-white/60" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="mb-3 text-[11px] leading-relaxed text-white/60">
        Find shows Nexus devices that share a location, and the last place you stamped on AirPods. Wump uses Nexus Locator and this phone’s location services. AirPods keep the phone fix you stamp on them.
      </p>

      <label className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-white/5 px-3 py-2 text-[12px] font-semibold">
        <span>Share this device with Find</span>
        <input
          type="checkbox"
          checked={share}
          onChange={(e) => {
            const on = e.target.checked;
            void run("share", async () => {
              await setLocatorOptIn(on);
              setShare(on);
            }, on ? "This device is on Find" : "This device left Find");
          }}
        />
      </label>

      <section className="mb-3">
        <h3 className="mb-1 flex items-center gap-1 text-xs font-bold tracking-wide text-[#7af6ff]">
          <Smartphone className="size-3.5" /> Devices
        </h3>
        {devices.length === 0 ? (
          <p className="text-[11px] text-white/55">No Nexus devices yet. Open Nexus on the phone you want to find, then turn sharing on.</p>
        ) : (
          <ul className="space-y-2">
            {devices.map((device) => {
              const located = device.share_location && device.lat != null && device.lng != null;
              return (
                <li key={device.device_id} className="rounded-2xl bg-white/5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">
                        {device.label}
                        {device.device_id === mine ? " · this device" : ""}
                        {device.lost ? " · lost" : ""}
                      </div>
                      <div className="text-[11px] text-white/55">
                        {platformLabel(device.platform)}
                        {device.battery != null ? ` · ${device.battery}%` : ""}
                        {" · "}
                        {located ? fixAge(device.loc_at, now) : "location off"}
                      </div>
                    </div>
                    {located && (
                      <button type="button" className="shrink-0 text-[11px] font-bold text-[#7af6ff]" onClick={() => onShow?.(device.lat as number, device.lng as number)}>
                        Show
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {device.device_id === mine ? (
                      <button
                        type="button"
                        disabled={busy === device.device_id}
                        className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                        onClick={() => void run(device.device_id, () => refreshLocationNow(), "Fresh fix saved")}
                      >
                        Fresh fix
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy === device.device_id}
                          className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#120818] disabled:opacity-50"
                          onClick={() => void run(device.device_id, () => sendCommand(device.device_id, "ring"), "Ring sent")}
                        >
                          Ring
                        </button>
                        <button
                          type="button"
                          disabled={busy === device.device_id}
                          className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                          onClick={() => void run(device.device_id, () => sendCommand(device.device_id, "locate"), "Asked for a fresh fix")}
                        >
                          Fresh fix
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", device.lost ? "bg-[#fb7185] text-white" : "bg-white/10")}
                      onClick={() => void run(device.device_id, () => setDeviceFlags(device.device_id, { lost: !device.lost }), device.lost ? "Lost mode off" : "Marked lost")}
                    >
                      {device.lost ? "Found" : "Mark lost"}
                    </button>
                    {located && (
                      <a className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-[#7af6ff]" href={applePlaceUrl(device.lat as number, device.lng as number, device.label)} target="_blank" rel="noreferrer">
                        Maps
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-1 text-xs font-bold tracking-wide text-[#7af6ff]">
          <Headphones className="size-3.5" /> AirPods
        </h3>
        <p className="mb-2 text-[11px] text-white/55">Stamp AirPods with this phone’s current Wump fix, then show that last place on the map.</p>
        {buds.length === 0 ? (
          <button
            type="button"
            className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold"
            onClick={() => void run("add-buds", async () => {
              const row = await addItem({ name: "AirPods", kind: "airpods" });
              if (here) await setItemPlace(row.id, { lat: here.lat, lng: here.lng, accuracy: here.accuracy ?? null, seenBy: "Wump" });
            }, "AirPods added")}
          >
            Add AirPods
          </button>
        ) : (
          <ul className="space-y-2">
            {buds.map((item) => {
              const located = item.lat != null && item.lng != null;
              return (
                <li key={item.id} className="rounded-2xl bg-white/5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold">{item.name}</div>
                      <div className="text-[11px] text-white/55">
                        {located ? `${item.place || "Saved place"} · ${fixAge(item.seen_at, now)}` : "No place stamped yet"}
                      </div>
                    </div>
                    {located && (
                      <button type="button" className="text-[11px] font-bold text-[#7af6ff]" onClick={() => onShow?.(item.lat as number, item.lng as number)}>
                        Show
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy === item.id}
                      className="rounded-full bg-[#c084fc] px-2.5 py-1 text-[11px] font-bold text-[#1a1024] disabled:opacity-50"
                      onClick={() => void run(item.id, () => stampBuds(item), "AirPods stamped with this fix")}
                    >
                      Stamp here
                    </button>
                    <button
                      type="button"
                      disabled={busy === item.id}
                      className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                      onClick={() => void run(item.id, async () => {
                        await markItemHere(item.id, "Wump");
                      }, "AirPods marked here")}
                    >
                      Fresh GPS
                    </button>
                    {located && (
                      <a className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-[#7af6ff]" href={applePlaceUrl(item.lat as number, item.lng as number, item.name)} target="_blank" rel="noreferrer">
                        <MapPin className="size-3" /> Maps
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {note && <p className="mt-3 text-[11px] text-white/60">{note}</p>}
    </div>
  );
}
