"use client";

import { useEffect, useState } from "react";
import { addMeet, loadList, saveList, type SavedMeet } from "@/lib/roundDesk";
import { Compass, MapPin, Users } from "lucide-react";
import { formatMeters } from "@/lib/location";
import { compassFromHeading } from "@/lib/hundred";
import { bearingDegrees, distanceMeters, geographicMidpoint, type LatLng } from "@/lib/wumpMeet";
import { wumpCreateMeetup } from "@/lib/wumpTogether";
import { toast } from "@/store/app";
import type { WumpOpenPin } from "@/lib/wumpOpen";

export default function WumpMeetCard({
  me,
  friend,
  friendId,
  friendName,
  onDropPin,
}: {
  me: LatLng | null;
  friend: LatLng | null;
  friendId: string | null;
  friendName: string;
  onDropPin: (pin: WumpOpenPin) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedMeet[]>([]);
  useEffect(() => {
    setSaved(loadList("nx.wump.meets", (value) => {
      const row = value as SavedMeet;
      return row && typeof row.name === "string" && Number.isFinite(row.lat) && Number.isFinite(row.lng) ? row : null;
    }));
  }, []);
  const savedList = saved.length > 0 ? (
    <ul className="mt-2 space-y-1 text-[11px] text-sub">
      {saved.slice(0, 5).map((row) => (
        <li key={row.id}>
          <button type="button" className="underline" onClick={() => onDropPin({ lat: row.lat, lng: row.lng, name: row.name })}>{row.name}</button>
          <span> · {row.lat.toFixed(4)}, {row.lng.toFixed(4)}</span>
        </li>
      ))}
    </ul>
  ) : null;
  if (!me || !friend || !friendId) {
    return savedList ? <section className="rounded-2xl bg-side px-4 py-3 ring-1 ring-white/5"><h3 className="text-sm font-bold">Saved halfway points</h3>{savedList}</section> : null;
  }
  const mid = geographicMidpoint(me, friend);
  const mine = distanceMeters(me, mid);
  const theirs = distanceMeters(friend, mid);
  const toward = compassFromHeading(bearingDegrees(me, friend));
  const apart = distanceMeters(me, friend);

  return (
    <section className="rounded-2xl bg-side px-4 py-3 ring-1 ring-white/5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-200">
          <Compass className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-txt">Meet in the middle</h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-sub">
            {friendName} is {formatMeters(apart)}
            {toward ? ` ${toward}` : ""}. The halfway point is {formatMeters(mine)} from you and {formatMeters(theirs)} from them.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100"
              onClick={() => onDropPin({ lat: mid.lat, lng: mid.lng, name: `Meet ${friendName}` })}
            >
              <MapPin className="size-3.5" /> Show on the map
            </button>
            <button
              type="button"
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-full bg-white/8 px-3 py-1.5 text-xs font-semibold text-txt disabled:opacity-50"
              onClick={() => {
                setBusy(true);
                void wumpCreateMeetup({
                  title: `Meet ${friendName}`,
                  lat: mid.lat,
                  lng: mid.lng,
                  placeName: "Halfway",
                  note: "Halfway between your pins.",
                  invite: [friendId],
                }).finally(() => setBusy(false));
              }}
            >
              <Users className="size-3.5" /> Invite them
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-white/8 px-3 py-1.5 text-xs font-semibold text-txt"
              onClick={() => {
                const text = `${mid.lat.toFixed(5)}, ${mid.lng.toFixed(5)}`;
                void navigator.clipboard?.writeText(text).then(
                  () => toast("Halfway point copied", "success"),
                  () => toast(text, "info"),
                );
              }}
            >
              Copy point
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-white/8 px-3 py-1.5 text-xs font-semibold text-txt"
              onClick={() => {
                const next = addMeet(saved, { name: `Meet ${friendName}`, lat: mid.lat, lng: mid.lng }, Date.now());
                setSaved(next);
                saveList("nx.wump.meets", next);
                toast("Halfway point saved on this device", "success");
              }}
            >
              Save point
            </button>
          </div>
          {savedList}
        </div>
      </div>
    </section>
  );
}
