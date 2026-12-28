"use client";

// 999 Studio — the arrangement: bar ruler with the loop range, track
// headers, lanes and regions. Regions are dragged to move (also across
// tracks of the same kind), dragged at the edges to trim or loop, and
// drawn on canvases (notes / waveforms) so long songs stay light. The
// playhead, meters and the live recording block are painted per frame
// outside React.

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Drum, Ellipsis, MicVocal, Pencil, Piano, Plus, Repeat, Scissors, Spline, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  type AutoParam,
  type DawProject,
  type DawRegion,
  type DawSection,
  type DawTrack,
  type GridId,
  type MidiRegion,
  AUTO_PARAMS,
  GRIDS,
  KIND_LABEL,
  STEPS_PER_BEAT,
  TRACK_COLORS,
  addAutoPoint,
  autoPoints,
  autoStatic,
  clamp,
  clearAuto,
  fitLength,
  gridSteps,
  isAutomated,
  moveAutoPoint,
  regionEnd,
  regionLength,
  regionNotesInWindow,
  removeAutoPoint,
  resizeRegionEnd,
  snapStep,
  songSteps,
  stepDurSec,
  stepsPerBar,
  transposeRate,
  trimRegionStart,
  waveformPeaks,
} from "@/lib/daw";
import type { DawEngine } from "@/lib/dawEngine";
import { nextSection, sectionStepRange } from "@/lib/dawSections";
import { rackModules } from "@/lib/dawPresets";
import { type Studio, autoLabel, meterFill, useFrame } from "./dawUi";

/** How many effects a track runs through, AutoPitch included. */
const fxCount = (t: DawTrack) => rackModules(t.fx).length;

const MIN_ZOOM = 2.5;
const MAX_ZOOM = 48;

function TrackIcon({ kind, size = 15 }: { kind: DawTrack["kind"]; size?: number }) {
  if (kind === "drums") return <Drum size={size} />;
  if (kind === "keys") return <Piano size={size} />;
  return <MicVocal size={size} />;
}

interface DragState {
  mode: "move" | "l" | "r";
  startX: number;
  startY: number;
  primary: string;
  origs: { trackId: string; region: DawRegion }[];
  moved: boolean;
  key: string;
}

type RulerDrag = { mode: "seek" } | { mode: "loop-new"; anchor: number } | { mode: "loop-start" } | { mode: "loop-end" } | { mode: "loop-move"; startX: number; start: number; end: number; moved: boolean };

