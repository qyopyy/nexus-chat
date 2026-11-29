// Friends' cars on the Leaflet map: one marker per friend, a name above the car that always reads upright (even while
// the map is turned to the driving direction), and a gentle glide between location updates.
import type { LeafletNS, LMap } from "@/lib/geo";
import type { FriendPin } from "@/lib/mapFriends";
import { stepToward } from "@/lib/mapFriends";
import { vehicleBox, vehicleSvg, VEHICLES } from "@/lib/navVehicles";

type Mk = { setLatLng: (c: [number, number]) => void; remove: () => void; getElement?: () => HTMLElement | null; on: (ev: string, fn: () => void) => void; setIcon?: (i: unknown) => void };
type Entry = { mk: Mk; pin: FriendPin; cur: { lat: number; lng: number }; to: { lat: number; lng: number }; key: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const iconKey = (p: FriendPin) => `${p.vehicle}|${p.color}|${p.name}|${p.moving ? 1 : 0}`;

/** The marker's HTML: car rotated to its heading, name chip above it (counter-rotated by --nx-unrot). */
export function friendHtml(p: FriendPin): string {
  const v = VEHICLES.find((x) => x.id === p.vehicle) ?? VEHICLES[1];
  const [w, h] = vehicleBox(p.vehicle, 1.05);
  const col = v.fixedColor ?? p.color;
  const car = `<div class="nx-fveh" style="width:${w}px;height:${h}px;transform:rotate(${p.heading.toFixed(0)}deg);transition:transform .6s linear;opacity:${p.moving ? 1 : 0.88};filter:drop-shadow(0 3px 5px rgba(0,0,0,.55))"><svg viewBox="0 0 48 96" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${vehicleSvg(p.vehicle, col)}</svg></div>`;
  const label = `<div style="position:absolute;left:0;top:0;width:0;height:0;transform:rotate(var(--nx-unrot,0deg))"><span style="position:absolute;left:0;bottom:${Math.round(Math.max(w, h) / 2 + 6)}px;transform:translateX(-50%);white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis;padding:2px 9px;border-radius:999px;background:var(--m-sheet,#0b1b33);color:var(--m-txt,#fff);font:600 12px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.18)">${esc(p.name)}</span></div>`;
  return `<div style="position:relative;width:${w}px;height:${h}px">${car}<div style="position:absolute;left:50%;top:50%;width:0;height:0">${label}</div></div>`;
}

export class FriendsLayer {
  private items = new Map<string, Entry>();
  private raf = 0;
  private last = 0;
  constructor(
    private Lf: LeafletNS,
    private map: LMap,
    private onPick?: (p: FriendPin) => void,
  ) {}

  private icon(p: FriendPin) {
    const [w, h] = vehicleBox(p.vehicle, 1.05);
    return this.Lf.divIcon({ className: "nx-friend", iconSize: [w, h], iconAnchor: [w / 2, h / 2], html: friendHtml(p) });
  }

  /** Replace the set of friends on the map. New ones appear, gone ones vanish, the rest glide. */
  set(pins: FriendPin[]) {
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      const ex = this.items.get(p.id);
      if (!ex) {
        const mk = this.Lf.marker([p.lat, p.lng], { icon: this.icon(p), zIndexOffset: 500, keyboard: false }).addTo(this.map) as unknown as Mk;
        mk.on("click", () => {
          const cur = this.items.get(p.id);
          if (cur) this.onPick?.(cur.pin);
        });
        this.items.set(p.id, { mk, pin: p, cur: { lat: p.lat, lng: p.lng }, to: { lat: p.lat, lng: p.lng }, key: iconKey(p) });
        continue;
      }
      ex.to = { lat: p.lat, lng: p.lng };
      const k = iconKey(p);
      if (k !== ex.key) {
        ex.mk.setIcon?.(this.icon(p));
        ex.key = k;
      } else {
        const car = ex.mk.getElement?.()?.querySelector<HTMLElement>(".nx-fveh");
        if (car) car.style.transform = `rotate(${p.heading.toFixed(0)}deg)`;
      }
      ex.pin = p;
    }
    for (const [id, e] of this.items) {
      if (!seen.has(id)) {
        e.mk.remove();
        this.items.delete(id);
      }
    }
    this.kick();
  }

  private kick() {
    if (this.raf || typeof requestAnimationFrame === "undefined") return;
    this.last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(100, t - this.last);
      this.last = t;
      let active = false;
      for (const e of this.items.values()) {
        if (e.cur.lat === e.to.lat && e.cur.lng === e.to.lng) continue;
        const s = stepToward(e.cur, e.to, dt);
        e.cur = { lat: s.lat, lng: s.lng };
        e.mk.setLatLng([s.lat, s.lng]);
        if (!s.done) active = true;
      }
      this.raf = active ? requestAnimationFrame(tick) : 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  get count() {
    return this.items.size;
  }
  position(id: string): [number, number] | null {
    const e = this.items.get(id);
    return e ? [e.to.lat, e.to.lng] : null;
  }
  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const e of this.items.values()) e.mk.remove();
    this.items.clear();
  }
}
