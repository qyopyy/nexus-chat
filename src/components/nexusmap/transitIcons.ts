// Marker art for Nexus Map transit: top-down trains, trams, buses and ferries (front at the top) and round stop badges.
import { MODE_EMOJI, KIND_INFO, type LineKind, type Mode } from "@/lib/transit/types";
import { shade } from "@/lib/navVehicles";
import type { StopDTO, TrainDTO } from "@/lib/transit/osm";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const GLASS = "#0b1b33";

/** px size of the art (width, height) per mode */
export const TRAIN_BOX: Record<Mode, [number, number]> = { train: [22, 72], suburban: [20, 60], hev: [20, 58], metro: [20, 54], tram: [18, 46], trolley: [16, 38], bus: [16, 38], ferry: [24, 56] };

/** Inner SVG of a vehicle in a 24x64 box, front at the top. */
export function trainSvg(mode: Mode, color: string): string {
  const dark = shade(color, 0.62);
  const light = shade(color, 1.25);
  const car = (y: number, h: number, front = false) =>
    `<rect x="4" y="${y}" width="16" height="${h}" rx="${front ? 6 : 3}" fill="${color}" stroke="${dark}" stroke-width="1"/><rect x="10" y="${y + 2}" width="4" height="${h - 4}" rx="2" fill="${light}" opacity=".55"/>`;
  const cab = (y: number) => `<path d="M6.5 ${y + 7} Q12 ${y + 2} 17.5 ${y + 7} L16.5 ${y + 12} L7.5 ${y + 12} Z" fill="${GLASS}"/>`;
  const rear = (y: number) => `<rect x="7" y="${y}" width="10" height="3.5" rx="1.5" fill="${GLASS}" opacity=".75"/>`;
  switch (mode) {
    case "bus":
    case "trolley":
      return `${car(4, 56, true)}${cab(4)}${rear(52)}<rect x="6" y="22" width="12" height="6" rx="1.5" fill="${GLASS}" opacity=".6"/><rect x="6" y="32" width="12" height="6" rx="1.5" fill="${GLASS}" opacity=".6"/>${mode === "trolley" ? `<path d="M10 54 L8 62 M14 54 L16 62" stroke="#111827" stroke-width="1.4" stroke-linecap="round"/>` : ""}`;
    case "tram":
      return `${car(2, 30, true)}${cab(2)}${car(33, 29)}${rear(56)}<rect x="9" y="30" width="6" height="5" fill="#111827" opacity=".7"/>`;
    case "ferry":
      return `<path d="M12 2 C20 10 22 22 21 50 Q21 62 12 62 Q3 62 3 50 C2 22 4 10 12 2 Z" fill="${color}" stroke="${dark}" stroke-width="1.2"/><path d="M12 12 C16 18 17 28 16.5 44 L7.5 44 C7 28 8 18 12 12 Z" fill="#f8fafc" opacity=".92"/><rect x="8.5" y="22" width="7" height="5" rx="1" fill="${GLASS}" opacity=".6"/><rect x="9" y="46" width="6" height="8" rx="1.5" fill="${dark}"/>`;
    case "metro":
      return `${car(2, 20, true)}${cab(2)}${car(24, 18)}${car(44, 18)}${rear(56)}`;
    case "hev":
    case "suburban":
      return `${car(2, 22, true)}${cab(2)}${car(26, 18)}${car(46, 16)}${rear(56)}`;
    default:
      // locomotive + coaches
      return `${car(2, 16, true)}${cab(2)}<rect x="8" y="12" width="8" height="4" rx="1" fill="${dark}"/>${car(20, 14)}${car(36, 14)}${car(52, 10)}${rear(56)}`;
  }
}

export type TrainIconOpts = { label: boolean; selected?: boolean };

/** Marker HTML: the vehicle turned to its heading, line number chip above (stays upright via --nx-unrot). */
export function trainHtml(t: TrainDTO, o: TrainIconOpts): string {
  const [w, h] = TRAIN_BOX[t.mode];
  const dim = t.phase === "stopped" || t.phase === "before";
  const body = `<div class="nx-tveh" style="width:${w}px;height:${h}px;transform:rotate(${t.heading.toFixed(0)}deg);transition:transform .8s linear;opacity:${t.phase === "before" ? 0.7 : 1};filter:drop-shadow(0 3px 4px rgba(0,0,0,.55))"><svg viewBox="0 0 24 64" width="${w}" height="${h}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${trainSvg(t.mode, t.color)}</svg></div>`;
  const ring = t.live ? `<span style="position:absolute;left:50%;top:50%;width:${Math.max(w, h) + 10}px;height:${Math.max(w, h) + 10}px;margin:-${(Math.max(w, h) + 10) / 2}px 0 0 -${(Math.max(w, h) + 10) / 2}px;border-radius:50%;border:2px solid ${t.color};animation:nxpulse 1.8s ease-out infinite"></span>` : "";
  const late = t.delay != null && t.delay >= 3 ? ` <b style="color:#fca5a5">+${t.delay}</b>` : "";
  const chip = o.label || o.selected ? `<div style="position:absolute;left:0;top:0;width:0;height:0;transform:rotate(var(--nx-unrot,0deg))"><span style="position:absolute;left:0;bottom:${Math.round(Math.max(w, h) / 2 + 5)}px;transform:translateX(-50%);white-space:nowrap;padding:1px 7px;border-radius:999px;background:${t.color};color:#fff;font:700 11px/1.5 system-ui,-apple-system,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.45);${dim ? "opacity:.85;" : ""}">${esc(t.ref)}${late}</span></div>` : "";
  return `<div style="position:relative;width:${w}px;height:${h}px">${ring}${body}<div style="position:absolute;left:50%;top:50%;width:0;height:0">${chip}</div></div>`;
}

const STOP_SIZE: Record<Mode, number> = { train: 26, suburban: 24, hev: 24, metro: 24, tram: 20, trolley: 18, bus: 18, ferry: 24 };
export function stopHtml(s: StopDTO): string {
  const size = STOP_SIZE[s.mode];
  const kind: LineKind = s.mode === "train" ? "regional" : s.mode === "hev" ? "hev" : s.mode === "metro" ? "metro" : s.mode === "tram" ? "tram" : s.mode === "ferry" ? "ferry" : s.mode === "trolley" ? "trolley" : "bus-day";
  const col = KIND_INFO[kind].color;
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#fff;border:2.5px solid ${col};display:grid;place-items:center;font-size:${Math.round(size * 0.55)}px;line-height:1;box-shadow:0 2px 5px rgba(0,0,0,.4)">${MODE_EMOJI[s.mode]}</div>`;
}
export const stopSize = (m: Mode) => STOP_SIZE[m];
