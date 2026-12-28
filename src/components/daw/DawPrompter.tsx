"use client";

// 999 Studio (1.111.0) — the prompter: the song's lyrics in large type while you record. Tap each line once when it starts
// (or bring an .lrc) and from then on they follow the song. The rules are in lib/dawLyrics.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AArrowDown, AArrowUp, Mic, Pause, Play, SkipBack, Square, Timer, Undo2, X } from "lucide-react";
import { secToSteps, stepsPerBar } from "@/lib/daw";
import { type LyricTimes, lineAt, lyricLines, setTime, timedCount } from "@/lib/dawLyrics";
import { type Studio, useFrame } from "./dawUi";

const SIZE_KEY = "daw999.prompter";
/** people tap when they hear it, which is a little after it began */
const LATE_SEC = 0.11;

export function Prompter({ studio, recError, onClose }: { studio: Studio; /** why the last take didn’t begin */ recError: string | null; onClose: () => void }) {
  const { project, engine, playing, recording } = studio;
  const lines = useMemo(() => lyricLines(project.lyrics), [project.lyrics]);
  const sung = useMemo(() => lines.filter((l) => l.sung !== null), [lines]);
  const times = project.lyricTimes;
  const timed = timedCount(times, sung.length);
  const [size, setSize] = useState(() => {
    try {
      return Math.min(3, Math.max(0, Number(localStorage.getItem(SIZE_KEY) ?? 1) || 0));
    } catch {
      return 1;
    }
  });
  const [now, setNow] = useState(-1);
  const [count, setCount] = useState(0);
  /** the line whose start is tapped next, or null when nothing is being timed */
  const [next, setNext] = useState<number | null>(null);
  const rows = useRef(new Map<number, HTMLElement>());
  const box = useRef<HTMLDivElement>(null);

  useFrame(() => {
    const i = lineAt(times, engine.positionSteps());
    setNow((old) => (old === i ? old : i));
    const c = engine.countInBeats();
    setCount((old) => (old === c ? old : c));
  });

  const shown = next ?? now;
  useEffect(() => {
    const row = rows.current.get(Math.max(0, shown));
    const area = box.current;
    if (!row || !area || (shown < 0 && !playing)) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    area.scrollTo({ top: row.offsetTop - area.clientHeight * 0.34 + row.offsetHeight / 2, behavior: calm ? "auto" : "smooth" });
  }, [shown, playing, size]);

  const resize = (by: number) => {
    const v = Math.min(3, Math.max(0, size + by));
    setSize(v);
    try {
      localStorage.setItem(SIZE_KEY, String(v));
    } catch {
      /* the usual size next time */
    }
  };

  // -- timing the lines --------------------------------------------------------
  const beginTiming = () => {
    if (recording) return;
    const from = timed === 0 || timed === sung.length ? 0 : (times ?? []).findIndex((t, i) => i < sung.length && t === null);
    const line = from < 0 ? timed : from;
    const before = line > 0 ? times?.[line - 1] : null;
    studio.seek(before == null ? 0 : Math.max(0, before - stepsPerBar(project)));
    if (!playing) studio.togglePlay();
    setNext(line);
  };
  const tap = useCallback(() => {
    if (next === null) return;
    const at = Math.max(0, engine.positionSteps() - secToSteps(LATE_SEC, project.bpm));
    studio.update((p) => ({ ...p, lyricTimes: setTime(p.lyricTimes, next, at, sung.length) }), "lyricTimes");
    if (next + 1 >= sung.length) {
      setNext(null);
      studio.notify("Every line has its time. From now on the words follow the song.");
    } else setNext(next + 1);
  }, [engine, next, project.bpm, studio, sung.length]);
  const back = () => {
    if (!next) return;
    const line = next - 1;
    const t = times?.[line - 1];
    studio.update((p) => ({ ...p, lyricTimes: (p.lyricTimes ?? []).map((v, i) => (i >= line ? null : v)) as LyricTimes }), "lyricTimes");
    studio.seek(Math.max(0, (t ?? 0) - stepsPerBar(project) / 2));
    setNext(line);
  };

  // -- recording ----------------------------------------------------------------
  const voice = studio.selTrack?.kind === "audio" ? studio.selTrack : (project.tracks.find((t) => t.kind === "audio") ?? null);
  const [arm, setArm] = useState<string | null>(null);
  const record = () => {
    setNext(null);
    if (recording) return studio.toggleRecord();
    if (studio.selTrack?.kind === "audio") return studio.toggleRecord();
    if (voice) {
      studio.select(voice.id);
      setArm(voice.id);
    } else setArm(studio.addTrack("audio", { name: "Vocal" }));
  };
  useEffect(() => {
    // the track has to be the selected one before the take can begin on it
    if (!arm || studio.selTrack?.id !== arm) return;
    setArm(null);
    studio.toggleRecord();
  }, [arm, studio]);

  const keys = useRef({ tap, next, onClose, studio });
  keys.current = { tap, next, onClose, studio };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k.next !== null) setNext(null);
        else k.onClose();
      } else if (e.key === " " || e.key === "Enter") {
        if (e.repeat) return e.preventDefault();
        // a focused button answers these keys itself
        if (k.next === null && (e.target as HTMLElement | null)?.closest?.("button")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k.next !== null) k.tap();
        else if (k.studio.recording) k.studio.toggleRecord();
        else k.studio.togglePlay();
      }
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, []);

  return (
    <div className="dw-prompter" role="dialog" aria-modal="true" aria-label="Lyrics prompter" data-size={size} data-prompter>
      <header className="dw-prompter-head">
        <button type="button" className="dw-ibtn" onClick={onClose} aria-label="Close the prompter">
          <X size={20} />
        </button>
        <span className="dw-prompter-name">
          <b>{project.name}</b>
          <small>{recording ? `Recording on ${studio.selTrack?.name ?? "the track"}` : voice ? `Records on ${voice.name}` : "Records on a new vocal track"}</small>
        </span>
        <button type="button" className="dw-ibtn" onClick={() => resize(-1)} disabled={size === 0} aria-label="Smaller words">
          <AArrowDown size={20} />
        </button>
        <button type="button" className="dw-ibtn" onClick={() => resize(1)} disabled={size === 3} aria-label="Larger words">
          <AArrowUp size={20} />
        </button>
      </header>

      <div className="dw-prompter-lines" ref={box} data-following={timed > 0 || undefined}>
        {lines.map((l, i) => {
          if (l.sung === null)
            return (
              <p key={i} className="dw-prompter-part">
                {l.text}
              </p>
            );
          const n = l.sung;
          const at = times?.[n];
          return (
            <button
              key={i}
              type="button"
              ref={(el) => {
                if (el) rows.current.set(n, el);
                else rows.current.delete(n);
              }}
              className={`dw-prompter-line${n === shown ? " is-now" : shown >= 0 && n < shown ? " is-past" : ""}`}
              aria-current={n === shown || undefined}
              onClick={() => {
                if (next !== null) setNext(n);
                else if (at != null && !recording) studio.seek(at);
              }}
            >
              {l.text}
            </button>
          );
        })}
        {!sung.length ? <p className="dw-prompter-empty">No lyrics yet. Write them in the Lyrics tab, and they show here in large type.</p> : null}
      </div>
      {count > 0 ? (
        <span className="dw-prompter-count" aria-live="assertive">
          {count}
        </span>
      ) : null}
      {recError && !recording ? <p className="dw-error dw-prompter-error">{recError}</p> : null}

      {next !== null ? (
        <footer className="dw-prompter-time">
          <button type="button" className="dw-prompter-pad" onPointerDown={(e) => { e.preventDefault(); tap(); }} data-prompter-tap>
            <small>Tap when this line starts</small>
            <b>{sung[next]?.text}</b>
          </button>
          <div>
            <button type="button" className="dw-btn dw-btn-sm" onClick={back} disabled={next === 0}>
              <Undo2 size={15} /> One line back
            </button>
            <span className="dw-dim">
              {next} of {sung.length}
            </span>
            <button type="button" className="dw-btn dw-btn-sm" onClick={() => setNext(null)}>
              Done
            </button>
          </div>
        </footer>
      ) : (
        <footer className="dw-prompter-foot">
          <button type="button" className="dw-prompter-key" onClick={() => studio.seek(0)} disabled={recording} aria-label="Back to the start">
            <SkipBack size={20} />
          </button>
          <button type="button" className="dw-prompter-key is-main" onClick={() => (recording ? studio.toggleRecord() : studio.togglePlay())} aria-label={playing ? "Pause" : "Play"}>
            {playing && !recording ? <Pause size={24} fill="currentColor" /> : recording ? <Square size={20} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
          </button>
          <button type="button" className={`dw-prompter-key is-rec${recording ? " is-on" : ""}`} onClick={record} aria-label={recording ? "Stop recording" : "Record"} data-prompter-record>
            <Mic size={20} />
          </button>
          {sung.length ? (
            <button type="button" className="dw-btn dw-btn-sm dw-prompter-timing" onClick={beginTiming} disabled={recording} data-prompter-timing>
              <Timer size={15} /> {timed === 0 ? "Make them follow the song" : timed < sung.length ? `Time the other ${sung.length - timed}` : "Time them again"}
            </button>
          ) : null}
        </footer>
      )}
    </div>
  );
}
