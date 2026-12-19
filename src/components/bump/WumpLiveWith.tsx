"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Gauge, Ghost, MessageCircle, Navigation, User, X } from "lucide-react";
import type { BumpNearby } from "@/lib/bump";
import type { LMap, LeafletNS } from "@/lib/geo";
import { externalMapsUrl, fmtDuration, getRoute } from "@/lib/wumpMapApi";
import { knownBatteryPct, walkMinutes } from "@/lib/wumpEdge";
import { formatWumpSpeed, wumpDistanceLabel } from "@/lib/wumpUnits";
import { toast, useApp } from "@/store/app";
import { wumpCreateMeetup, wumpPresenceBits, type WumpNudgeKind } from "@/lib/wumpTogether";
import { presenceBubble } from "@/lib/wumpPresence";
import { geographicMidpoint } from "@/lib/wumpMeet";
import { batteryLow, compassFromHeading, freshPin, shortPlace } from "@/lib/hundred";
import WumpNudgeBar from "./WumpNudgeBar";
import Avatar from "@/components/ui/Avatar";
import { cn } from "@/lib/utils";

type Removable = { remove: () => void; setLatLngs?: (c: [number, number][]) => void };

export function metersBetween(a: [number, number], b: [number, number]) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function ageText(sec: number) {
  if (sec < 5) return "just now";
  if (sec < 60) return `${Math.round(sec)}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  return `${Math.round(sec / 3600)}h ago`;
}

/**
 * "Live with" a friend: their pin is tracked in realtime, a live line joins you, the camera keeps you both
 * in view, and the card ticks how fresh their position is.
 */
export default function WumpLiveWith({
  mapRef,
  LRef,
  ready,
  me,
  friendId,
  friend,
  onClose,
  onMessage,
  onProfile,
  onNudge,
  ghosted,
  onToggleGhost,
  docked,
  onQuickChat,
}: {
  mapRef: React.RefObject<LMap | null>;
  LRef: React.RefObject<LeafletNS | null>;
  ready: boolean;
  me: [number, number] | null;
  friendId: string;
  friend: (BumpNearby & { battery_pct?: number | null }) | null;
  onClose: () => void;
  onMessage?: (id: string) => void;
  onProfile: (id: string) => void;
  onNudge?: (id: string, kind: WumpNudgeKind) => void;
  ghosted?: boolean;
  onToggleGhost?: () => void;
  docked?: boolean;
  onQuickChat?: (id: string, text: string) => void;
}) {
  const p = useApp((s) => s.profiles[friendId]);
  const [now, setNow] = useState(() => Date.now());
  const [, setUnitsTick] = useState(0);
  useEffect(() => {
    const bump = () => setUnitsTick((n) => n + 1);
    window.addEventListener("wump-units", bump);
    return () => window.removeEventListener("wump-units", bump);
  }, []);
  const [eta, setEta] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const line = useRef<Removable[]>([]);
  const panned = useRef(false);
  const lastFit = useRef(0);
  const lastPair = useRef("");
  const [meetBusy, setMeetBusy] = useState(false);

  // tick the "updated Xs ago" label
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // new friend → camera takes over again until the user pans
  useEffect(() => {
    panned.current = false;
    lastPair.current = "";
    const map = mapRef.current;
    if (!map) return;
    const mark = () => {
      if (Date.now() - lastFit.current > 700) panned.current = true;
    };
    map.on("dragstart", mark);
    return () => {
      map.off?.("dragstart", mark);
    };
  }, [friendId, mapRef]);

  // live line + camera
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    if (!friend) {
      line.current.forEach((l) => l.remove());
      line.current = [];
      return;
    }
    const f: [number, number] = [friend.lat, friend.lng];
    if (me) {
      const coords: [number, number][] = [me, f];
      if (line.current.length === 2 && line.current[0].setLatLngs) {
        line.current.forEach((l) => l.setLatLngs?.(coords));
      } else {
        line.current.forEach((l) => l.remove());
        line.current = [
          L.polyline(coords, { color: "#0f172a", weight: 7, opacity: 0.18, lineCap: "round" }).addTo(map) as unknown as Removable,
          L.polyline(coords, { color: "#facc15", weight: 3.5, opacity: 0.95, lineCap: "round", dashArray: "2 8" }).addTo(map) as unknown as Removable,
        ];
      }
    } else {
      line.current.forEach((l) => l.remove());
      line.current = [];
    }
    if (!panned.current) {
      const key = me ? `${me[0].toFixed(4)},${me[1].toFixed(4)}|${f[0].toFixed(4)},${f[1].toFixed(4)}` : `${f[0].toFixed(4)},${f[1].toFixed(4)}`;
      if (key !== lastPair.current) {
        lastPair.current = key;
        lastFit.current = Date.now();
        try {
          if (me) map.fitBounds([me, f], { padding: [90, 90], maxZoom: 17, duration: 0.5 });
          else if (map.flyTo) map.flyTo(f, Math.max(map.getZoom?.() ?? 15, 16), { duration: 0.55 });
          else map.setView(f, Math.max(map.getZoom?.() ?? 15, 16));
        } catch {
          /* map not sized yet */
        }
      }
    }
  }, [ready, friend, me, LRef, mapRef]);

  useEffect(
    () => () => {
      line.current.forEach((l) => l.remove());
      line.current = [];
    },
    [],
  );

  const name = friend?.display_name || p?.display_name || friend?.username || p?.username || "Friend";
  const username = friend?.username || p?.username || null;
  const age = friend ? Math.max(0, (now - new Date(friend.updated_at).getTime()) / 1000) : null;
  const liveNow = freshPin(age);
  const dist = friend ? (me ? metersBetween(me, [friend.lat, friend.lng]) : friend.meters) : null;
  const speed = formatWumpSpeed(friend?.speed_mps);
  const dir = compassFromHeading(friend?.heading);
  const place = shortPlace(friend?.place_name || friend?.place_locality);
  const battery = knownBatteryPct(friend?.battery_pct);
  const lowBattery = batteryLow(battery);
  const bits = wumpPresenceBits(friend);
  const walk = walkMinutes(dist);

  const meLat = me?.[0];
  const meLng = me?.[1];
  const friendLat = friend?.lat;
  const friendLng = friend?.lng;
  useEffect(() => {
    if (meLat == null || meLng == null || friendLat == null || friendLng == null) {
      setEta(null);
      return;
    }
    let cancel = false;
    const guess = walkMinutes(metersBetween([meLat, meLng], [friendLat, friendLng]));
    setEta(guess != null ? `~${guess} min walk` : null);
    void getRoute([meLat, meLng], [friendLat, friendLng], "walk").then(
      (route) => {
        if (!cancel) setEta(`${fmtDuration(route.duration)} walk`);
      },
      () => {
        /* keep the straight-line estimate */
      },
    );
    return () => {
      cancel = true;
    };
  }, [meLat, meLng, friendLat, friendLng]);

  return (
    <div className={cn("absolute inset-x-3 z-30 max-h-[min(58vh,28rem)] overflow-y-auto overscroll-contain rounded-2xl bg-white/97 shadow-2xl ring-1 ring-amber-300/60 backdrop-blur-md", docked ? "wump-bottom-card" : "bottom-[7.75rem]")}>
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-200" />
      <div className="flex items-center gap-3 p-3">
        <div className="relative">
          <Avatar userId={friendId} size={44} />
          <span className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white", liveNow ? "animate-pulse bg-emerald-500" : "bg-slate-400")} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-bold text-slate-900">{name}</span>
            <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-amber-700 uppercase">Live with</span>
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {friend ? (
              <>
                <span className={liveNow ? "font-semibold text-emerald-600" : ""}>{liveNow ? "● Live" : "Last seen"}</span> · updated {ageText(age ?? 0)}
                {bits.length ? ` · ${bits.join(" · ")}` : place ? ` · ${place}` : ""}
              </>
            ) : (
              "Not sharing their location with you right now"
            )}
          </div>
        </div>
        <button onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200" aria-label="Stop">
          <X className="size-4" />
        </button>
      </div>

      {onNudge && <WumpNudgeBar onNudge={(kind) => onNudge(friendId, kind)} />}

      {friend && (
        <div className="grid grid-cols-3 gap-px border-t border-slate-100 bg-slate-100 text-center">
          <div className="bg-white px-2 py-2">
            <div className="text-sm font-black text-slate-900">{dist != null ? wumpDistanceLabel(dist) : "—"}</div>
            <div className="text-[10px] font-semibold text-slate-400">{me ? "metres · kilometres" : "away"}</div>
          </div>
          <div className="bg-white px-2 py-2">
            <div className="flex items-center justify-center gap-1 text-sm font-black text-slate-900">
              <Gauge className="size-3.5 text-slate-400" /> {speed ?? "Still"}
            </div>
            <div className="text-[10px] font-semibold text-slate-400">speed</div>
          </div>
          <div className="bg-white px-2 py-2">
            <div className="flex items-center justify-center gap-1 text-sm font-black text-slate-900">
              {battery != null ? (
                <>
                  <span className="text-xs">🔋</span> <span className={lowBattery ? "text-red-600" : undefined}>{battery}%</span>
                </>
              ) : (
                <>
                  <Navigation className="size-3.5 text-slate-400" style={friend.heading != null ? { transform: `rotate(${friend.heading - 45}deg)` } : undefined} /> {dir ?? "—"}
                </>
              )}
            </div>
            <div className="text-[10px] font-semibold text-slate-400">{battery != null ? "battery" : "heading"}</div>
          </div>
        </div>
      )}

      {eta && <div className="border-t border-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-500">{eta}{walk ? ` · about ${walk} min on foot` : ""}</div>}
      {friend && presenceBubble(friend) && (
        <div className="border-t border-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600">{presenceBubble(friend)}</div>
      )}
      {friend && me && dist != null && dist <= 400 && (
        <div className="flex gap-2 border-t border-slate-100 p-2">
          <button
            type="button"
            disabled={meetBusy}
            className="flex-1 rounded-xl bg-emerald-50 py-2 text-[11px] font-bold text-emerald-800 disabled:opacity-50"
            onClick={() => {
              const mid = geographicMidpoint({ lat: me[0], lng: me[1] }, { lat: friend.lat, lng: friend.lng });
              setMeetBusy(true);
              void wumpCreateMeetup({
                title: `Meet ${name}`,
                lat: mid.lat,
                lng: mid.lng,
                placeName: "Nearby",
                note: eta,
                invite: [friendId],
              }).finally(() => setMeetBusy(false));
            }}
          >
            Meet nearby
          </button>
          <button
            type="button"
            className="flex-1 rounded-xl bg-slate-100 py-2 text-[11px] font-bold text-slate-700"
            onClick={() => {
              const text = `${name} · ${wumpDistanceLabel(dist) ?? "nearby"}${walk != null ? ` · about ${walk} min walk` : ""}`;
              void navigator.clipboard?.writeText(text).then(
                () => toast("ETA copied", "success"),
                () => toast(text, "info"),
              );
            }}
          >
            Copy ETA
          </button>
        </div>
      )}
      {onQuickChat && (
        <form
          className="flex gap-2 border-t border-slate-100 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text) return;
            onQuickChat(friendId, text);
            setDraft("");
          }}
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 280))} placeholder="Message" className="min-w-0 flex-1 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-900 outline-none" />
          <button type="submit" className="rounded-xl bg-[#ff2bd6] px-3 text-xs font-bold text-white">Send</button>
        </form>
      )}

      <div className="flex gap-2 border-t border-slate-100 p-2.5">
        {onMessage && (
          <button onClick={() => onMessage(friendId)} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500">
            <MessageCircle className="size-3.5" /> Message
          </button>
        )}
        <button onClick={() => onProfile(friendId)} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200">
          <User className="size-3.5" /> Profile
        </button>
        {friend && (
          <a href={externalMapsUrl([friend.lat, friend.lng], username ? `@${username}` : name, "walk")} target="_blank" rel="noreferrer" className="grid size-10 place-items-center rounded-xl bg-slate-900 text-white" aria-label="Directions" title="Directions">
            <ArrowUpRight className="size-4" />
          </a>
        )}
        {onToggleGhost && (
          <button type="button" onClick={onToggleGhost} className={cn("grid size-10 place-items-center rounded-xl", ghosted ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700")} aria-label={ghosted ? "Show again" : "Ghost from this friend"} title={ghosted ? "Show again" : "Ghost"}>
            <Ghost className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}
