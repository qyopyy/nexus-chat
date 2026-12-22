"use client";

import { useEffect, useRef, useState } from "react";
import { loadLeaflet, newMap, type LMap, type LeafletNS } from "@/lib/geo";
import { pinFitSignature } from "@/lib/pinMapCore";

export type MapPin = { id: string; lat: number; lng: number; label: string; accuracy?: number | null };

type MarkerHandle = { setLatLng: (c: [number, number]) => void; remove: () => void; bindTooltip?: (t: string, o?: Record<string, unknown>) => unknown };
type CircleHandle = { setLatLng: (c: [number, number]) => void; setRadius: (r: number) => void; remove: () => void };
type LineHandle = { setLatLngs?: (c: [number, number][]) => void; remove: () => void };
type Live = { map: LMap; markers: Map<string, MarkerHandle>; circles: Map<string, CircleHandle>; line: LineHandle | null };

/**
 * Leaflet pin map. 1.49.0 rewrite (the battery-click freeze): the map is
 * created ONCE, lazily, when it scrolls near the viewport — previously the
 * whole map was destroyed and rebuilt whenever a pin's coordinates changed
 * at toFixed(4) precision (~11 m), so a phone reporting live location kept
 * the main thread saturated with map rebuilds + tile reloads and the page
 * felt frozen. Now markers/circles/the path update in place, and the view
 * refits only when pinFitSignature changes (pin set changed, or a pin moved
 * a whole ~167 m cell — see pinMapCore). `calm` maps (inside scrolling
 * sheets) don't zoom on mouse wheel, so the sheet keeps scrolling.
 */
export default function PinMap({ pins, path, className, calm }: { pins: MapPin[]; path?: { lat: number; lng: number }[]; className?: string; calm?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const live = useRef<Live | null>(null);
  const latest = useRef({ pins, path });
  latest.current = { pins, path };
  const fittedSig = useRef("");
  const hasContent = pins.length > 0 || (path?.length ?? 0) > 0;
  const fitSig = pinFitSignature(pins, path?.length ?? 0);

  // Lazy mount: Leaflet (CDN script + tiles) loads only when a map is
  // actually near the screen — opening a panel no longer pays for maps
  // that are still below the fold.
  useEffect(() => {
    const el = ref.current;
    if (!el || visible || !hasContent) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible, hasContent]);

  // Reconcile markers/circles/path with the latest pins, in place. Refit
  // the view only when the coarse fit signature changed.
  const sync = (L: LeafletNS, s: Live, sig: string) => {
    const { pins: ps, path: pth } = latest.current;
    const seen = new Set<string>();
    for (const pin of ps) {
      seen.add(pin.id);
      const pos: [number, number] = [pin.lat, pin.lng];
      let marker = s.markers.get(pin.id);
      if (!marker) {
        marker = L.marker(pos).addTo(s.map);
        marker.bindTooltip?.(pin.label, { permanent: ps.length < 6 });
        s.markers.set(pin.id, marker);
      } else {
        marker.setLatLng(pos);
      }
      if (pin.accuracy && pin.accuracy > 0) {
        let circle = s.circles.get(pin.id);
        if (!circle) {
          circle = L.circle(pos, { radius: pin.accuracy, color: "#7ee0c6", weight: 1 }).addTo(s.map);
          s.circles.set(pin.id, circle);
        } else {
          circle.setLatLng(pos);
          circle.setRadius(pin.accuracy);
        }
      } else if (s.circles.has(pin.id)) {
        s.circles.get(pin.id)?.remove();
        s.circles.delete(pin.id);
      }
    }
    for (const [id, marker] of s.markers) {
      if (!seen.has(id)) {
        marker.remove();
        s.markers.delete(id);
      }
    }
    for (const [id, circle] of s.circles) {
      if (!seen.has(id)) {
        circle.remove();
        s.circles.delete(id);
      }
    }
    if (pth && pth.length > 1) {
      const line = pth.map((p) => [p.lat, p.lng] as [number, number]);
      if (!s.line) s.line = L.polyline(line, { color: "#7ee0c6", weight: 4 }).addTo(s.map);
      else s.line.setLatLngs?.(line);
    } else if (s.line) {
      s.line.remove();
      s.line = null;
    }
    if (sig !== fittedSig.current) {
      fittedSig.current = sig;
      const bounds: [number, number][] = ps.map((p) => [p.lat, p.lng] as [number, number]);
      if (pth) for (const p of pth) bounds.push([p.lat, p.lng]);
      if (bounds.length === 1) {
        const zoom = s.map.getZoom?.() ?? 1;
        s.map.setView(bounds[0], zoom > 2 ? zoom : 15);
      } else if (bounds.length > 1) {
        s.map.fitBounds(bounds, { padding: [24, 24] });
      }
    }
  };

  // Create the map once, the first time it becomes visible.
  useEffect(() => {
    if (!visible || !hasContent) return;
    let dead = false;
    void loadLeaflet()
      .then((L) => {
        if (dead || !ref.current || live.current) return;
        const map = newMap(L, ref.current, { calm });
        live.current = { map, markers: new Map(), circles: new Map(), line: null };
        sync(L, live.current, pinFitSignature(latest.current.pins, latest.current.path?.length ?? 0));
        window.setTimeout(() => live.current?.map.invalidateSize(), 200);
      })
      .catch(() => undefined);
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, hasContent, calm]);

  // Marker updates on data changes (no rebuild, no refit unless the
  // signature says a pin genuinely moved).
  useEffect(() => {
    const s = live.current;
    if (!s || !visible) return;
    void loadLeaflet()
      .then((L) => {
        if (live.current === s) sync(L, s, fitSig);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, path, fitSig, visible]);

  // Tear the map down when the content empties (the container div is
  // replaced by the "No location yet" note) or the component unmounts.
  useEffect(() => {
    if (hasContent) return;
    live.current?.map.remove();
    live.current = null;
    fittedSig.current = "";
  }, [hasContent]);
  useEffect(
    () => () => {
      live.current?.map.remove();
      live.current = null;
    },
    [],
  );

  if (!hasContent) return <p className="text-sm text-[#8d8880]">No location yet.</p>;
  return <div ref={ref} className={className ?? "h-72 overflow-hidden rounded-3xl bg-[#1a1a1a]"} />;
}
