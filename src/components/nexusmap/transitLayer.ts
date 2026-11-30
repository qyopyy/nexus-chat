// Nexus Map transit layer: stops and stations from OpenStreetMap, and live-moving trains, trams, buses and ferries.
// Not React: it owns its markers and timers so the map component only has to start, stop and listen.
import type { LeafletNS, LMap } from "@/lib/geo";
import type { StopDTO, TrainDTO } from "@/lib/transit/osm";
import type { Mode } from "@/lib/transit/types";
import { stopHtml, stopSize, TRAIN_BOX, trainHtml } from "./transitIcons";

export type TransitStatus = { timetable: boolean; realtime: boolean; error: string | null; built: string | null; trains: number; stops: number; zoomHint: boolean };
export type TransitSel = { kind: "train"; train: TrainDTO } | { kind: "stop"; stop: StopDTO };

type Mk = { setLatLng: (c: [number, number]) => void; remove: () => void; getElement?: () => HTMLElement | null; on: (ev: string, fn: () => void) => void; setIcon?: (i: unknown) => void };
type TEntry = { mk: Mk; t: TrainDTO; from: [number, number]; to: [number, number]; t0: number; key: string };

const GLIDE_MS = 5000;

export class TransitController {
  private stopMk = new Map<string, Mk>();
  private trains = new Map<string, TEntry>();
  private modes: Set<Mode>;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setInterval> | null = null;
  private moveT: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private abortS: AbortController | null = null;
  private abortT: AbortController | null = null;
  private selectedId: string | null = null;
  private status: TransitStatus = { timetable: false, realtime: false, error: null, built: null, trains: 0, stops: 0, zoomHint: false };
  private running = false;
  private onMove = () => {
    if (this.moveT) clearTimeout(this.moveT);
    this.moveT = setTimeout(() => void this.loadStops(), 450);
  };

  constructor(
    private Lf: LeafletNS,
    private map: LMap,
    modes: Mode[],
    private cb: { onPick: (s: TransitSel) => void; onStatus: (s: TransitStatus) => void },
  ) {
    this.modes = new Set(modes);
  }

  private emit() {
    this.status.trains = this.trains.size;
    this.status.stops = this.stopMk.size;
    this.cb.onStatus({ ...this.status });
  }

