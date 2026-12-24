"use client";

import { useEffect, useRef, useState } from "react";
import { etaMinutes, metersBetween } from "@/lib/syncMath";
import { routedEtaMinutes } from "@/lib/wumpMapApi";
import { getDeviceLocation } from "@/lib/location";
import {
  endHeading,
  headingState,
  myLiveShares,
  pingHeading,
  pingLiveShare,
  revokeLiveShare,
  startHeading,
  startLiveShare,
  subscribeHeading,
  type HeadingState,
  type LiveShare,
} from "@/lib/wumpLive";
import type { WumpSavedPlace } from "@/lib/wumpPlaces";
import { toast } from "@/store/app";

export default function WumpLiveSharePanel({
  lat,
  lng,
  places,
  onHeadingPath,
}: {
  lat: number | null;
  lng: number | null;
  places: WumpSavedPlace[];
  onHeadingPath?: (points: { lat: number; lng: number }[]) => void;
}) {
  const [shares, setShares] = useState<LiveShare[]>([]);
  const [minutes, setMinutes] = useState(60);
  const [headingMinutes, setHeadingMinutes] = useState(120);
  const [heading, setHeading] = useState<HeadingState | null>(null);
  const [placeId, setPlaceId] = useState("");
  const pathRef = useRef<{ lat: number; lng: number }[]>([]);
  const etaRef = useRef<{ lat: number; lng: number; min: number } | null>(null);

  async function refreshShares() {
    setShares(await myLiveShares());
  }

  useEffect(() => {
    void refreshShares();
  }, []);

  useEffect(() => {
    pathRef.current = [];
    etaRef.current = null;
    onHeadingPath?.([]);
  }, [heading?.id, onHeadingPath]);

  useEffect(() => {
    if (!heading?.id || lat == null || lng == null) return;
    const last = pathRef.current[pathRef.current.length - 1];
    if (!last || metersBetween(last.lat, last.lng, lat, lng) > 25) {
      pathRef.current = [...pathRef.current, { lat, lng }].slice(-300);
      onHeadingPath?.(pathRef.current);
    }
    const destLat = heading.dest_lat ?? lat;
    const destLng = heading.dest_lng ?? lng;
    let dead = false;
    const straight = etaMinutes(metersBetween(lat, lng, destLat, destLng), null);
    const lastEta = etaRef.current;
    const moved = !lastEta || metersBetween(lastEta.lat, lastEta.lng, lat, lng) > 120;
    if (!moved && lastEta) {
      void pingHeading(heading.id, lat, lng, null, lastEta.min).catch(() => undefined);
    } else {
      void routedEtaMinutes([lat, lng], [destLat, destLng], straight > 20 ? "drive" : "walk")
        .then((mins) => {
          etaRef.current = { lat, lng, min: mins };
          if (!dead) return pingHeading(heading.id!, lat, lng, null, mins);
        })
        .catch(() => {
          if (!dead) return pingHeading(heading.id!, lat, lng, null, straight);
        });
    }
    const stop = subscribeHeading(heading.id, () => {
      void headingState(heading.id!).then(setHeading).catch(() => undefined);
    });
    return () => {
      dead = true;
      stop();
    };
  }, [heading?.id, lat, lng, heading?.dest_lat, heading?.dest_lng]);

  const link = (token: string, path: string) => `${window.location.origin}${path}/${token}`;

  return (
    <section className="overflow-hidden rounded-2xl bg-side ring-1 ring-white/5">
      <div className="border-b border-white/5 px-4 py-3">
        <div className="text-sm font-bold">Live share</div>
        <p className="text-[11px] text-sub">A link shows your pin until it expires. It is not your normal friend map.</p>
      </div>
      <div className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap gap-2">
          {[15, 60, 240].map((n) => (
            <button key={n} type="button" onClick={() => setMinutes(n)} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${minutes === n ? "bg-white text-black" : "bg-white/5 text-sub"}`}>
              {n < 60 ? `${n} min` : `${n / 60} h`}
            </button>
          ))}
          <button
            type="button"
            disabled={lat == null || lng == null}
            className="rounded-full bg-sky-400 px-3 py-1 text-[11px] font-bold text-sky-950 disabled:opacity-40"
            onClick={() => {
              if (lat == null || lng == null) return;
              void startLiveShare({ minutes, lat, lng })
                .then(async (row) => {
                  await navigator.clipboard.writeText(link(row.token, "/wump/live"));
                  toast("Live link copied", "success");
                  await refreshShares();
                })
                .catch((e: Error) => toast(e.message, "error"));
            }}
          >
            Copy live link
          </button>
        </div>
        <ul className="space-y-1 text-[11px]">
          {shares.map((share) => (
            <li key={share.id} className="flex items-center justify-between gap-2">
              <span className="truncate">Until {new Date(share.expires_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
              <button
                type="button"
                className="text-dnd"
                onClick={() => {
                  if (lat != null && lng != null) void pingLiveShare(share.id, lat, lng);
                  void revokeLiveShare(share.id).then(refreshShares);
                }}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-white/5 pt-3">
          <div className="text-sm font-bold">Heading there</div>
          <p className="text-[11px] text-sub">Up to 8 people. Each pin updates while this page is open, with a road ETA when directions are available.</p>
          <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} className="mt-2 w-full rounded-xl bg-black/30 px-2 py-1.5 text-xs">
            <option value="">Current location</option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>{place.name}</option>
            ))}
          </select>
          {/* Heading-link expiry (v1.73.0): the link dies on the clock you pick. */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-sub">Link lasts</span>
            {[60, 120, 480, 1440].map((n) => (
              <button key={n} type="button" onClick={() => setHeadingMinutes(n)} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${headingMinutes === n ? "bg-white text-black" : "bg-white/5 text-sub"}`}>
                {n < 60 ? `${n} min` : n === 1440 ? "24 h" : `${n / 60} h`}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="mt-2 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-bold text-amber-950"
            onClick={() => {
              const place = places.find((row) => row.id === placeId);
              const destLat = place?.lat ?? lat;
              const destLng = place?.lng ?? lng;
              if (destLat == null || destLng == null) return toast("Go Live or pick a saved place", "error");
              void startHeading({ title: place?.name || "Heading there", lat: destLat, lng: destLng, name: place?.name, minutes: headingMinutes })
                .then(async (row) => {
                  await navigator.clipboard.writeText(link(row.token, "/wump/go"));
                  toast("Heading link copied", "success");
                  setHeading(await headingState(row.id));
                })
                .catch((e: Error) => toast(e.message, "error"));
            }}
          >
            Start and copy link
          </button>
          {heading?.ok && (
            <div className="mt-2 rounded-xl bg-black/30 p-2.5 text-[11px] ring-1 ring-white/10">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-bold text-white">{heading.title} → {heading.dest_name || "pin"}</span>
                {heading.expires_at && <span className="shrink-0 text-sub">until {new Date(heading.expires_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
              </div>
              {/* Friend-trip ETA card (v1.73.0): who's coming, how far, when. */}
              <div className="mt-1.5 space-y-1">
                {(heading.members ?? []).map((member) => {
                  const dist = member.lat != null && member.lng != null && heading.dest_lat != null && heading.dest_lng != null ? metersBetween(member.lat, member.lng, heading.dest_lat, heading.dest_lng) : null;
                  return (
                    <div key={member.user_id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1">
                      <span className="min-w-0 truncate font-semibold text-white/90">{member.display_name || member.username || "Someone"}</span>
                      <span className="shrink-0 text-sub tabular-nums">
                        {dist != null ? `${dist < 1000 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(1)} km`} · ` : ""}
                        {member.eta_min != null ? `${member.eta_min} min · ~${new Date(Date.now() + member.eta_min * 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "no ETA yet"}
                      </span>
                    </div>
                  );
                })}
                {(heading.members ?? []).length === 0 && <div className="text-sub">Nobody has joined yet — share the link and their ETAs land here.</div>}
              </div>
              <button type="button" className="mt-1.5 text-dnd" onClick={() => heading.id && void endHeading(heading.id).then(() => setHeading(null))}>
                End session
              </button>
            </div>
          )}
          <button
            type="button"
            className="mt-2 text-[11px] text-sub"
            onClick={() => {
              void getDeviceLocation({ highAccuracy: false }).then(async (loc) => {
                if (heading?.id) {
                  const eta = heading.dest_lat != null && heading.dest_lng != null ? etaMinutes(metersBetween(loc.lat, loc.lng, heading.dest_lat, heading.dest_lng), loc.speed) : 1;
                  const mode = eta > 20 ? "drive" : "walk";
                  const routed = heading.dest_lat != null && heading.dest_lng != null
                    ? await routedEtaMinutes([loc.lat, loc.lng], [heading.dest_lat, heading.dest_lng], mode).catch(() => eta)
                    : eta;
                  return pingHeading(heading.id, loc.lat, loc.lng, loc.accuracy, routed);
                }
              }).catch((e: Error) => toast(e.message, "error"));
            }}
          >
            Update my pin
          </button>
        </div>
      </div>
    </section>
  );
}
