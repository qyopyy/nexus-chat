"use client";

// 999 Studio — Hear myself (1.112.0): your voice through the effects of the
// voice track, live. It stays on while the song plays or stands still, while
// presets and effects are changed and while a take is recorded, until it is
// switched off, the studio is left or the app goes to the background.
//
// useHear is the switch itself and everything that watches over it. The same
// switch is shown in three places: an icon beside the metronome (always in
// reach), and a bar on the voice track's own tabs and above its presets,
// which also says what you are live through and which note AutoPitch has you on.

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AudioLines, Headphones } from "lucide-react";
import { type DawProject, type DawTrack, NOTE_NAMES, clamp } from "@/lib/daw";
import type { DawEngine } from "@/lib/dawEngine";
import { FeedbackGuard, LevelWatch, MIC_DB, hearTrackOf, isHeadset, isWireless, micProblem, rackName, singsHere } from "@/lib/dawHear";
import type { DawSettings } from "@/lib/dawStore";
import { Sheet } from "./DawDialogs";
import { AppCovered } from "./DawLocks";
import { Stepper } from "./Knob";
import { type HearHandle, type Studio, meterFill, useFrame } from "./dawUi";

/** Back after this long, it doesn't switch itself on again. */
const AWAY_MS = 10 * 60_000;
/** From this much on, the delay the device itself adds is worth a word. */
const LATE_MS = 60;

interface HearNeeds {
  engine: DawEngine;
  project: DawProject;
  selTrack: DawTrack | null;
  /** the voice track a take is being recorded on right now */
  recordingOn: string | null;
  settings: DawSettings;
  setSettings: (patch: Partial<DawSettings>) => void;
  notify: (text: string, kind?: "info" | "error") => void;
  /** show the word about headphones first */
  ask: () => void;
}

async function inputs(): Promise<MediaDeviceInfo[]> {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput" || d.kind === "audiooutput");
  } catch {
    return [];
  }
}