export default function DawTimeline({ studio }: { studio: Studio }) {
  const { project, engine, settings, selTrack, selRegionIds } = studio;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const cornerRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const rulerPosRef = useRef<HTMLSpanElement | null>(null);
  const countRef = useRef<HTMLDivElement | null>(null);
  const laneRefs = useRef(new Map<string, HTMLDivElement>());
  const meterRefs = useRef(new Map<string, HTMLSpanElement>());
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<DragState | null>(null);
  const rulerDrag = useRef<RulerDrag | null>(null);
  const followPaused = useRef(0);
  const moveRef = useRef<(e: PointerEvent) => void>(() => undefined);
  const endDrag = useRef<(() => void) | null>(null);
  const justDragged = useRef(0);
  const [headW, setHeadW] = useState(208);
  const [selSectionId, setSelSectionId] = useState<string | null>(null);
  const [menuTrackId, setMenuTrackId] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);

  const px = clamp(settings.zoom, MIN_ZOOM, MAX_ZOOM);
  const spb = stepsPerBar(project);
  const total = songSteps(project);
  const grid = gridSteps(settings.grid as GridId, spb);
  const barPx = spb * px;
  const beatPx = STEPS_PER_BEAT * px;
  const barStride = barPx >= 44 ? 1 : barPx >= 22 ? 2 : barPx >= 11 ? 4 : 8;

  useLayoutEffect(() => {
    const el = cornerRef.current;
    if (!el) return;
    const measure = () => setHeadW(el.offsetWidth || 208);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // -- per-frame drawing: playhead, follow, meters, count-in, recording block

  useFrame(() => {
    const pos = engine.positionSteps();
    const x = pos * px;
    if (playheadRef.current) playheadRef.current.style.transform = `translate3d(${x}px,0,0)`;
    if (rulerPosRef.current) rulerPosRef.current.style.transform = `translate3d(${x}px,0,0)`;
    const sc = scrollRef.current;
    if (sc && engine.playing && !drag.current && !rulerDrag.current && performance.now() > followPaused.current) {
      const view = sc.clientWidth - headW;
      const rel = x - sc.scrollLeft;
      if (rel > view - 24 || rel < 0) sc.scrollLeft = Math.max(0, x - view * 0.12);
    }
    const count = engine.countInBeats();
    if (countRef.current) {
      const text = count > 0 ? String(count) : "";
      if (countRef.current.textContent !== text) {
        countRef.current.textContent = text;
        countRef.current.style.display = text ? "grid" : "none";
      }
    }
    for (const [id, el] of meterRefs.current) el.style.clipPath = `inset(0 ${((1 - meterFill(engine.getLevel(id))) * 100).toFixed(1)}% 0 0)`;
    // live take
    const ghost = ghostRef.current;
    const take = studio.take;
    if (ghost) {
      if (!take || count > 0) {
        ghost.style.display = "none";
      } else {
        const w = Math.max(2, (pos - take.startStep) * px);
        ghost.style.display = "block";
        ghost.style.width = `${w}px`;
        const cv = ghostCanvasRef.current;
        if (cv && take.kind === "audio") {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const cw = Math.min(4096, Math.ceil(w * dpr));
          const ch = Math.ceil(ghost.clientHeight * dpr);
          if (cv.width !== cw || cv.height !== ch) {
            cv.width = cw;
            cv.height = ch;
          }
          const g = cv.getContext("2d");
          if (g) {
            g.clearRect(0, 0, cw, ch);
            g.fillStyle = "rgba(255,255,255,0.92)";
            // going round a loop, only this round is drawn: the one before is a take of its own already
            const all = engine.recordPeaks;
            const perRound = take.round ? take.round / engine.recordPeakSec : 0;
            const peaks = perRound ? all.slice(Math.floor(Math.floor(all.length / 2 / perRound) * perRound) * 2) : all;
            const perPair = (engine.recordPeakSec / stepDurSec(project.bpm)) * px * (cw / w);
            const mid = ch / 2;
            for (let i = 0; i < peaks.length; i += 2) {
              const lo = peaks[i];
              const hi = peaks[i + 1];
              const y1 = mid - hi * mid * 0.92;
              const y2 = mid - lo * mid * 0.92;
              g.fillRect((i / 2) * perPair, y1, Math.max(1, perPair - 0.5), Math.max(1, y2 - y1));
            }
          }
        }
      }
    }
  });

  useEffect(() => () => endDrag.current?.(), []);

  // iOS pinch + ctrl/⌘-wheel zoom
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    let startZoom = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.01);
      zoomAround(e.clientX, clamp(settingsRef.current.zoom * factor, MIN_ZOOM, MAX_ZOOM));
    };
    type GestureEvent = Event & { scale: number; clientX: number };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      startZoom = settingsRef.current.zoom;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as GestureEvent;
      if (startZoom > 0) zoomAround(ge.clientX || sc.getBoundingClientRect().left + sc.clientWidth / 2, clamp(startZoom * ge.scale, MIN_ZOOM, MAX_ZOOM));
    };
    sc.addEventListener("wheel", onWheel, { passive: false });
    sc.addEventListener("gesturestart", onGestureStart);
    sc.addEventListener("gesturechange", onGestureChange);
    return () => {
      sc.removeEventListener("wheel", onWheel);
      sc.removeEventListener("gesturestart", onGestureStart);
      sc.removeEventListener("gesturechange", onGestureChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const headRef = useRef(headW);
  headRef.current = headW;

  /** Zoom keeping the song position under `clientX` where it is. */
  const zoomAround = (clientX: number, nextZoom: number) => {
    const sc = scrollRef.current;
    const prev = settingsRef.current.zoom;
    if (!sc || Math.abs(nextZoom - prev) < 0.001) return;
    const rect = sc.getBoundingClientRect();
    const local = Math.max(0, clientX - rect.left - headRef.current);
    const step = (sc.scrollLeft + local) / prev;
    studio.setSettings({ zoom: nextZoom });
    followPaused.current = performance.now() + 400;
    requestAnimationFrame(() => {
      sc.scrollLeft = Math.max(0, step * nextZoom - local);
    });
  };

  const zoomBy = (factor: number) => {
    const sc = scrollRef.current;
    if (!sc) return;
    const rect = sc.getBoundingClientRect();
    zoomAround(rect.left + headW + (sc.clientWidth - headW) / 2, clamp(settings.zoom * factor, MIN_ZOOM, MAX_ZOOM));
  };

  // -- ruler: seek, scrub and the loop range --------------------------------

  const stepAt = (clientX: number): number => {
    const el = rulerRef.current;
    if (!el) return 0;
    return Math.max(0, (clientX - el.getBoundingClientRect().left) / px);
  };
  const snapG = (step: number) => (grid > 0 ? snapStep(step, grid) : step);
  const loopSnap = (step: number) => snapStep(step, grid > 0 ? grid : 1);

  const onRulerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    const role = target.dataset.loop;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const step = stepAt(e.clientX);
    if (role === "start" || role === "end") {
      rulerDrag.current = { mode: role === "start" ? "loop-start" : "loop-end" };
    } else if (role === "body") {
      rulerDrag.current = { mode: "loop-move", startX: e.clientX, start: project.loop.start, end: project.loop.end, moved: false };
    } else if (e.clientY - el.getBoundingClientRect().top < 13) {
      rulerDrag.current = { mode: "loop-new", anchor: loopSnap(step) };
    } else {
      rulerDrag.current = { mode: "seek" };
      studio.seek(snapG(step));
    }
  };

  const onRulerMove = (e: React.PointerEvent) => {
    const d = rulerDrag.current;
    if (!d) return;
    const step = stepAt(e.clientX);
    if (d.mode === "seek") {
      studio.seek(snapG(step));
    } else if (d.mode === "loop-new") {
      const s = loopSnap(step);
      const a = Math.min(d.anchor, s);
      const b = Math.max(d.anchor, s);
      if (b - a >= 1) studio.update((p) => ({ ...p, loop: { on: true, start: a, end: b } }), "loop-drag");
    } else if (d.mode === "loop-start") {
      const s = clamp(loopSnap(step), 0, project.loop.end - 1);
      studio.update((p) => ({ ...p, loop: { ...p.loop, start: s } }), "loop-drag");
    } else if (d.mode === "loop-end") {
      const s = Math.max(project.loop.start + 1, loopSnap(step));
      studio.update((p) => ({ ...p, loop: { ...p.loop, end: s } }), "loop-drag");
    } else {
      const delta = loopSnap((e.clientX - d.startX) / px);
      if (Math.abs(e.clientX - d.startX) > 3) d.moved = true;
      const start = Math.max(0, d.start + delta);
      studio.update((p) => ({ ...p, loop: { ...p.loop, start, end: start + (d.end - d.start) } }), "loop-drag");
    }
  };

  const onRulerUp = () => {
    const d = rulerDrag.current;
    rulerDrag.current = null;
    if (d && d.mode === "loop-move" && !d.moved) studio.update((p) => ({ ...p, loop: { ...p.loop, on: !p.loop.on } }));
  };

  // -- regions: select, move, trim ------------------------------------------

  const findTrackOf = (regionId: string): DawTrack | null => project.tracks.find((t) => t.regions.some((r) => r.id === regionId)) ?? null;

  const onRegionDown = (e: React.PointerEvent, track: DawTrack, region: DawRegion, mode: DragState["mode"]) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    const already = selRegionIds.includes(region.id);
    if (e.pointerType === "touch" && !already) return; // first tap selects (click handler); the browser may scroll
    let ids = selRegionIds;
    if (e.shiftKey) {
      ids = already ? selRegionIds.filter((id) => id !== region.id) : [...selRegionIds, region.id];
      studio.select(track.id, ids);
      if (already) return;
    } else if (!already) {
      ids = [region.id];
      studio.select(track.id, ids);
    } else {
      studio.select(track.id, ids);
    }
    const picked = mode === "move" ? ids : [region.id];
    const origs: DragState["origs"] = [];
    for (const id of picked) {
      const t = id === region.id ? track : findTrackOf(id);
      const r = t?.regions.find((x) => x.id === id);
      if (t && r) origs.push({ trackId: t.id, region: r });
    }
    drag.current = { mode, startX: e.clientX, startY: e.clientY, primary: region.id, origs, moved: false, key: `rgn-${e.timeStamp}` };
    // Window listeners (not pointer capture): a region dragged to another track is
    // re-mounted under a new lane, which would silently drop a captured pointer.
    endDrag.current?.();
    const move = (ev: PointerEvent) => moveRef.current(ev);
    const up = () => {
      if (drag.current?.moved) justDragged.current = performance.now();
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      endDrag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    endDrag.current = up;
  };

  const trackAtY = (clientY: number): string | null => {
    for (const [id, el] of laneRefs.current) {
      const r = el.getBoundingClientRect();
      if (clientY >= r.top && clientY < r.bottom) return id;
    }
    return null;
  };

  const onRegionMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) < 4 && Math.abs(dy) < 6) return;
    d.moved = true;
    const dSteps = dx / px;
    const primary = d.origs.find((o) => o.region.id === d.primary) ?? d.origs[0];
    if (!primary) return;
    const snapTo = (step: number) => (grid > 0 && !e.altKey ? snapStep(step, grid) : step);

    if (d.mode === "move") {
      const minStart = Math.min(...d.origs.map((o) => o.region.start));
      const delta = Math.max(-minStart, snapTo(primary.region.start + dSteps) - primary.region.start);
      let destId: string | null = null;
      if (d.origs.length === 1) {
        const under = trackAtY(e.clientY);
        const src = project.tracks.find((t) => t.id === primary.trackId);
        const dest = project.tracks.find((t) => t.id === under);
        if (dest && src && dest.kind === src.kind) destId = dest.id;
      }
      const ids = new Set(d.origs.map((o) => o.region.id));
      studio.update((p) => {
        const tracks = p.tracks.map((t) => {
          let regions = t.regions;
          if (regions.some((r) => ids.has(r.id))) {
            regions = regions
              .map((r) => {
                if (!ids.has(r.id)) return r;
                const o = d.origs.find((x) => x.region.id === r.id)!;
                return { ...o.region, start: o.region.start + delta };
              })
              .filter((r) => !(destId && destId !== t.id && r.id === d.primary));
          }
          if (destId === t.id && !regions.some((r) => r.id === d.primary)) {
            regions = [...regions, { ...primary.region, start: primary.region.start + delta }];
          }
          return regions === t.regions ? t : { ...t, regions };
        });
        return fitLength({ ...p, tracks });
      }, d.key);
      if (destId && destId !== selTrack?.id) studio.select(destId, [d.primary]);
    } else {
      const o = primary.region;
      const minLen = grid > 0 ? Math.min(grid, 1) : 0.25;
      const next =
        d.mode === "r"
          ? resizeRegionEnd(project, o, Math.max(o.start + minLen, snapTo(regionEnd(project, o) + dSteps)))
          : trimRegionStart(project, o, Math.min(regionEnd(project, o) - minLen, Math.max(0, snapTo(o.start + dSteps))));
      studio.update((p) => fitLength({ ...p, tracks: p.tracks.map((t) => (t.regions.some((r) => r.id === o.id) ? { ...t, regions: t.regions.map((r) => (r.id === o.id ? next : r)) } : t)) }), d.key);
    }
  };
  moveRef.current = onRegionMove;

  const onRegionClick = (e: React.MouseEvent, track: DawTrack, region: DawRegion) => {
    e.stopPropagation();
    if (performance.now() - justDragged.current < 300) return;
    if (!selRegionIds.includes(region.id) && !e.shiftKey) studio.select(track.id, [region.id]);
  };

  const onLaneDown = (e: React.PointerEvent, track: DawTrack) => {
    if (e.target !== e.currentTarget) return;
    studio.select(track.id, []);
  };

  const onLaneDouble = (e: React.MouseEvent, track: DawTrack) => {
    if (e.target !== e.currentTarget || track.kind === "audio") return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    studio.addPattern(track.id, (e.clientX - rect.left) / px);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDropOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("audio/") || /\.(wav|mp3|m4a|aac|ogg|flac|aiff?)$/i.test(f.name));
    if (files.length) void studio.importAudio(files, trackAtY(e.clientY));
  };

  const loopOn = project.loop.on;
  const menuTrack = project.tracks.find((t) => t.id === menuTrackId) ?? null;
  const selCount = selRegionIds.length;

  return (
    <section
      className={`dw-arr${dropOver ? " is-drop" : ""}`}
      aria-label="Arrangement"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropOver(true);
        }
      }}
      onDragLeave={() => setDropOver(false)}
      onDrop={onDrop}
    >
      <div className="dw-arr-scroll" ref={scrollRef}>
        <div
          className="dw-arr-inner"
          ref={innerRef}
          style={{ width: headW + total * px + 120, ["--bar-w" as string]: `${barPx}px`, ["--beat-w" as string]: `${beatPx >= 7 ? beatPx : barPx}px` }}
        >
          <div className="dw-ruler-row">
            <div className="dw-corner" ref={cornerRef}>
              <label className="dw-corner-grid" title="Snap grid">
                <span className="dw-vh">Snap grid</span>
                <select value={settings.grid} onChange={(e) => studio.setSettings({ grid: e.target.value })} aria-label="Snap grid">
                  {GRIDS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.id === "off" ? "Snap off" : `Snap ${g.label}`}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => zoomBy(1 / 1.35)} aria-label="Zoom out">
                <ZoomOut size={15} />
              </button>
              <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => zoomBy(1.35)} aria-label="Zoom in">
                <ZoomIn size={15} />
              </button>
            </div>
            <div className="dw-ruler" ref={rulerRef} onPointerDown={onRulerDown} onPointerMove={onRulerMove} onPointerUp={onRulerUp} onPointerCancel={onRulerUp} style={{ width: total * px }}>
              <div
                className={`dw-loop${loopOn ? " is-on" : ""}`}
                data-loop="body"
                style={{ left: project.loop.start * px, width: Math.max(6, (project.loop.end - project.loop.start) * px) }}
                title={loopOn ? "Loop range: tap to turn off, drag to move" : "Loop range: tap to turn on"}
              >
                <span className="dw-loop-h" data-loop="start" />
                <span className="dw-loop-h is-end" data-loop="end" />
              </div>
              {Array.from({ length: Math.ceil(project.lengthBars / barStride) }, (_, i) => {
                const bar = i * barStride;
                return (
                  <span key={bar} className="dw-ruler-bar" style={{ left: bar * barPx }}>
                    {bar + 1}
                  </span>
                );
              })}
              <span className="dw-ruler-pos" ref={rulerPosRef} />
            </div>
          </div>

          <div className="dw-sec-row">
            <div className="dw-sec-corner">
              <span className="dw-sec-title">Sections</span>
              <button
                type="button"
                className="dw-ibtn dw-ibtn-sm"
                aria-label="Add a song section"
                title="Add a section (Intro, Verse, Hook…) after the last one"
                onClick={() => {
                  const s = nextSection(project.sections, project.lengthBars);
                  if (!s) return studio.notify("No room for another section — make the song longer first", "error");
                  studio.update((p) => ({ ...p, sections: [...p.sections, s] }));
                  setSelSectionId(s.id);
                }}
              >
                <Plus size={14} />
              </button>
            </div>
            <div className="dw-sec-lane" style={{ width: total * px }}>
              {project.sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`dw-sec${selSectionId === s.id ? " is-sel" : ""}`}
                  style={{ left: s.startBar * barPx, width: Math.max(24, (s.endBar - s.startBar) * barPx), background: s.color }}
                  onClick={() => setSelSectionId(selSectionId === s.id ? null : s.id)}
                  title={`${s.name}: bars ${s.startBar + 1}–${s.endBar}. Tap to edit, or loop it from the editor below.`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const s = project.sections.find((x) => x.id === selSectionId);
            if (!s) return null;
            const patch = (fn: (sec: DawSection) => DawSection) =>
              studio.update((p) => ({ ...p, sections: p.sections.map((x) => (x.id === s.id ? fn(x) : x)) }), `sec-${s.id}`);
            return (
              <div className="dw-sec-editrow">
                <div className="dw-sec-edit" style={{ left: headW }}>
                  <input
                    className="dw-input dw-sec-name"
                    value={s.name}
                    maxLength={24}
                    aria-label="Section name"
                    onChange={(e) => patch((sec) => ({ ...sec, name: e.target.value }))}
                  />
                  <label className="dw-sec-bar">
                    From bar
                    <input
                      type="number"
                      min={1}
                      max={project.lengthBars}
                      value={s.startBar + 1}
                      aria-label="Section start bar"
                      onChange={(e) => {
                        const v = Math.min(Math.max(1, Math.round(Number(e.target.value) || 1)), s.endBar);
                        patch((sec) => ({ ...sec, startBar: v - 1 }));
                      }}
                    />
                  </label>
                  <label className="dw-sec-bar">
                    To bar
                    <input
                      type="number"
                      min={1}
                      max={project.lengthBars}
                      value={s.endBar}
                      aria-label="Section end bar"
                      onChange={(e) => {
                        const v = Math.min(Math.max(s.startBar + 1, Math.round(Number(e.target.value) || s.endBar)), project.lengthBars);
                        patch((sec) => ({ ...sec, endBar: v }));
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="dw-ibtn dw-ibtn-sm"
                    title="Loop this section"
                    onClick={() => {
                      const r = sectionStepRange(s, spb);
                      studio.update((p) => ({ ...p, loop: { on: true, start: r.from, end: r.to } }));
                      studio.seek(r.from);
                      studio.notify(`Looping ${s.name} (bars ${s.startBar + 1}–${s.endBar})`);
                    }}
                  >
                    <Repeat size={14} /> Loop section
                  </button>
                  <button
                    type="button"
                    className="dw-ibtn dw-ibtn-sm"
                    aria-label={`Delete section ${s.name}`}
                    title="Delete section"
                    onClick={() => {
                      studio.update((p) => ({ ...p, sections: p.sections.filter((x) => x.id !== s.id) }));
                      setSelSectionId(null);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                  <button type="button" className="dw-ibtn dw-ibtn-sm" aria-label="Close section editor" onClick={() => setSelSectionId(null)}>
                    <X size={14} />
                  </button>
                </div>
              </div>
            );
          })()}

          {project.tracks.map((t) => {
            const selected = selTrack?.id === t.id;
            return (
              <Fragment key={t.id}>
              <div className={`dw-trk${selected ? " is-sel" : ""}${t.mute ? " is-muted" : ""}`} style={{ ["--c" as string]: t.color }}>
                <div className="dw-th" onPointerDown={() => studio.select(t.id, selRegionIds.filter((id) => t.regions.some((r) => r.id === id)))}>
                  <span className="dw-th-color" />
                  <div className="dw-th-main">
                    <div className="dw-th-row">
                      <span className="dw-th-icon">
                        <TrackIcon kind={t.kind} />
                      </span>
                      <span className="dw-th-name" title={t.name}>
                        {t.name}
                      </span>
                    </div>
                    <div className="dw-th-row dw-th-ctl">
                      <button
                        type="button"
                        className={`dw-ms${t.mute ? " is-mute" : ""}`}
                        aria-pressed={t.mute}
                        aria-label={`Mute ${t.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => studio.updateTrack(t.id, (x) => ({ ...x, mute: !x.mute }))}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        className={`dw-ms${t.solo ? " is-solo" : ""}`}
                        aria-pressed={t.solo}
                        aria-label={`Solo ${t.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => studio.updateTrack(t.id, (x) => ({ ...x, solo: !x.solo }))}
                      >
                        S
                      </button>
                      <button
                        type="button"
                        className={`dw-ms dw-ms-auto${t.autoLane ? " is-auto" : ""}`}
                        aria-pressed={!!t.autoLane}
                        aria-label={`${t.name} automation lane`}
                        title="Automation lane (A)"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => studio.updateTrack(t.id, (x) => ({ ...x, autoLane: x.autoLane ? "" : "volume" }))}
                      >
                        <Spline size={13} />
                      </button>
                      {/* how many effects the track runs through; opens them. On a phone the head is too narrow for it: the mixer strips carry it there. */}
                      <button
                        type="button"
                        className={`dw-fxchip dw-th-fx${fxCount(t) ? " is-on" : ""}`}
                        aria-label={`Effects on ${t.name}: ${fxCount(t) || "none"}. Open them`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          studio.select(t.id);
                          studio.openTab("fx");
                        }}
                        data-track-fx={t.id}
                      >
                        {fxCount(t) ? `FX ${fxCount(t)}` : "+ FX"}
                      </button>
                      <input
                        className="dw-th-vol"
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(t.volume * 100)}
                        aria-label={`${t.name} volume`}
                        disabled={isAutomated(t, "volume")}
                        title={isAutomated(t, "volume") ? "Volume follows its automation lane" : undefined}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) => studio.updateTrack(t.id, (x) => ({ ...x, volume: Number(e.target.value) / 100 }), `vol-${t.id}`)}
                      />
                    </div>
                    <button type="button" className="dw-th-more" aria-label={`${t.name} options`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenuTrackId(t.id)}>
                      <Ellipsis size={16} />
                    </button>
                    <span className="dw-th-meter">
                      <span
                        className="dw-th-meter-fill"
                        ref={(el) => {
                          if (el) meterRefs.current.set(t.id, el);
                          else meterRefs.current.delete(t.id);
                        }}
                      />
                    </span>
                  </div>
                </div>
                <div
                  className="dw-lane"
                  ref={(el) => {
                    if (el) laneRefs.current.set(t.id, el);
                    else laneRefs.current.delete(t.id);
                  }}
                  onPointerDown={(e) => onLaneDown(e, t)}
                  onDoubleClick={(e) => onLaneDouble(e, t)}
                  style={{ width: total * px + 120 }}
                >
                  {t.regions.map((r) => {
                    const len = regionLength(project, r);
                    const isSel = selRegionIds.includes(r.id);
                    const w = Math.max(6, len * px);
                    const looping = r.type === "midi" && r.length > r.loopLength + 0.01;
                    return (
                      <div
                        key={r.id}
                        className={`dw-rgn${isSel ? " is-sel" : ""}`}
                        style={{ left: r.start * px, width: w }}
                        onPointerDown={(e) => onRegionDown(e, t, r, "move")}
                        onClick={(e) => onRegionClick(e, t, r)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          studio.select(t.id, [r.id]);
                          studio.openTab("editor");
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={`${r.name}, bar ${Math.floor(r.start / spb) + 1}`}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            studio.select(t.id, [r.id]);
                            studio.openTab("editor");
                          }
                        }}
                      >
                        <span className="dw-rgn-name">
                          {looping ? <Repeat size={10} /> : null}
                          {r.name}
                          {r.type === "audio" && r.transpose ? ` ${r.transpose > 0 ? "+" : ""}${r.transpose}st` : ""}
                        </span>
                        <RegionArt region={r} project={project} width={w} engine={engine} version={studio.buffersVersion} absent={studio.absent} />
                        {isSel ? (
                          <>
                            <span className="dw-rgn-h" onPointerDown={(e) => onRegionDown(e, t, r, "l")} />
                            <span className="dw-rgn-h is-end" onPointerDown={(e) => onRegionDown(e, t, r, "r")} />
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                  {studio.take && studio.take.trackId === t.id ? (
                    <div className="dw-ghost" ref={ghostRef} style={{ left: studio.take.startStep * px }}>
                      <canvas ref={ghostCanvasRef} />
                    </div>
                  ) : null}
                </div>
              </div>
              {t.autoLane ? <AutoLane studio={studio} track={t} param={t.autoLane} px={px} width={total * px + 120} grid={grid} /> : null}
              </Fragment>
            );
          })}

          <div className="dw-trk dw-trk-add">
            <div className="dw-th">
              <button type="button" className="dw-add-track" onClick={() => studio.openDialog("add")}>
                <Plus size={16} />
                <span>Add track</span>
              </button>
            </div>
            <div className="dw-lane dw-lane-empty" style={{ width: total * px + 120 }}>
              {project.tracks.length === 0 ? <span className="dw-lane-hint">Add a track, drop in a loop, or drag an audio file here.</span> : null}
            </div>
          </div>

          <div className="dw-overlay" style={{ left: headW }}>
            {loopOn ? <div className="dw-loop-band" style={{ left: project.loop.start * px, width: (project.loop.end - project.loop.start) * px }} /> : null}
            <div className="dw-playhead" ref={playheadRef} />
          </div>
        </div>
      </div>

      <div className="dw-count" ref={countRef} style={{ display: "none" }} aria-hidden="true" />

      {selCount > 0 ? (
        <div className="dw-selbar" role="toolbar" aria-label="Region tools">
          <button type="button" onClick={() => studio.openTab("editor")} disabled={selCount !== 1}>
            <Pencil size={15} />
            <span>Edit</span>
          </button>
          <button type="button" onClick={studio.splitSelected}>
            <Scissors size={15} />
            <span>Split</span>
          </button>
          <button type="button" onClick={studio.duplicateSelected}>
            <Copy size={15} />
            <span>Duplicate</span>
          </button>
          <button type="button" className="is-danger" onClick={studio.deleteSelected}>
            <Trash2 size={15} />
            <span>Delete</span>
          </button>
        </div>
      ) : selTrack && selTrack.kind !== "audio" && !studio.recording ? (
        <div className="dw-selbar dw-selbar-quiet" role="toolbar" aria-label="Track tools">
          <button type="button" onClick={() => studio.addPattern(selTrack.id)}>
            <Plus size={15} />
            <span>New pattern on {selTrack.name}</span>
          </button>
        </div>
      ) : null}

      {menuTrack ? <TrackMenu studio={studio} track={menuTrack} onClose={() => setMenuTrackId(null)} /> : null}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Automation lane: one parameter drawn over the song, under its track

const LANE_PAD = 8;

function AutoLane({ studio, track, param, px, width, grid }: { studio: Studio; track: DawTrack; param: AutoParam; px: number; width: number; grid: number }) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ id: string; moved: boolean; pointerId: number } | null>(null);
  /** the last point that was tapped without being moved — a second tap right after removes it (mouse and touch alike) */
  const lastTap = useRef({ id: "", at: 0 });
  const [hot, setHot] = useState<string | null>(null);
  const [height, setHeight] = useState(60);
  const points = autoPoints(track, param);
  const idle = autoStatic(track, param);

  useLayoutEffect(() => {
    const el = laneRef.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight || 60);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const inner = Math.max(1, height - LANE_PAD * 2);
  const yOf = (v: number) => LANE_PAD + (1 - v) * inner;
  const read = (e: { clientX: number; clientY: number; altKey: boolean }) => {
    const rect = laneRef.current?.getBoundingClientRect();
    if (!rect) return { step: 0, value: 0, out: false };
    const raw = Math.max(0, (e.clientX - rect.left) / px);
    const y = e.clientY - rect.top;
    return {
      step: grid > 0 && !e.altKey ? snapStep(raw, grid) : raw,
      value: clamp(1 - (y - LANE_PAD) / inner, 0, 1),
      // pulled well clear of the lane: let go here to remove the point
      out: y < -34 || y > height + 34,
    };
  };

  const begin = (e: React.PointerEvent, id: string) => {
    drag.current = { id, moved: false, pointerId: e.pointerId };
    setHot(id);
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      d.moved = true;
      const at = read(ev);
      laneRef.current?.classList.toggle("is-dropping", at.out);
      if (!at.out) studio.updateTrack(track.id, (t) => moveAutoPoint(t, param, d.id, at.step, at.value), `auto-${track.id}-${param}-${d.id}`);
    };
    const end = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      laneRef.current?.classList.remove("is-dropping");
      if (ev.type === "pointerup" && d.moved && read(ev).out) studio.updateTrack(track.id, (t) => removeAutoPoint(t, param, d.id));
      lastTap.current = ev.type === "pointerup" && !d.moved ? { id: d.id, at: performance.now() } : { id: "", at: 0 };
      drag.current = null;
      setHot(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onLaneDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    const at = read(e);
    let id = "";
    studio.updateTrack(track.id, (t) => {
      const res = addAutoPoint(t, param, at.step, at.value);
      id = res.id;
      return res.track;
    });
    if (id) begin(e, id);
  };

  const line = points.length
    ? [`0,${yOf(points[0].value)}`, ...points.map((p) => `${p.step * px},${yOf(p.value)}`), `${width},${yOf(points[points.length - 1].value)}`].join(" ")
    : `0,${yOf(idle)} ${width},${yOf(idle)}`;
  const hotPoint = hot ? points.find((p) => p.id === hot) : null;

  return (
    <div className="dw-trk dw-auto" style={{ ["--c" as string]: track.color }}>
      <div className="dw-th dw-auto-head" onPointerDown={(e) => e.stopPropagation()}>
        <span className="dw-th-color" />
        <select className="dw-auto-pick" value={param} onChange={(e) => studio.updateTrack(track.id, (t) => ({ ...t, autoLane: e.target.value as AutoParam }))} aria-label={`${track.name} automation parameter`}>
          {AUTO_PARAMS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        {points.length ? (
          <button type="button" className="dw-auto-btn" onClick={() => studio.updateTrack(track.id, (t) => clearAuto(t, param))} aria-label={`Clear ${track.name} ${param} automation`} title="Clear this lane: the knob takes over again">
            <Trash2 size={13} />
          </button>
        ) : null}
        <button type="button" className="dw-auto-btn" onClick={() => studio.updateTrack(track.id, (t) => ({ ...t, autoLane: "" }))} aria-label="Hide the automation lane" title="Hide the lane (its points keep working)">
          <X size={14} />
        </button>
      </div>
      <div className="dw-lane dw-auto-lane" ref={laneRef} style={{ width }} onPointerDown={onLaneDown}>
        <svg className="dw-auto-svg" width={width} height={height} aria-hidden="true">
          {points.length ? <polygon className="dw-auto-fill" points={`0,${height} ${line} ${width},${height}`} /> : null}
          <polyline className={`dw-auto-line${points.length ? "" : " is-idle"}`} points={line} />
        </svg>
        {points.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`dw-auto-pt${hot === p.id ? " is-hot" : ""}`}
            style={{ left: p.step * px, top: yOf(p.value) }}
            aria-label={`${autoLabel(param, p.value)} at bar ${Math.floor(p.step / stepsPerBar(studio.project)) + 1}`}
            onPointerDown={(e) => {
              if (e.button !== 0 && e.pointerType === "mouse") return;
              e.stopPropagation();
              e.preventDefault();
              if (lastTap.current.id === p.id && performance.now() - lastTap.current.at < 360) {
                lastTap.current = { id: "", at: 0 };
                studio.updateTrack(track.id, (t) => removeAutoPoint(t, param, p.id));
                return;
              }
              begin(e, p.id);
            }}
            onKeyDown={(e) => {
              if (e.key === "Delete" || e.key === "Backspace") {
                e.stopPropagation();
                studio.updateTrack(track.id, (t) => removeAutoPoint(t, param, p.id));
              }
            }}
          />
        ))}
        {hotPoint ? (
          <span className="dw-auto-tip" style={{ left: hotPoint.step * px, top: yOf(hotPoint.value) }}>
            {autoLabel(param, hotPoint.value)}
          </span>
        ) : null}
        {points.length === 0 ? <span className="dw-auto-hint">Tap to add a point. Until then {AUTO_PARAMS.find((a) => a.id === param)?.label.toLowerCase()} follows its knob ({autoLabel(param, idle)}).</span> : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Region artwork (notes / waveform) on a canvas

function RegionArt({ region, project, width, engine, version, absent }: { region: DawRegion; project: DawProject; width: number; engine: DawEngine; version: number; absent: ReadonlySet<string> }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const bpm = project.bpm;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const cssH = cv.clientHeight || 40;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.min(4096, Math.round(width * dpr)));
    const h = Math.max(1, Math.round(cssH * dpr));
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const ink = "rgba(12, 6, 7, 0.78)";
    if (region.type === "midi") {
      const evs = regionNotesInWindow("", region as MidiRegion, region.start, region.start + region.length);
      if (evs.length === 0) return;
      let lo = 127;
      let hi = 0;
      for (const e of evs) {
        if (e.pitch < lo) lo = e.pitch;
        if (e.pitch > hi) hi = e.pitch;
      }
      const span = Math.max(4, hi - lo);
      const sx = w / region.length;
      const rowH = Math.max(1.5 * dpr, Math.min(5 * dpr, (h - 4 * dpr) / (span + 1)));
      g.fillStyle = ink;
      for (const e of evs) {
        const x = (e.step - region.start) * sx;
        const y = 2 * dpr + ((hi - e.pitch) / span) * (h - 4 * dpr - rowH);
        g.globalAlpha = 0.45 + e.velocity * 0.55;
        g.fillRect(x, y, Math.max(1.5 * dpr, e.length * sx - dpr), rowH);
      }
      g.globalAlpha = 1;
      if (region.length > region.loopLength + 0.01) {
        g.fillStyle = "rgba(12, 6, 7, 0.35)";
        for (let s = region.loopLength; s < region.length - 0.01; s += region.loopLength) g.fillRect(Math.round(s * sx), 0, Math.max(1, dpr), h);
      }
      return;
    }
    const buf = engine.buffers.get(region.clipId);
    if (!buf) return;
    const sr = buf.sampleRate;
    const data = buf.getChannelData(0);
    const a = region.reverse ? region.srcDur - region.offset - region.dur : region.offset;
    const buckets = Math.max(4, Math.floor(w / (dpr * 2)));
    const peaks = waveformPeaks(data, buckets, a * sr, (a + region.dur) * sr);
    const mid = h / 2;
    const bw = w / buckets;
    const scale = Math.min(1.4, Math.max(0.2, region.gain));
    g.fillStyle = ink;
    for (let i = 0; i < buckets; i++) {
      const j = region.reverse ? buckets - 1 - i : i;
      const lo = Math.max(-1, peaks[j * 2] * scale);
      const hi = Math.min(1, peaks[j * 2 + 1] * scale);
      const y1 = mid - hi * mid * 0.94;
      const y2 = mid - lo * mid * 0.94;
      g.fillRect(i * bw, y1, Math.max(1, bw - dpr * 0.5), Math.max(dpr, y2 - y1));
    }
    // fades
    const rate = transposeRate(region.transpose);
    const totalSec = region.dur / rate;
    g.fillStyle = "rgba(12, 6, 7, 0.3)";
    if (region.fadeIn > 0.01) {
      const fw = Math.min(w, (region.fadeIn / totalSec) * w);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(fw, 0);
      g.lineTo(0, h);
      g.closePath();
      g.fill();
    }
    if (region.fadeOut > 0.01) {
      const fw = Math.min(w, (region.fadeOut / totalSec) * w);
      g.beginPath();
      g.moveTo(w, 0);
      g.lineTo(w - fw, 0);
      g.lineTo(w, h);
      g.closePath();
      g.fill();
    }
  }, [region, width, engine, version, bpm]);

  const missing = region.type === "audio" && !engine.buffers.has(region.clipId);
  return (
    <>
      <canvas ref={ref} className="dw-rgn-art" />
      {missing ? <span className="dw-rgn-missing">{region.type === "audio" && absent.has(region.clipId) ? "Not on this device" : "Loading audio…"}</span> : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Track options sheet

function TrackMenu({ studio, track, onClose }: { studio: Studio; track: DawTrack; onClose: () => void }) {
  const [name, setName] = useState(track.name);
  const index = studio.project.tracks.findIndex((t) => t.id === track.id);
  const commitName = () => {
    const next = name.trim().slice(0, 40);
    if (next && next !== track.name) studio.updateTrack(track.id, (t) => ({ ...t, name: next }));
  };
  return (
    <div className="dw-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dw-sheet dw-sheet-sm" role="dialog" aria-label={`${track.name} options`}>
        <header className="dw-sheet-head">
          <h2>{KIND_LABEL[track.kind]} track</h2>
          <button type="button" className="dw-btn dw-btn-sm" onClick={onClose}>
            Done
          </button>
        </header>
        <label className="dw-field">
          <span>Name</span>
          <input
            className="dw-input"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitName();
                onClose();
              }
            }}
          />
        </label>
        <div className="dw-field">
          <span>Colour</span>
          <div className="dw-swatches">
            {TRACK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`dw-swatch${track.color === c ? " is-on" : ""}`}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
                aria-pressed={track.color === c}
                onClick={() => studio.updateTrack(track.id, (t) => ({ ...t, color: c }))}
              />
            ))}
          </div>
        </div>
        <div className="dw-field">
          <span>Automation lane</span>
          <select className="dw-input" value={track.autoLane} onChange={(e) => studio.updateTrack(track.id, (t) => ({ ...t, autoLane: e.target.value as AutoParam | "" }))} aria-label="Automation lane">
            <option value="">Hidden</option>
            {AUTO_PARAMS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
                {isAutomated(track, a.id) ? " (has points)" : ""}
              </option>
            ))}
          </select>
          <small className="dw-dim">Draw how a control moves through the song. Tap the lane to add a point, drag it, double-tap it to remove it.</small>
        </div>
        <div className="dw-menu-list">
          <button type="button" onClick={() => studio.moveTrack(track.id, -1)} disabled={index <= 0}>
            <ArrowUp size={16} /> Move up
          </button>
          <button type="button" onClick={() => studio.moveTrack(track.id, 1)} disabled={index >= studio.project.tracks.length - 1}>
            <ArrowDown size={16} /> Move down
          </button>
          <button
            type="button"
            onClick={() => {
              studio.duplicateTrack(track.id);
              onClose();
            }}
          >
            <Copy size={16} /> Duplicate track
          </button>
          <button
            type="button"
            className="is-danger"
            onClick={() => {
              studio.deleteTrack(track.id);
              onClose();
            }}
          >
            <Trash2 size={16} /> Delete track
          </button>
        </div>
      </div>
    </div>
  );
}