  start() {
    if (this.running) return;
    this.running = true;
    (this.map as unknown as { on: (e: string, f: () => void) => void }).on("moveend", this.onMove);
    void this.loadStops();
    void this.loadTrains();
    this.timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void this.loadTrains();
    }, 5000);
    this.stopTimer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void this.loadStops();
    }, 60_000);
  }
  stop() {
    this.running = false;
    (this.map as unknown as { off: (e: string, f: () => void) => void }).off("moveend", this.onMove);
    if (this.timer) clearInterval(this.timer);
    if (this.stopTimer) clearInterval(this.stopTimer);
    if (this.moveT) clearTimeout(this.moveT);
    this.abortS?.abort();
    this.abortT?.abort();
    this.clear();
  }
  destroy() {
    this.stop();
  }
  private clear() {
    for (const m of this.stopMk.values()) m.remove();
    this.stopMk.clear();
    for (const e of this.trains.values()) e.mk.remove();
    this.trains.clear();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.emit();
  }

  setModes(modes: Mode[]) {
    this.modes = new Set(modes);
    if (!this.running) return;
    for (const [id, e] of this.trains) if (!this.modes.has(e.t.mode)) (e.mk.remove(), this.trains.delete(id));
    for (const [id, m] of this.stopMk) m.remove(), this.stopMk.delete(id);
    void this.loadStops();
    void this.loadTrains();
  }
  select(id: string | null) {
    this.selectedId = id;
  }
  /** Where a train is right now (for "follow"). */
  position(id: string): [number, number] | null {
    const e = this.trains.get(id);
    return e ? this.at(e, performance.now()) : null;
  }

  private box(pad: number) {
    const b = (this.map as unknown as { getBounds: () => { getSouth(): number; getWest(): number; getNorth(): number; getEast(): number } }).getBounds();
    const dLat = (b.getNorth() - b.getSouth()) * pad;
    const dLng = (b.getEast() - b.getWest()) * pad;
    return [b.getSouth() - dLat, b.getWest() - dLng, b.getNorth() + dLat, b.getEast() + dLng].map((n) => n.toFixed(4)).join(",");
  }
  private modesParam() {
    return [...this.modes].join(",");
  }

  // ---- stops
  private async loadStops() {
    if (!this.running) return;
    const zoom = (this.map as unknown as { getZoom: () => number }).getZoom();
    if (zoom < 11 || !this.modes.size) {
      for (const m of this.stopMk.values()) m.remove();
      this.stopMk.clear();
      this.status.zoomHint = zoom < 11;
      return this.emit();
    }
    this.status.zoomHint = false;
    this.abortS?.abort();
    const ac = (this.abortS = new AbortController());
    try {
      const r = await fetch(`/api/transit/stops?bbox=${this.box(0.1)}&modes=${this.modesParam()}`, { signal: ac.signal });
      const j = (await r.json()) as { stops?: StopDTO[] };
      const stops = (j.stops ?? []).filter((s) => this.modes.has(s.mode));
      const seen = new Set<string>();
      for (const s of stops) {
        seen.add(s.id);
        if (this.stopMk.has(s.id)) continue;
        const sz = stopSize(s.mode);
        const mk = this.Lf.marker([s.lat, s.lng], { icon: this.Lf.divIcon({ className: "nx-stop", iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2], html: stopHtml(s) }), zIndexOffset: 100, keyboard: false }).addTo(this.map) as unknown as Mk;
        mk.on("click", () => this.cb.onPick({ kind: "stop", stop: s }));
        this.stopMk.set(s.id, mk);
      }
      for (const [id, m] of this.stopMk) if (!seen.has(id)) (m.remove(), this.stopMk.delete(id));
      this.emit();
    } catch {
      /* aborted or offline: keep what is on the map */
    }
  }

  // ---- vehicles
  private async loadTrains() {
    if (!this.running || !this.modes.size) return;
    this.abortT?.abort();
    const ac = (this.abortT = new AbortController());
    try {
      const r = await fetch(`/api/transit/trains?bbox=${this.box(0.25)}&modes=${this.modesParam()}`, { signal: ac.signal });
      const j = (await r.json()) as { status?: { timetable: boolean; realtime: boolean; error: string | null; built: string | null }; trains?: TrainDTO[] };
      if (j.status) Object.assign(this.status, j.status);
      this.setTrains((j.trains ?? []).filter((t) => this.modes.has(t.mode)));
    } catch {
      /* aborted or offline */
    }
  }

  private labelOn() {
    return (this.map as unknown as { getZoom: () => number }).getZoom() >= 12;
  }
  private setTrains(list: TrainDTO[]) {
    const now = performance.now();
    const seen = new Set<string>();
    const label = this.labelOn();
    for (const t of list) {
      seen.add(t.id);
      const ex = this.trains.get(t.id);
      const key = `${t.ref}|${t.color}|${t.mode}|${t.live ? 1 : 0}|${t.delay ?? ""}|${t.phase}|${label ? 1 : 0}|${this.selectedId === t.id ? 1 : 0}`;
      if (!ex) {
        const [w, h] = TRAIN_BOX[t.mode];
        const mk = this.Lf.marker([t.lat, t.lng], { icon: this.Lf.divIcon({ className: "nx-train", iconSize: [w, h], iconAnchor: [w / 2, h / 2], html: trainHtml(t, { label }) }), zIndexOffset: 300, keyboard: false }).addTo(this.map) as unknown as Mk;
        mk.on("click", () => {
          const cur = this.trains.get(t.id);
          if (cur) this.cb.onPick({ kind: "train", train: cur.t });
        });
        this.trains.set(t.id, { mk, t, from: [t.lat, t.lng], to: [t.lat, t.lng], t0: now, key });
        continue;
      }
      const here = this.at(ex, now);
      const hop = this.hop(here, [t.lat, t.lng]);
      ex.from = hop > 1200 ? [t.lat, t.lng] : here;
      ex.to = [t.lat, t.lng];
      ex.t0 = now;
      if (key !== ex.key) {
        const [w, h] = TRAIN_BOX[t.mode];
        ex.mk.setIcon?.(this.Lf.divIcon({ className: "nx-train", iconSize: [w, h], iconAnchor: [w / 2, h / 2], html: trainHtml(t, { label, selected: this.selectedId === t.id }) }));
        ex.key = key;
      } else {
        const el = ex.mk.getElement?.()?.querySelector<HTMLElement>(".nx-tveh");
        if (el) el.style.transform = `rotate(${t.heading.toFixed(0)}deg)`;
      }
      ex.t = t;
    }
    for (const [id, e] of this.trains) if (!seen.has(id)) (e.mk.remove(), this.trains.delete(id));
    this.emit();
    this.kick();
  }

  /** Metres between two points. A jump farther than a stop spacing is a new fix, not a drive across the city. */
  private hop(a: [number, number], b: [number, number]) {
    const dLat = (a[0] - b[0]) * 111_320;
    const dLng = (a[1] - b[1]) * 111_320 * Math.cos((a[0] * Math.PI) / 180);
    return Math.hypot(dLat, dLng);
  }
  private at(e: TEntry, now: number): [number, number] {
    const f = Math.max(0, Math.min(1, (now - e.t0) / GLIDE_MS));
    return [e.from[0] + (e.to[0] - e.from[0]) * f, e.from[1] + (e.to[1] - e.from[1]) * f];
  }
  private kick() {
    if (this.raf || typeof requestAnimationFrame === "undefined") return;
    const tick = (now: number) => {
      let active = false;
      for (const e of this.trains.values()) {
        if (e.from[0] === e.to[0] && e.from[1] === e.to[1]) continue;
        const p = this.at(e, now);
        e.mk.setLatLng(p);
        if (now - e.t0 < GLIDE_MS) active = true;
      }
      this.raf = active ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }
}