export function useHear(needs: HearNeeds): HearHandle {
  const { engine, project, selTrack, recordingOn, settings } = needs;
  const [state, setState] = useState<HearHandle["state"]>("off");
  const [quiet, setQuiet] = useState(0);
  const [late, setLate] = useState<HearHandle["late"]>(null);
  const latest = useRef(needs);
  latest.current = needs;

  // You are heard through the voice track being worked on. A look at the drums, the beat or the mixer doesn't change that.
  const [picked, setPicked] = useState<string | null>(null);
  const singing = selTrack && singsHere(selTrack) ? selTrack.id : null;
  useEffect(() => {
    if (singing) setPicked(singing);
  }, [singing]);
  const trackId = recordingOn ?? singing ?? hearTrackOf(project.tracks, picked);
  const target = useRef(trackId);
  target.current = trackId;

  const wanted = useRef(false);
  /** when it was put down for being out of sight, 0 when it wasn't */
  const left = useRef(0);
  /** it squealed once and was switched on again all the same: whoever does that has it under control */
  const overruled = useRef(false);

  const stop = useCallback(() => {
    wanted.current = false;
    left.current = 0;
    engine.hearOff();
    setState("off");
  }, [engine]);

  const start = useCallback(async () => {
    const id = target.current;
    if (!id) return;
    wanted.current = true;
    setState("opening");
    try {
      await engine.hearOn(id);
    } catch (err) {
      wanted.current = false;
      setState("off");
      latest.current.notify(micProblem(err, "switch Hear myself on again"), "error");
      return;
    }
    setState(engine.hearing ? "on" : "off");
  }, [engine]);

  const toggle = useCallback((on?: string) => {
    const elsewhere = on !== undefined && on !== target.current;
    if (elsewhere) {
      setPicked(on);
      target.current = on;
    }
    if (wanted.current || engine.hearing) {
      if (!elsewhere) stop();
      return;
    }
    engine.ensure(); // while the tap still counts as one
    if (latest.current.settings.hearOk) {
      void start();
      return;
    }
    // The first time: headphones on? When the device says they are, there is nothing to ask.
    void inputs().then((list) => {
      if (list.some((d) => isHeadset(d.label))) {
        latest.current.setSettings({ hearOk: true });
        void start();
      } else latest.current.ask();
    });
  }, [engine, start, stop]);

  // the track it goes through: another one was picked, or this one was removed
  useEffect(() => {
    if (state !== "on") return;
    if (trackId) engine.hearThrough(trackId);
    else stop();
  }, [engine, state, stop, trackId]);

  // the microphone and its level, as this device has them set
  const { micId, micDb } = settings;
  useEffect(() => engine.setMic(micId, micDb), [engine, micId, micDb]);

  // The app went to the background, or its lock came down: the microphone is given back, and taken up again on return.
  // A take that is being recorded is left alone.
  const covered = useContext(AppCovered);
  const lockDown = useRef(covered);
  lockDown.current = covered;
  const rest = useCallback(() => {
    if (!wanted.current || latest.current.recordingOn) return;
    left.current ||= Date.now();
    engine.hearOff(true);
    setState("off");
  }, [engine]);
  const resume = useCallback(() => {
    if (!left.current || lockDown.current || document.visibilityState === "hidden") return;
    const soon = Date.now() - left.current < AWAY_MS;
    left.current = 0;
    if (wanted.current && soon) void start();
    else wanted.current = false;
  }, [start]);
  useEffect(() => {
    let wait = 0;
    const onVisible = () => {
      clearTimeout(wait);
      if (document.visibilityState === "hidden") rest();
      else wait = window.setTimeout(resume, 150); // the lock, where there is one, comes down first
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(wait);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [rest, resume]);
  useEffect(() => (covered ? rest() : resume()), [covered, rest, resume]);

  // While it is on: feedback, a voice that is too quiet, headphones that are pulled out, and how late it all is.
  const watch = useRef<LevelWatch | null>(null);
  useEffect(() => {
    if (state !== "on") {
      setQuiet(0);
      setLate(null);
      return;
    }
    const guard = new FeedbackGuard();
    const level = new LevelWatch();
    watch.current = level;
    let alive = true;
    const look = window.setInterval(() => {
      const heard = engine.getInputSpectrum();
      if (!heard) return;
      const now = performance.now();
      if (!overruled.current && guard.feed(heard.db, heard.bandHz, now)) {
        overruled.current = true;
        stop();
        latest.current.notify("Hear myself is off: the microphone was hearing the speaker and it squealed. Put headphones on, then switch it on again.", "error");
        return;
      }
      level.feed(engine.getInputLevel(), now);
      const db = level.raise;
      setQuiet((q) => (Math.abs(q - db) > 2 || (db === 0) !== (q === 0) ? db : q));
    }, 80);
    const told = window.setTimeout(async () => {
      const ms = Math.round(engine.deviceLatency() * 1000);
      // (a computer lists every output it has; the one in use is called "default")
      const wireless = isWireless(engine.micInfo?.label ?? "") || (await inputs()).some((d) => d.kind === "audiooutput" && d.deviceId === "default" && isWireless(d.label));
      if (alive && (ms >= LATE_MS || wireless)) setLate({ ms: ms >= LATE_MS ? ms : 0, wireless });
    }, 1200);
    let heads = 0;
    void inputs().then((list) => (heads = list.filter((d) => isHeadset(d.label)).length));
    const onDevices = async () => {
      const now = (await inputs()).filter((d) => isHeadset(d.label)).length;
      if (!alive) return;
      if (now < heads && !latest.current.recordingOn) {
        overruled.current = false;
        stop();
        latest.current.notify("Your headphones were unplugged, so Hear myself is off.");
      }
      heads = now;
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDevices);
    return () => {
      alive = false;
      watch.current = null;
      clearInterval(look);
      clearTimeout(told);
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDevices);
    };
  }, [engine, state, stop]);

  const raise = useCallback(() => {
    const db = watch.current?.raise ?? 0;
    if (!db) return;
    latest.current.setSettings({ micDb: clamp(latest.current.settings.micDb + db, MIC_DB.min, MIC_DB.max) });
    watch.current?.reset();
    setQuiet(0);
  }, []);

  /** The microphone went away by itself. */
  const lost = useCallback(() => {
    wanted.current = false;
    setState("off");
  }, []);

  return { state, trackId, toggle, start: () => void start(), stop, lost, quiet, raise, late };
}

/** The icon in the row with the metronome and the loop. Only there when the song has a voice track. */
export function HearToggle({ studio }: { studio: Studio }) {
  const { hear, engine } = studio;
  const ref = useRef<HTMLButtonElement | null>(null);
  const on = hear.state === "on";
  useFrame(() => ref.current?.style.setProperty("--lv", meterFill(engine.getInputLevel()).toFixed(3)), on);
  if (!hear.trackId) return null;
  return (
    <button
      ref={ref}
      type="button"
      className={`dw-ibtn dw-hear-ibtn${on ? " is-on" : ""}${hear.state === "opening" ? " is-opening" : ""}`}
      aria-pressed={on}
      aria-label="Hear myself"
      title="Hear yourself through the effects, with or without the beat (H)"
      onClick={() => hear.toggle()}
      data-hear-toggle={hear.state}
    >
      <Headphones size={18} />
    </button>
  );
}

/** The bar on a voice track's tabs and above its presets. The whole bar is the switch. */
export function HearBar({ studio, track, big = false }: { studio: Studio; track: DawTrack; big?: boolean }) {
  const { hear, engine } = studio;
  const ring = useRef<HTMLSpanElement | null>(null);
  const note = useRef<HTMLSpanElement | null>(null);
  const here = hear.trackId === track.id;
  const on = hear.state === "on" && here;
  const elsewhere = hear.state === "on" && !here ? (studio.project.tracks.find((t) => t.id === hear.trackId)?.name ?? null) : null;
  const tuned = on && track.fx.tuneOn && engine.hearTunes;
  useFrame(() => {
    ring.current?.style.setProperty("--lv", meterFill(engine.getInputLevel()).toFixed(3));
    const midi = Math.round(engine.liveNote);
    const text = midi > 0 ? NOTE_NAMES[midi % 12] : "–";
    if (note.current && note.current.textContent !== text) note.current.textContent = text;
  }, on);
  useEffect(() => {
    if (!on) ring.current?.style.setProperty("--lv", "0"); // the gauge doesn't stay where it stopped
  }, [on]);
  const name = rackName(track.fx, studio.presets.mine);
  let status = "Sing or play through the effects, with the beat or without it.";
  if (hear.state === "opening" && here) status = "Opening the microphone…";
  else if (elsewhere) status = `Live on ${elsewhere}. Tap to go through this track.`;
  else if (on && engine.isRackOff(track.id)) status = "Live without the effects, while Compare is on.";
  else if (on && name) status = big ? `Live through ${name}.` : `Live: ${name}`;
  else if (on) status = "Live, with no effects on.";
  return (
    <div className={`dw-hear${on ? " is-on" : ""}${big ? " is-big" : ""}`} data-hear={here ? hear.state : "off"}>
      <button type="button" role="switch" aria-checked={on} aria-label="Hear myself" className="dw-hear-btn" onClick={() => hear.toggle(track.id)}>
        <span className="dw-hear-ring" ref={ring} aria-hidden="true">
          <Headphones size={big ? 22 : 18} />
        </span>
        <span className="dw-hear-copy">
          <strong>Hear myself</strong>
          <small>{status}</small>
        </span>
        {tuned ? (
          <span className="dw-hear-note" title="The note AutoPitch has you on">
            <AudioLines size={13} aria-hidden="true" />
            <span ref={note} data-hear-note="">
              –
            </span>
          </span>
        ) : null}
        <span className={`dw-switch${on ? " is-on" : ""}`} aria-hidden="true">
          <span className="dw-switch-thumb" />
        </span>
      </button>
      {on && hear.quiet ? (
        <p className="dw-hear-hint" role="status" data-hear-quiet="">
          <span>Your voice comes in quietly.</span>
          <button type="button" className="dw-btn dw-btn-sm" onClick={hear.raise}>
            Raise it by {hear.quiet} dB
          </button>
        </p>
      ) : null}
      {on && hear.late && big ? (
        <p className="dw-hear-hint" data-hear-late="">
          <span>
            {hear.late.ms ? `You hear yourself about ${hear.late.ms} ms late.` : "You hear yourself a little late."} {hear.late.wireless ? "Bluetooth headphones do that. With a cable it is gone." : "That is this device’s own delay."}
          </span>
        </p>
      ) : null}
      {on && track.fx.tuneOn && !engine.hearTunes ? (
        <p className="dw-hear-hint">
          <span>This browser can’t run AutoPitch live. Your takes are tuned as always.</span>
        </p>
      ) : null}
    </div>
  );
}

/** Before the very first time: what it is, and why it needs headphones. */
export function HearSheet({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  return (
    <Sheet title="Hear myself" onClose={onClose}>
      <div className="dw-hear-ask" data-hear-ask="">
        <span className="dw-hear-ask-icon" aria-hidden="true">
          <Headphones size={34} />
        </span>
        <p className="dw-hear-ask-title">Put your headphones on first</p>
        <p className="dw-dim">You hear your voice through the effects as you sing, with the beat or without it. On the speaker the microphone would hear itself and squeal.</p>
        <p className="dw-dim">Headphones with a cable are best. Bluetooth ones play your voice back late.</p>
      </div>
      <button
        type="button"
        className="dw-btn dw-btn-primary dw-btn-big"
        onClick={() => {
          studio.engine.ensure();
          studio.setSettings({ hearOk: true });
          onClose();
          studio.hear.start();
        }}
        data-hear-go=""
      >
        My headphones are on
      </button>
    </Sheet>
  );
}

/** Which microphone, and how loud it comes in: for takes and for hearing yourself. */
export function MicOptions({ studio }: { studio: Studio }) {
  const { settings, setSettings, hear, engine, recording } = studio;
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    let alive = true;
    // names are only told once the microphone has been allowed, so this looks again when it opens
    const look = () => void inputs().then((list) => alive && setMics(list.filter((d) => d.kind === "audioinput" && d.deviceId && d.label && d.deviceId !== "default" && d.deviceId !== "communications")));
    look();
    navigator.mediaDevices?.addEventListener?.("devicechange", look);
    return () => {
      alive = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", look);
    };
  }, [hear.state, recording]);
  const chosen = mics.some((m) => m.deviceId === settings.micId) ? settings.micId : "";
  return (
    <>
      <div className="dw-check">
        <Stepper value={settings.micDb} min={MIC_DB.min} max={MIC_DB.max} onChange={(v) => setSettings({ micDb: v })} label="Microphone level" format={(v) => `${v > 0 ? "+" : ""}${v} dB`} />
        <span>
          Microphone level
          <small>How loud your voice comes in, for takes and for hearing yourself. Loud words should reach the end of the bar above without turning it red.</small>
        </span>
      </div>
      {mics.length > 1 ? (
        <label className="dw-field dw-mic-pick">
          <span>Microphone</span>
          <select className="dw-input" value={chosen} disabled={engine.isCapturing || recording} onChange={(e) => setSettings({ micId: e.target.value })} data-mic-pick="">
            <option value="">Automatic</option>
            {mics.map((m) => (
              <option key={m.deviceId} value={m.deviceId}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </>
  );
}
