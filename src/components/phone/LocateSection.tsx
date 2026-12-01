"use client";

import { useEffect, useState } from "react";
import { addItem, listItems, needsSetup, setItemPlace, type NexusItem } from "@/lib/nexusItems";
import { refreshLocationNow } from "@/lib/locator";
import { applePlaceUrl, fixAge, fixLine, isBudKind } from "@/lib/locateDesk";
import { toast } from "@/store/app";
import type { Handset } from "@/lib/handset";

/** AirPods and the phone, with the coordinates the phone last shared. */
export default function LocateSection({
  device,
  remote,
  canFind,
  onRing,
  onLocate,
}: {
  device: Handset | null;
  remote: boolean;
  canFind: boolean;
  onRing: () => void;
  onLocate: () => void;
}) {
  const [items, setItems] = useState<NexusItem[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    void listItems().then(setItems).catch((err: Error) => setNote(needsSetup(err.message) ? "Locate items are not set up on this database yet." : err.message));
  }, [device?.lat, device?.lng, device?.loc_at]);

  const buds = items.filter((item) => isBudKind(item.kind));
  const phones = items.filter((item) => item.kind === "phone");
  const here = device?.share_location && device.lat != null && device.lng != null ? { lat: device.lat, lng: device.lng, acc: device.accuracy_m ?? null } : null;
  const line = here ? fixLine(here.lat, here.lng, here.acc) : null;

  async function stamp(item: NexusItem) {
    if (!here) {
      toast("This phone has not shared a location yet.", "info");
      return;
    }
    await setItemPlace(item.id, { lat: here.lat, lng: here.lng, accuracy: here.acc, seenBy: device?.label ?? "Phone" });
    setItems(await listItems());
    toast(`Saved on ${item.name}`, "success");
  }

  async function ensure(name: string, kind: string) {
    const row = await addItem({ name, kind, linked_device_id: kind === "phone" ? device?.device_id : null });
    if (here) await setItemPlace(row.id, { lat: here.lat, lng: here.lng, accuracy: here.acc, seenBy: device?.label ?? "Phone" });
    setItems(await listItems());
    toast(`${name} added`, "success");
  }

  return (
    <section className="mt-4 rounded-3xl border border-white/10 p-4">
      <p className="text-[11px] font-semibold tracking-wide text-[#8d8880] uppercase">Locate</p>
      <h2 className="mt-1 font-serif text-2xl">Phone and AirPods</h2>
      <p className="mt-1 text-xs text-[#8d8880]">
        Ring plays a tone on the phone and asks it for a fresh fix from its location services. On iPhone that is Core Location. This is not Find My, so AirPods do not report a pin of their own. Stamping them saves the phone&apos;s coordinates on that item.
      </p>
      {note && <p className="mt-2 text-sm text-[#e4a15a]">{note}</p>}
      <div className="mt-3 rounded-2xl bg-[#141414] px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">{device?.label || "Phone"}</p>
          <span className="text-xs text-[#8d8880]">{device?.share_location ? fixAge(device.loc_at, now) : "Location off"}</span>
        </div>
        <p className="mt-1 font-mono text-sm">{line || "No coordinates yet. Turn on location sharing in Locator, then ask for a fresh fix."}</p>
        {here && line && (
          <a className="mt-1 inline-block text-sm text-[#7ee0c6]" href={applePlaceUrl(here.lat, here.lng, device?.label || "Phone")} target="_blank" rel="noreferrer">
            Open in Apple Maps
          </a>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {remote ? (
            <>
              <button type="button" disabled={!canFind || !device} className="rounded-full bg-[#f4f1ea] px-3 py-1.5 text-sm font-semibold text-[#070709] disabled:opacity-40" onClick={onRing}>Ring</button>
              <button type="button" disabled={!canFind || !device} className="rounded-full bg-white/10 px-3 py-1.5 text-sm disabled:opacity-40" onClick={onLocate}>Fresh fix</button>
            </>
          ) : (
            <button
              type="button"
              className="rounded-full bg-[#f4f1ea] px-3 py-1.5 text-sm font-semibold text-[#070709]"
              onClick={() => void refreshLocationNow().then(() => toast("Fresh fix saved", "success")).catch(() => toast("Location sharing is off, or this browser denied it.", "info"))}
            >
              Read this phone
            </button>
          )}
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {[...buds, ...phones].map((item) => {
          const spot = item.lat != null && item.lng != null ? fixLine(item.lat, item.lng, item.accuracy_m) : null;
          return (
            <li key={item.id} className="rounded-2xl bg-[#141414] px-3 py-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{item.name}</span>
                <span className="text-xs text-[#8d8880]">{fixAge(item.seen_at, now)}</span>
              </div>
              <p className="mt-1 font-mono text-xs">{spot || "No coordinates saved on this item."}</p>
              {item.lat != null && item.lng != null && (
                <a className="text-xs text-[#7ee0c6]" href={applePlaceUrl(item.lat, item.lng, item.name)} target="_blank" rel="noreferrer">Apple Maps</a>
              )}
              <button type="button" className="ml-3 text-xs text-[#7ee0c6]" onClick={() => void stamp(item).catch((err: Error) => toast(err.message, "error"))}>Stamp with the phone&apos;s fix</button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {buds.length === 0 && <button type="button" className="rounded-full bg-white/10 px-3 py-1.5 text-sm" onClick={() => void ensure("AirPods", "airpods").catch((err: Error) => toast(err.message, "error"))}>Add AirPods</button>}
        {phones.length === 0 && <button type="button" className="rounded-full bg-white/10 px-3 py-1.5 text-sm" onClick={() => void ensure(device?.label || "iPhone", "phone").catch((err: Error) => toast(err.message, "error"))}>Add this phone</button>}
      </div>
    </section>
  );
}
