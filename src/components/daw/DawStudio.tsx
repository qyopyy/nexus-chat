"use client";

// 999 Studio — the studio screen (2.0): owns the open project, undo/redo,
// selection, transport, recording (audio takes + played notes), keyboard
// shortcuts and the panel layout. Playback itself runs in DawEngine; the
// playhead and meters are drawn outside React state (see dawUi.useFrame).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Ellipsis, Maximize2, Metronome, Minimize2, Pause, Play, Plus, Redo2, Repeat, Share2, SkipBack, Square, Undo2, Users } from "lucide-react";
import {
  type AudioRegion,
  type DawProject,
  type DawRegion,
  type DawTrack,
  type GridId,
  type MidiRegion,
  type TrackKind,
  TRACK_COLORS,
  cloneRegion,
  createAudioRegion,
  createMidiRegion,
  createNote,
  createTrack,
  dedupeNotes,
  fitLength,
  floorStep,
  formatPosition,
  formatTime,
  gridSteps,
  keyLabel,
  pitchForDrum,
  projectClipIds,
  regionEnd,
  regionLength,
  snapStep,
  splitRegion,
  stepsPerBar,
  stepsToSec,
  uid,
  unrollMidi,
  encodeWav,
  goesIn,
  pickTake,
} from "@/lib/daw";
import { type CollabHost, type CollabState, type Peer, CollabSession, merge3, sameSong, undoMerge } from "@/lib/dawCollab";
import { type DawEngine, tuneParamsFor } from "@/lib/dawEngine";
import { micProblem } from "@/lib/dawHear";
import { tuneCacheKey } from "@/lib/dawTune";
import { getLoop, loopFitsTrack, loopRegion, loopTrack } from "@/lib/dawLoops";
import { fxFromPreset, starterFxPreset } from "@/lib/dawSounds";
import { scrollIntoRow, tabDirection, tabInk } from "@/lib/dawLook";
import { type DawSettings, type PendingWork, GUEST_ID, clipShelf, loadSettings, putClipBlob, saveSettings } from "@/lib/dawStore";
import { clipsFrom, fetchCloudClip } from "@/lib/dawCloud";
import { collabCloud } from "@/lib/dawShare";
import { beatSettings } from "./DawTakeTools";
import { type AddTrackOptions, type DialogId, type MadeTake, type PanelTab, type PresetsApi, type Studio, isTypingTarget, useFrame } from "./dawUi";
import DawTimeline from "./DawTimeline";
import { AudioPanel, KeysPanel, PadsPanel } from "./DawInstrument";
import { AudioEditor, PianoRoll, StepSequencer } from "./DawEditors";
import { AutoPitchPanel } from "./DawAutoPitch";
import { useDawLook, useStudioOpen } from "./DawGalaxy";
import { HearSheet, HearToggle, useHear } from "./DawHear";
import { DriveSongSheet } from "./DawDriveSheets";
import { LookSheet } from "./DawLook";
import { PrivacySheet } from "./DawPrivacy";
import { FxPanel, LoopsPanel, LyricsPanel, MixerPanel } from "./DawPanels";
import ChopPanel from "./DawChop";
import { AddTrackDialog, ExportDialog, ShortcutsDialog, SongDialog, StudioMenu } from "./DawDialogs";
import { Presence, ShareDialog } from "./DawShare";
import { ShieldSheet } from "./DawShield";
import { Prompter } from "./DawPrompter";
import { VideoSheet } from "./DawVideo";

/** A song that is worked on live with other people (dawCollab). */
export interface CollabLink {
  role: "owner" | "member";
  /** whose row in the cloud the song is (and whose folder its recordings are in) */
  ownerId: string;
  ownerName: string;
  /** the version of the song this device last had from the cloud */
  base: DawProject;
  /** the song on screen includes work this device kept from an earlier visit that could not be uploaded */
  restored?: boolean;
}

interface Props {
  project: DawProject;
  engine: DawEngine;
  /** persist an edit (debounced by the studio) */
  onSave: (p: DawProject) => void;
  /**
   * @param saved with a live session: resolves true once everything is uploaded
   * @param away a locked song closed itself because the studio was in the background for a long time
   */
  onExit: (saved?: Promise<boolean>, away?: boolean) => void;
  userId: string;
  userEmail: string;
  onSignOut: () => void;
  presets: PresetsApi;
  /** the name other people see in a shared song */
  myName: string;
  /** set (once) when this song goes live */
  collab: CollabLink | null;
  /** owner: put the song in the cloud and go live; false when that isn't possible right now */
  onGoLive: () => Promise<boolean>;
  /** the cloud version this device is now level with */
  onSynced: (version: number) => void;
  /** work that could not be uploaded yet (null: all uploaded) */
  onPending: (work: PendingWork | null) => void;
  onLeave: () => Promise<void>;
  onKeepCopy: (p: DawProject) => void;
  /** the song is locked (1.111.0): what its recordings are sealed with. Never changes while the song is open. */
  seal: { key: Uint8Array; tag: string } | null;
  /** said once when the song opens */
  hello?: string | null;
  /** the song as it goes into a file: for a locked one, its sealed record */
  toPack: (p: DawProject) => Promise<DawProject>;
  /** open the sheet that locks the song, or changes its lock. Null for someone else's song. */
  onLock: (() => void) | null;
}

/** One undo step: the song right before and right after it. */
interface Step {
  before: DawProject;
  after: DawProject;
}

type PanelSize = "min" | "half" | "full";

interface MidiTake {
  kind: "midi";
  trackId: string;
  startStep: number;
  notes: { pitch: number; start: number; length: number; vel: number }[];
  open: Map<number, { start: number; vel: number }>;
}
interface AudioTake {
  kind: "audio";
  trackId: string;
  startStep: number;
  /** going round a loop: how long one round is, in seconds, and the loop and tempo it was measured with */
  round: { sec: number; key: string } | null;
}
const roundKey = (p: DawProject) => `${p.loop.on}:${p.loop.start}:${p.loop.end}:${p.bpm}`;

/** how long a locked song stays open while the studio is in the background */
const LOCKED_AWAY_MS = 15 * 60_000;

const TABS: { id: PanelTab; label: string }[] = [
  { id: "instrument", label: "Instrument" },
  // AutoPitch works on recorded takes, so its tab is only there on a voice or audio track.
  { id: "tune", label: "AutoPitch" },
  { id: "editor", label: "Editor" },
  { id: "fx", label: "Effects" },
  { id: "mixer", label: "Mixer" },
  { id: "loops", label: "Loops" },
  { id: "chop", label: "Chop" },
  { id: "lyrics", label: "Lyrics" },
];

// Computer-keyboard playing: the home row is the white keys, the row above the black keys.
const TYPE_KEYS: Record<string, number> = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16 };
const TYPE_DRUMS: Record<string, number> = {
  a: pitchForDrum("kick"), s: pitchForDrum("snare"), d: pitchForDrum("clap"), f: pitchForDrum("hat"),
  g: pitchForDrum("ohat"), h: pitchForDrum("rim"), j: pitchForDrum("tomL"), k: pitchForDrum("crash"),
  w: pitchForDrum("kick2"), e: pitchForDrum("snare2"), t: pitchForDrum("snap"), y: pitchForDrum("shaker"),
  u: pitchForDrum("tomM"), o: pitchForDrum("tomH"), p: pitchForDrum("ride"), l: pitchForDrum("perc"),
};

function findRegion(p: DawProject, regionId: string): { track: DawTrack; region: DawRegion } | null {
  for (const track of p.tracks) {
    const region = track.regions.find((r) => r.id === regionId);
    if (region) return { track, region };
  }
  return null;
}

export default function DawStudio({ project: initial, engine, onSave, onExit, userId, userEmail, onSignOut, presets, myName, collab, onGoLive, onSynced, onPending, onLeave, onKeepCopy, seal, hello, toPack, onLock }: Props) {
  const [clips] = useState(() => clipShelf(seal));
  const [project, setProject] = useState<DawProject>(initial);
  const projectRef = useRef(project);
  const hist = useRef<{ past: Step[]; future: Step[]; key: string; at: number }>({ past: [], future: [], key: "", at: 0 });
  const sessionRef = useRef<CollabSession<DawProject> | null>(null);
  const [collabState, setCollabState] = useState<CollabState>("live");
  const [peers, setPeers] = useState<Peer[]>([]);
  /** collaborators on the song, as the live session's last heartbeat counted them */
  const [memberCount, setMemberCount] = useState(0);
  const peersRef = useRef<Peer[]>([]);
  /** the session has reported once: who was already in the song when I opened it is not news, who arrives after is */
  const peersKnown = useRef(false);
  /** when each person was last seen in the song: someone whose connection blinked is not announced again */
  const peerSeen = useRef(new Map<string, number>());
  const mounted = useRef(true);
  const clipsLoading = useRef(new Set<string>());
  const outside = useRef({ onSave, onSynced, onPending, myName });
  outside.current = { onSave, onSynced, onPending, myName };
  const [, setHistTick] = useState(0);
  const [selTrackId, setSelTrackId] = useState<string | null>(initial.tracks[0]?.id ?? null);
  const [selRegionIds, setSelRegionIds] = useState<string[]>([]);
  const [tab, setTab] = useState<PanelTab>(initial.tracks.length ? "instrument" : "loops");
  // a song is open: the frame lifts its sky above Nexus-wide decorations and stills the stars
  useStudioOpen();
  const [panelSize, setPanelSize] = useState<PanelSize>("half");
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [takeInfo, setTakeInfo] = useState<Studio["take"]>(null);
  const [dialog, setDialog] = useState<DialogId | null>(null);
  const [settings, setSettingsState] = useState<DawSettings>(() => loadSettings());
  const [buffersVersion, setBuffersVersion] = useState(0);
  /** recordings that are neither on this device nor in the account */
  const [absent, setAbsent] = useState<ReadonlySet<string>>(() => new Set());
  const [tuneTick, setTuneTick] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: "info" | "error" }[]>([]);
  const [isTouch] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches);
  const takeRef = useRef<MidiTake | AudioTake | null>(null);
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);
  const clipboard = useRef<{ trackId: string; kind: TrackKind; region: DawRegion }[]>([]);
  const keyScope = useRef<((e: KeyboardEvent) => boolean) | null>(null);
  const typingOctave = useRef(0);
  const heldKeys = useRef(new Map<string, { trackId: string; pitch: number }>());
  const toastSeq = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const selTrack = project.tracks.find((t) => t.id === selTrackId) ?? null;
  // The tabs follow the selected track: AutoPitch is there for voice and audio tracks only.
  const tabs = useMemo(() => TABS.filter((t) => t.id !== "tune" || selTrack?.kind === "audio"), [selTrack?.kind]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  // Left on AutoPitch when another kind of track is picked, the panel shows that track's effects.
  const shownTab: PanelTab = tab === "tune" && selTrack?.kind !== "audio" ? "fx" : tab;

  // Which way the panel arrives when the open tab changes (Slide and Spring bring it in from the side you
  // are heading to), worked out as the tab changes so the new panel is already marked when it appears.
  const lastTab = useRef<PanelTab>(shownTab);
  const tabDir = useRef<"fwd" | "back" | "none">("none");
  if (lastTab.current !== shownTab) {
    tabDir.current = tabDirection(tabs.map((t) => t.id), lastTab.current, shownTab);
    lastTab.current = shownTab;
  }

  // The line under the open tab is one line that travels from tab to tab. It is put where the open tab
  // is after every change that can move it (another tab, the panel closing, a tab appearing, a new
  // width), and the row is scrolled so the open tab is in view.
  const { look } = useDawLook();
  const tabsRow = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState({ x: 0, w: 0, on: false });
  useLayoutEffect(() => {
    const row = tabsRow.current;
    if (!row) return;
    const place = () => {
      const open = row.querySelector<HTMLElement>(".dw-tab.is-on");
      if (!open) {
        setInk((prev) => (prev.on ? { ...prev, on: false } : prev));
        return;
      }
      const next = tabInk(open.offsetLeft, open.offsetWidth);
      setInk((prev) => (prev.on && Math.abs(prev.x - next.x) < 0.5 && Math.abs(prev.w - next.w) < 0.5 ? prev : { ...next, on: true }));
      const left = scrollIntoRow(row.scrollLeft, row.clientWidth, open.offsetLeft, open.offsetWidth);
      if (Math.abs(left - row.scrollLeft) > 1) row.scrollTo({ left, behavior: look.motion === "none" ? "auto" : "smooth" });
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    watch.observe(row);
    return () => watch.disconnect();
  }, [shownTab, panelSize, tabs.length, look.motion]);
  const selRegion = selRegionIds.length === 1 ? (findRegion(project, selRegionIds[0])?.region ?? null) : null;

  // -- persistence ---------------------------------------------------------

  const flushSave = useCallback(() => {
    if (saveTimer.current !== null) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (dirty.current) {
      dirty.current = false;
      onSave(projectRef.current);
    }
  }, [onSave]);

  const queueSave = useCallback(() => {
    dirty.current = true;
    if (saveTimer.current !== null) clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flushSave, 450);
  }, [flushSave]);

  const apply = useCallback(
    (next: DawProject) => {
      projectRef.current = next;
      setProject(next);
      engine.setProject(next);
      queueSave();
      sessionRef.current?.poke(); // working together: the others get it in a moment
    },
    [engine, queueSave],
  );

  const update = useCallback(
    (fn: (p: DawProject) => DawProject, coalesce = "") => {
      const prev = projectRef.current;
      const changed = fn(prev);
      if (changed === prev) return;
      const h = hist.current;
      const now = performance.now();
      const applied = { ...changed, updatedAt: Date.now() };
      const top = h.past[h.past.length - 1];
      if (coalesce && h.key === coalesce && now - h.at < 1200 && top) {
        // Someone else's change landed in the middle of this gesture: keep it out of my undo step.
        if (prev !== top.after) top.before = undoMerge(prev, top.after, top.before);
        top.after = applied;
      } else {
        h.past.push({ before: prev, after: applied });
        if (h.past.length > 150) h.past.shift();
      }
      h.future = [];
      h.key = coalesce;
      h.at = now;
      apply(applied);
      setHistTick((n) => n + 1);
    },
    [apply],
  );

  const updateTrack = useCallback(
    (trackId: string, fn: (t: DawTrack) => DawTrack, coalesce?: string) => {
      update((p) => {
        let touched = false;
        const tracks = p.tracks.map((t) => {
          if (t.id !== trackId) return t;
          const next = fn(t);
          if (next !== t) touched = true;
          return next;
        });
        return touched ? { ...p, tracks } : p;
      }, coalesce);
    },
    [update],
  );

  const updateRegion = useCallback(
    (trackId: string, regionId: string, fn: (r: DawRegion) => DawRegion, coalesce?: string) => {
      updateTrack(
        trackId,
        (t) => {
          let touched = false;
          const regions = t.regions.map((r) => {
            if (r.id !== regionId) return r;
            const next = fn(r);
            if (next !== r) touched = true;
            return next;
          });
          return touched ? { ...t, regions } : t;
        },
        coalesce,
      );
    },
    [updateTrack],
  );

  // Undo takes MY step back on top of whatever the song is now, so it never
  // undoes what a collaborator did in the meantime (alone, it is the classic undo).
  const undo = useCallback(() => {
    const h = hist.current;
    const step = h.past.pop();
    if (!step) return;
    h.future.push(step);
    h.key = "";
    apply(undoMerge(projectRef.current, step.after, step.before));
    setHistTick((n) => n + 1);
  }, [apply]);

  const redo = useCallback(() => {
    const h = hist.current;
    const step = h.future.pop();
    if (!step) return;
    h.past.push(step);
    h.key = "";
    apply(undoMerge(projectRef.current, step.before, step.after));
    setHistTick((n) => n + 1);
  }, [apply]);

  const setSettings = useCallback((patch: Partial<DawSettings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const notify = useCallback((text: string, kind: "info" | "error" = "info") => {
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, text, kind }]);
    // long enough to read it
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), Math.max(kind === "error" ? 5200 : 2600, text.length * 60));
  }, []);

  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const finishRef = useRef<() => void>(() => undefined);
  const saidHello = useRef(false);
  useEffect(() => {
    if (!hello || saidHello.current) return;
    saidHello.current = true;
    notifyRef.current(hello);
  }, [hello]);

  // -- hear myself ---------------------------------------------------------

  const hear = useHear({ engine, project, selTrack, recordingOn: takeInfo?.kind === "audio" ? takeInfo.trackId : null, settings, setSettings, notify, ask: () => setDialog("hear") });
  const hearRef = useRef(hear);
  hearRef.current = hear;

  // -- engine wiring -------------------------------------------------------

  useEffect(() => {
    engine.setProject(projectRef.current);
    engine.setPosition(0);
    engine.onAutoStop = () => setPlaying(false);
    engine.onInputLost = () => {
      hearRef.current.lost();
      const recorded = takeRef.current?.kind === "audio";
      if (recorded) finishRef.current(); // what was sung so far is kept
      notifyRef.current(recorded ? "The microphone was disconnected. Your take is kept up to there." : "The microphone was disconnected, so Hear myself is off.", "error");
    };
    mounted.current = true;
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        flushSave();
        sessionRef.current?.poke(0); // don't sit on unsent changes while the app is in the background
      } else {
        void sessionRef.current?.sync(); // back: hear what the others did meanwhile
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushSave);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushSave);
      engine.onAutoStop = null;
      engine.onInputLost = null;
      engine.stop();
      engine.allNotesOff();
      engine.stopPreview();
      engine.closeInput();
      flushSave();
    };
  }, [engine, flushSave]);

  // Decode a song's recordings: device storage first, then the cloud copy (the owner's folder for a shared song).
  const clipFolder = collab?.ownerId ?? userId;
  const loadClips = useCallback(
    async (p: DawProject): Promise<number> => {
      let missing = 0;
      for (const id of projectClipIds(p)) {
        if (!mounted.current) return 0;
        if (engine.buffers.has(id) || clipsLoading.current.has(id)) continue;
        clipsLoading.current.add(id);
        try {
          let blob = await clips.get(id);
          if (!blob) {
            const theirs = await fetchCloudClip(clipFolder, id);
            if (theirs) void putClipBlob(id, theirs).catch(() => undefined); // kept as it came: a sealed one stays sealed
            blob = await clips.open(id, theirs);
          }
          if (!blob) {
            missing += 1;
            if (mounted.current) setAbsent((s) => new Set(s).add(id));
            continue;
          }
          await engine.loadClip(id, blob);
          if (mounted.current) {
            setBuffersVersion((n) => n + 1);
            setAbsent((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : s));
          }
        } catch {
          missing += 1;
          if (mounted.current) setAbsent((s) => new Set(s).add(id));
        } finally {
          clipsLoading.current.delete(id);
        }
      }
      return missing;
    },
    [clipFolder, clips, engine],
  );

  useEffect(() => {
    let cancelled = false;
    void loadClips(initial).then((missing) => {
      if (!cancelled && missing > 0) {
        notify(`${missing} recording${missing === 1 ? " is" : "s are"} not on this device, so ${missing === 1 ? "it" : "they"} will stay silent.`, "error");
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  // -- working together ----------------------------------------------------

  /** Show a document that came from the cloud: their changes merged with mine. Not an undo step, and not sent back. */
  const applyRemote = useCallback(
    (next: DawProject) => {
      if (next === projectRef.current) return;
      projectRef.current = next;
      outside.current.onSave(next); // the device's own copy stays level (the session already did the upload)
      if (!mounted.current) return;
      setProject(next);
      engine.setProject(next);
      const regions = new Set(next.tracks.flatMap((t) => t.regions.map((r) => r.id)));
      setSelRegionIds((ids) => (ids.every((id) => regions.has(id)) ? ids : ids.filter((id) => regions.has(id))));
      setSelTrackId((id) => (id && next.tracks.some((t) => t.id === id) ? id : (next.tracks[0]?.id ?? null)));
      void loadClips(next); // takes a collaborator just recorded
    },
    [engine, loadClips],
  );
  const applyRemoteRef = useRef(applyRemote);
  applyRemoteRef.current = applyRemote;

  useEffect(() => {
    if (!collab) return;
    const samePeers = (a: Peer[], b: Peer[]) => a.length === b.length && a.every((p, i) => p.userId === b[i].userId && p.name === b[i].name);
    const host: CollabHost<DawProject> = {
      getLocal: () => projectRef.current,
      applyRemote: (doc) => applyRemoteRef.current(doc),
      onPeers: (next, members) => {
        if (!mounted.current) return;
        const prev = peersRef.current;
        const at = Date.now();
        if (!samePeers(prev, next)) {
          // Someone came in (by code, link or from their shared list): say so, so whoever read a code out knows it
          // worked. Not for someone who was here a minute ago: a phone that dozed off and woke is not an arrival.
          if (peersKnown.current) for (const p of next) if (!prev.some((q) => q.userId === p.userId) && at - (peerSeen.current.get(p.userId) ?? 0) > 60_000) notifyRef.current(`${p.name} is in the song`);
          peersRef.current = next;
          setPeers(next);
        }
        for (const p of next) peerSeen.current.set(p.userId, at);
        peersKnown.current = true;
        setMemberCount((n) => (n === members ? n : members));
      },
      onState: (state) => {
        if (mounted.current) setCollabState(state);
      },
      onSynced: (version) => outside.current.onSynced(version),
      onPending: (work) => outside.current.onPending(work),
      merge: merge3,
      same: sameSong,
      stamp: (doc, ms) => ({ ...doc, updatedAt: ms }),
      now: () => Date.now(),
    };
    const session = new CollabSession(collabCloud(collab.ownerId, initial.id, () => outside.current.myName, collab.role === "owner"), host, collab.base, 2000);
    if (collab.restored) session.markStashed();
    sessionRef.current = session;
    peersRef.current = [];
    peersKnown.current = false;
    peerSeen.current = new Map();
    session.start();
    return () => {
      if (sessionRef.current === session) sessionRef.current = null;
      void session.stop();
    };
  }, [collab, initial.id]);

  useEffect(() => {
    if (collab?.restored) notify("Changes you made last time couldn't be uploaded then. They are back in the song now.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (collabState !== "gone" || !collab) return;
    notify(collab.role === "owner" ? "This song was deleted on another device. Changes are no longer saved to the cloud." : "This song was deleted or is no longer shared with you. Use Keep a copy in the sharing sheet to hold on to it.", "error");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collabState]);

  // -- selection -----------------------------------------------------------

  const select = useCallback((trackId: string | null, regionIds: string[] = []) => {
    setSelTrackId(trackId);
    setSelRegionIds(regionIds);
  }, []);

  const openTab = useCallback((next: PanelTab) => {
    setTab(next);
    setPanelSize((s) => (s === "min" ? "half" : s));
  }, []);

  // -- transport -----------------------------------------------------------

  const stopTransport = useCallback(() => {
    engine.stop();
    setPlaying(false);
  }, [engine]);

  const togglePlay = useCallback(() => {
    if (takeRef.current) return; // recording has its own stop
    if (engine.playing) {
      stopTransport();
    } else {
      engine.start();
      setPlaying(true);
    }
  }, [engine, stopTransport]);

  const seek = useCallback(
    (step: number) => {
      if (takeRef.current) return;
      engine.setPosition(Math.max(0, step));
    },
    [engine],
  );

  const finishRecording = useCallback(() => {
    const take = takeRef.current;
    takeRef.current = null;
    setRecording(false);
    setTakeInfo(null);
    if (!take) return;
    const endStep = engine.positionSteps();
    if (take.kind === "audio") {
      // The loop or the tempo was changed on the way round: then the rounds aren't equal, and it is one long take.
      const round = take.round && take.round.key === roundKey(projectRef.current) ? take.round.sec : null;
      const rec = engine.endCapture(round ? (heard) => goesIn(heard, round).seconds : undefined);
      engine.releaseInput();
      stopTransport();
      if (!rec) {
        notify("Nothing was recorded. Check the microphone and try again.", "error");
        return;
      }
      const clipId = uid("clp");
      void clips.put(clipId, rec.wav).catch(() => notify("This take couldn't be stored on the device. Export it before you close the studio.", "error"));
      engine.setClip(clipId, rec.buffer);
      const track = projectRef.current.tracks.find((t) => t.id === take.trackId);
      const n = (track?.regions.length ?? 0) + 1;
      const goes = round ? goesIn(rec.heardSec, round) : null;
      let region = createAudioRegion(take.startStep, clipId, rec.durationSec, `Take ${n}`);
      if (round && goes && goes.whole > 0) {
        // Several goes in one recording. The last whole one plays; the others are a tap away in the editor.
        region = { ...region, dur: Math.min(round, rec.durationSec), fadeIn: 0.004, fadeOut: 0.004 };
        if (goes.count > 1) region = pickTake({ ...region, takes: { at: Array.from({ length: goes.count }, (_, i) => i * round), on: 0 } }, goes.whole - 1);
      }
      let home = take.trackId;
      update((p) => {
        if (p.tracks.some((t) => t.id === take.trackId)) return fitLength({ ...p, tracks: p.tracks.map((t) => (t.id === take.trackId ? { ...t, regions: [...t.regions, region] } : t)) });
        // The track was removed by someone else while this take was being recorded: the take gets a track of its own.
        const spare = createTrack("audio", p.tracks.length, "Take");
        spare.regions = [region];
        home = spare.id;
        return fitLength({ ...p, tracks: [...p.tracks, spare] });
      });
      setBuffersVersion((v) => v + 1);
      select(home, [region.id]);
      if (region.takes) {
        openTab("editor");
        notify(`${region.takes.at.length} takes. Pick the best one in the editor.`);
      }
      if (home !== take.trackId) notify("The track you were recording on was removed meanwhile. Your take is on a new track.");
      return;
    }
    // played notes
    for (const [pitch, o] of take.open) take.notes.push({ pitch, start: o.start, length: Math.max(0.25, endStep - o.start), vel: o.vel });
    stopTransport();
    engine.allNotesOff();
    if (take.notes.length === 0) return;
    const p0 = projectRef.current;
    const bar = stepsPerBar(p0);
    const grid = gridSteps(settingsRef.current.recQuantize as GridId, bar);
    const played = take.notes.map((n) => ({ ...n, start: grid > 0 ? snapStep(n.start, grid) : n.start }));
    const first = Math.min(...played.map((n) => n.start));
    const last = Math.max(...played.map((n) => n.start + n.length));
    let newId = "";
    // notes need the instrument they were played on: when someone removed that track meanwhile, they have nowhere to go
    if (!p0.tracks.some((t) => t.id === take.trackId)) {
      notify("The track you were recording on was removed meanwhile, so those notes were not kept.", "error");
      return;
    }
    update((p) => {
      const track = p.tracks.find((t) => t.id === take.trackId);
      if (!track) return p;
      const host = track.regions.find((r): r is MidiRegion => r.type === "midi" && r.start <= first + 0.01 && r.start + r.length > first + 0.01);
      let regions: DawRegion[];
      if (host) {
        // overdub: fold the performance into the pattern that is already there
        const flat = unrollMidi(host);
        const end = Math.max(flat.start + flat.length, Math.ceil((last - 0.01) / bar) * bar);
        const added = played.map((n) => createNote(n.pitch, n.start - flat.start, n.length, n.vel));
        const merged: MidiRegion = { ...flat, length: end - flat.start, loopLength: end - flat.start, notes: dedupeNotes([...flat.notes, ...added]) };
        newId = merged.id;
        regions = track.regions.map((r) => (r.id === host.id ? merged : r));
      } else {
        const start = floorStep(first, bar);
        const end = Math.max(start + bar, Math.ceil((last - 0.01) / bar) * bar);
        const region = createMidiRegion(
          start,
          end - start,
          `Take ${track.regions.length + 1}`,
          played.map((n) => createNote(n.pitch, n.start - start, n.length, n.vel)),
        );
        newId = region.id;
        regions = [...track.regions, region];
      }
      return fitLength({ ...p, tracks: p.tracks.map((t) => (t.id === track.id ? { ...t, regions } : t)) });
    });
    if (newId) select(take.trackId, [newId]);
  }, [engine, notify, select, stopTransport, update]);

  finishRef.current = finishRecording;

  const toggleRecord = useCallback(async () => {
    if (takeRef.current) {
      finishRecording();
      return;
    }
    const p = projectRef.current;
    const track = p.tracks.find((t) => t.id === selTrackId);
    if (!track) {
      setDialog("add");
      return;
    }
    setRecError(null);
    engine.ensure();
    const wasPlaying = engine.playing;
    const punch = engine.positionSteps();
    if (track.kind === "audio") {
      try {
        await engine.openInput();
      } catch (err) {
        setRecError(micProblem(err, "press record again"));
        openTab("instrument");
        return;
      }
      const around = settingsRef.current.loopTakes && p.loop.on && p.loop.end - p.loop.start >= 4;
      const from = around ? p.loop.start : punch;
      const round = around ? stepsToSec(p.loop.end - p.loop.start, p.bpm) : null;
      const t0 = engine.start(from, { countIn: p.countIn && !wasPlaying, hold: !around });
      engine.beginCapture(t0 + engine.latencyEstimate() + settingsRef.current.latencyMs / 1000);
      takeRef.current = { kind: "audio", trackId: track.id, startStep: from, round: round ? { sec: round, key: roundKey(p) } : null };
      setTakeInfo({ kind: "audio", trackId: track.id, startStep: from, round });
    } else {
      engine.start(punch, { countIn: p.countIn && !wasPlaying, hold: true });
      takeRef.current = { kind: "midi", trackId: track.id, startStep: punch, notes: [], open: new Map() };
      setTakeInfo({ kind: "midi", trackId: track.id, startStep: punch });
      openTab("instrument");
    }
    setPlaying(true);
    setRecording(true);
  }, [engine, finishRecording, openTab, selTrackId]);

  const playNote = useCallback(
    (trackId: string, pitch: number, on: boolean, velocity = 0.85) => {
      if (on) engine.noteOn(trackId, pitch, velocity);
      else engine.noteOff(trackId, pitch);
      const take = takeRef.current;
      if (!take || take.kind !== "midi" || take.trackId !== trackId || !engine.playing || engine.countInBeats() > 0) return;
      const pos = engine.positionSteps();
      const track = projectRef.current.tracks.find((t) => t.id === trackId);
      if (track?.kind === "drums") {
        if (on) take.notes.push({ pitch, start: pos, length: 1, vel: velocity });
        return;
      }
      if (on) {
        take.open.set(pitch, { start: pos, vel: velocity });
      } else {
        const o = take.open.get(pitch);
        if (o) {
          take.notes.push({ pitch, start: o.start, length: Math.max(0.25, pos - o.start), vel: o.vel });
          take.open.delete(pitch);
        }
      }
    },
    [engine],
  );

  // -- hardware MIDI -------------------------------------------------------

  const [midiOn, setMidiOn] = useState(false);
  const [midiSupported] = useState(() => typeof navigator !== "undefined" && "requestMIDIAccess" in navigator);
  const connectMidi = useCallback(async () => {
    try {
      const access = await navigator.requestMIDIAccess();
      const onMessage = (ev: MIDIMessageEvent) => {
        const d = ev.data;
        const trackId = selRef.current.selTrackId;
        if (!d || d.length < 3 || !trackId) return;
        const cmd = d[0] & 0xf0;
        if (cmd === 0x90 && d[2] > 0) latest.current.playNote(trackId, d[1], true, Math.max(0.1, d[2] / 127));
        else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) latest.current.playNote(trackId, d[1], false);
      };
      const attach = () => {
        access.inputs.forEach((input) => {
          input.onmidimessage = onMessage;
        });
      };
      attach();
      access.onstatechange = attach;
      setMidiOn(true);
      notify(access.inputs.size > 0 ? `MIDI connected: ${access.inputs.size} input${access.inputs.size === 1 ? "" : "s"}` : "MIDI is on. Plug in a keyboard and play.");
    } catch {
      notify("MIDI access was blocked by the browser.", "error");
    }
  }, [notify]);

  // -- tracks --------------------------------------------------------------

  const addTrack = useCallback(
    (kind: TrackKind, opts: AddTrackOptions = {}) => {
      const p = projectRef.current;
      const track = createTrack(kind, p.tracks.length, opts.name);
      const used = new Set(p.tracks.map((t) => t.color));
      track.color = TRACK_COLORS.find((c) => !used.has(c)) ?? track.color;
      if (opts.instrument) track.instrument = opts.instrument;
      const preset = opts.fxPreset ?? starterFxPreset(kind);
      if (preset) track.fx = fxFromPreset(preset);
      update((prev) => ({ ...prev, tracks: [...prev.tracks, track] }));
      select(track.id);
      openTab("instrument");
      return track.id;
    },
    [openTab, select, update],
  );

  const deleteTrack = useCallback(
    (trackId: string) => {
      const p = projectRef.current;
      const idx = p.tracks.findIndex((t) => t.id === trackId);
      if (idx < 0) return;
      update((prev) => ({ ...prev, tracks: prev.tracks.filter((t) => t.id !== trackId) }));
      const next = p.tracks[idx + 1] ?? p.tracks[idx - 1] ?? null;
      select(next ? next.id : null);
    },
    [select, update],
  );

  const duplicateTrack = useCallback(
    (trackId: string) => {
      const p = projectRef.current;
      const src = p.tracks.find((t) => t.id === trackId);
      if (!src) return;
      const copy: DawTrack = { ...src, id: uid("trk"), name: `${src.name} copy`.slice(0, 40), fx: { ...src.fx }, knobs: { ...src.knobs }, solo: false, regions: src.regions.map((r) => cloneRegion(r)) };
      update((prev) => {
        const i = prev.tracks.findIndex((t) => t.id === trackId);
        const tracks = [...prev.tracks];
        tracks.splice(i + 1, 0, copy);
        return { ...prev, tracks };
      });
      select(copy.id);
    },
    [select, update],
  );

  const moveTrack = useCallback(
    (trackId: string, dir: -1 | 1) => {
      update((prev) => {
        const i = prev.tracks.findIndex((t) => t.id === trackId);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= prev.tracks.length) return prev;
        const tracks = [...prev.tracks];
        [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
        return { ...prev, tracks };
      });
    },
    [update],
  );

  // -- regions -------------------------------------------------------------

  const addPattern = useCallback(
    (trackId: string, atStep?: number) => {
      const p = projectRef.current;
      const track = p.tracks.find((t) => t.id === trackId);
      if (!track || track.kind === "audio") return;
      const bar = stepsPerBar(p);
      let start = floorStep(atStep ?? engine.positionSteps(), bar);
      // step past anything already sitting on that bar
      for (let guard = 0; guard < 400; guard++) {
        const clash = track.regions.find((r) => r.start < start + bar - 0.01 && regionEnd(p, r) > start + 0.01);
        if (!clash) break;
        start = Math.ceil((regionEnd(p, clash) - 0.01) / bar) * bar;
      }
      const region = createMidiRegion(start, bar, `Pattern ${track.regions.length + 1}`);
      update((prev) => fitLength({ ...prev, tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, regions: [...t.regions, region] } : t)) }));
      select(trackId, [region.id]);
      openTab("editor");
    },
    [engine, openTab, select, update],
  );

  const importAudio = useCallback(
    async (files: File[], trackId?: string | null) => {
      if (!files.length) return;
      engine.ensure();
      let target = trackId ? (projectRef.current.tracks.find((t) => t.id === trackId && t.kind === "audio")?.id ?? null) : null;
      // A beat brought into a song with nothing in it yet: the song takes over its tempo and key.
      const empty = projectRef.current.tracks.every((t) => !t.regions.length);
      let beat: AudioBuffer | null = null;
      let placed = 0;
      for (const file of files) {
        if (file.size > 200 * 1024 * 1024) {
          notify(`${file.name} is over 200 MB. Bounce a shorter file and try again.`, "error");
          continue;
        }
        let buffer: AudioBuffer;
        try {
          buffer = await engine.decode(await file.arrayBuffer());
        } catch {
          notify(`${file.name} isn't an audio file this browser can read. Try WAV, MP3 or M4A.`, "error");
          continue;
        }
        const clipId = uid("clp");
        engine.setClip(clipId, buffer);
        void clips.put(clipId, file).catch(() => undefined);
        const name = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Audio";
        const at = floorStep(engine.positionSteps(), 1);
        const region = createAudioRegion(at, clipId, buffer.duration, name);
        if (!target || placed > 0) {
          const p = projectRef.current;
          const track = createTrack("audio", p.tracks.length, name);
          const used = new Set(p.tracks.map((t) => t.color));
          track.color = TRACK_COLORS.find((c) => !used.has(c)) ?? track.color;
          track.regions = [region];
          target = track.id;
          update((prev) => fitLength({ ...prev, tracks: [...prev.tracks, track] }));
        } else {
          const id = target;
          update((prev) => fitLength({ ...prev, tracks: prev.tracks.map((t) => (t.id === id ? { ...t, regions: [...t.regions, region] } : t)) }));
        }
        select(target, [region.id]);
        placed += 1;
        if (!beat || buffer.duration > beat.duration) beat = buffer;
      }
      if (placed > 0) setBuffersVersion((v) => v + 1);
      if (!empty || !beat || beat.duration < 8) return;
      const before = projectRef.current;
      const got = await beatSettings(beat);
      const now = projectRef.current;
      // Meanwhile someone may have set the tempo by hand, or started to play something in: then it stays theirs.
      if (!got || !mounted.current || now.bpm !== before.bpm || now.root !== before.root || now.scale !== before.scale || now.tracks.some((t) => t.regions.some((r) => r.type === "midi"))) return;
      update((prev) => fitLength({ ...prev, ...got.set }));
      notify(`The song is set to ${got.line}, as the recording sounds. Undo puts it back.`);
    },
    [engine, notify, select, update],
  );

  const addTakes = useCallback(
    (takes: MadeTake[]) => {
      if (!takes.length) return;
      engine.ensure();
      const made = takes.map((take) => {
        const clipId = uid("clp");
        const buffer = engine.makeBuffer([take.samples], take.sampleRate);
        engine.setClip(clipId, buffer);
        void clips.put(clipId, new Blob([encodeWav([take.samples], take.sampleRate, 24) as BlobPart], { type: "audio/wav" })).catch(() => notify("That sound couldn't be stored on the device.", "error"));
        return { take, clipId, seconds: buffer.duration };
      });
      update((p) => {
        const used = new Set(p.tracks.map((t) => t.color));
        const tracks = [...p.tracks];
        let below = tracks.findIndex((t) => t.id === takes[0].like);
        for (const { take, clipId, seconds } of made) {
          const like = p.tracks.find((t) => t.id === take.like);
          const track = createTrack("audio", tracks.length, take.track.slice(0, 40));
          track.color = TRACK_COLORS.find((c) => !used.has(c)) ?? track.color;
          used.add(track.color);
          if (like) track.fx = { ...like.fx, tuneOn: false }; // it was sung in tune already
          track.pan = take.pan;
          track.volume = Math.min(1, (like?.volume ?? 0.8) * take.level * 1.25);
          const region = createAudioRegion(take.region.start, clipId, seconds, take.name);
          track.regions = [{ ...region, gain: take.region.gain, fadeIn: take.region.fadeIn, fadeOut: take.region.fadeOut, transpose: take.region.transpose, reverse: take.region.reverse }];
          tracks.splice(++below, 0, track);
        }
        return fitLength({ ...p, tracks });
      });
      setBuffersVersion((v) => v + 1);
    },
    [clips, engine, notify, update],
  );

  const swapSound = useCallback(
    (clipId: string, channels: Float32Array[], sampleRate: number, scale = 1) => {
      const id = uid("clp");
      const srcDur = channels[0].length / sampleRate;
      const moved = (r: AudioRegion): AudioRegion => {
        if (scale === 1) return { ...r, clipId: id };
        const offset = Math.min(r.offset * scale, Math.max(0, srcDur - 0.05));
        return { ...r, clipId: id, srcDur, offset, dur: Math.min(r.dur * scale, srcDur - offset), ...(r.takes ? { takes: { ...r.takes, at: r.takes.at.map((t) => t * scale) } } : {}) };
      };
      engine.setClip(id, engine.makeBuffer(channels, sampleRate));
      void clips.put(id, new Blob([encodeWav(channels, sampleRate, 24) as BlobPart], { type: "audio/wav" })).catch(() => notify("That sound couldn't be stored on the device.", "error"));
      update((p) => fitLength({ ...p, tracks: p.tracks.map((t) => (t.regions.some((r) => r.type === "audio" && r.clipId === clipId) ? { ...t, regions: t.regions.map((r) => (r.type === "audio" && r.clipId === clipId ? moved(r) : r)) } : t)) }));
      setBuffersVersion((v) => v + 1);
    },
    [clips, engine, notify, update],
  );

  const addLoop = useCallback(
    (loopId: string) => {
      const def = getLoop(loopId);
      if (!def) return;
      const p = projectRef.current;
      const bar = stepsPerBar(p);
      const at = floorStep(engine.positionSteps(), bar);
      const selected = p.tracks.find((t) => t.id === selTrackId);
      const host = selected && loopFitsTrack(def, selected) ? selected : p.tracks.find((t) => loopFitsTrack(def, t));
      const region = loopRegion(def, p, at);
      if (host) {
        // never stack on top of what is already playing there
        const clash = host.regions.find((r) => r.start < at + regionLength(p, region) - 0.01 && regionEnd(p, r) > at + 0.01);
        if (clash) region.start = Math.ceil((Math.max(...host.regions.map((r) => regionEnd(p, r))) - 0.01) / bar) * bar;
        update((prev) => fitLength({ ...prev, tracks: prev.tracks.map((t) => (t.id === host.id ? { ...t, regions: [...t.regions, region] } : t)) }));
        select(host.id, [region.id]);
      } else {
        const track = loopTrack(def, p.tracks.length);
        const used = new Set(p.tracks.map((t) => t.color));
        track.color = TRACK_COLORS.find((c) => !used.has(c)) ?? track.color;
        track.regions = [region];
        update((prev) => fitLength({ ...prev, tracks: [...prev.tracks, track] }));
        select(track.id, [region.id]);
      }
      notify(`Added “${def.name}” at bar ${Math.floor(region.start / bar) + 1}`);
    },
    [engine, notify, selTrackId, select, update],
  );

  const splitSelected = useCallback(() => {
    const at = engine.positionSteps();
    const ids = new Set(selRegionIds);
    const made: string[] = [];
    update((p) => {
      let touched = false;
      const tracks = p.tracks.map((t) => {
        if (!t.regions.some((r) => ids.has(r.id))) return t;
        const regions: DawRegion[] = [];
        for (const r of t.regions) {
          const cut = ids.has(r.id) ? splitRegion(p, r, at) : null;
          if (cut) {
            touched = true;
            regions.push(cut[0], cut[1]);
            made.push(cut[1].id);
          } else {
            regions.push(r);
          }
        }
        return { ...t, regions };
      });
      return touched ? { ...p, tracks } : p;
    });
    if (made.length === 0) notify("Move the playhead inside the selected region, then split.");
    else setSelRegionIds(made);
  }, [engine, notify, selRegionIds, update]);

  const duplicateSelected = useCallback(() => {
    const ids = new Set(selRegionIds);
    if (ids.size === 0) return;
    const made: string[] = [];
    update((p) => {
      const tracks = p.tracks.map((t) => {
        const picked = t.regions.filter((r) => ids.has(r.id));
        if (picked.length === 0) return t;
        const copies = picked.map((r) => {
          const c = cloneRegion(r, { start: regionEnd(p, r) } as Partial<DawRegion>);
          made.push(c.id);
          return c;
        });
        return { ...t, regions: [...t.regions, ...copies] };
      });
      return fitLength({ ...p, tracks });
    });
    setSelRegionIds(made);
  }, [selRegionIds, update]);

  const deleteSelected = useCallback(() => {
    const ids = new Set(selRegionIds);
    if (ids.size === 0) return;
    update((p) => ({ ...p, tracks: p.tracks.map((t) => (t.regions.some((r) => ids.has(r.id)) ? { ...t, regions: t.regions.filter((r) => !ids.has(r.id)) } : t)) }));
    setSelRegionIds([]);
  }, [selRegionIds, update]);

  const copySelected = useCallback(() => {
    const p = projectRef.current;
    const out: { trackId: string; kind: TrackKind; region: DawRegion }[] = [];
    for (const id of selRegionIds) {
      const hit = findRegion(p, id);
      if (hit) out.push({ trackId: hit.track.id, kind: hit.track.kind, region: hit.region });
    }
    if (out.length) clipboard.current = out;
    return out.length;
  }, [selRegionIds]);

  const paste = useCallback(() => {
    const items = clipboard.current;
    if (!items.length) return;
    const p = projectRef.current;
    const at = floorStep(engine.positionSteps(), gridSteps(settingsRef.current.grid as GridId, stepsPerBar(p)) || 1);
    const base = Math.min(...items.map((i) => i.region.start));
    const made: string[] = [];
    let lastTrack = "";
    update((prev) => {
      let tracks = prev.tracks;
      for (const item of items) {
        const sel = prev.tracks.find((t) => t.id === selTrackId);
        const dest = sel && sel.kind === item.kind && items.length === 1 ? sel : (prev.tracks.find((t) => t.id === item.trackId) ?? prev.tracks.find((t) => t.kind === item.kind));
        if (!dest) continue;
        const copy = cloneRegion(item.region, { start: at + (item.region.start - base) } as Partial<DawRegion>);
        made.push(copy.id);
        lastTrack = dest.id;
        tracks = tracks.map((t) => (t.id === dest.id ? { ...t, regions: [...t.regions, copy] } : t));
      }
      return made.length ? fitLength({ ...prev, tracks }) : prev;
    });
    if (made.length) select(lastTrack, made);
  }, [engine, selTrackId, select, update]);

  // -- keyboard ------------------------------------------------------------

  const latest = useRef({ togglePlay, toggleRecord, undo, redo, seek, splitSelected, duplicateSelected, deleteSelected, copySelected, paste, playNote, flushSave, notify, update, updateTrack });
  latest.current = { togglePlay, toggleRecord, undo, redo, seek, splitSelected, duplicateSelected, deleteSelected, copySelected, paste, playNote, flushSave, notify, update, updateTrack };
  const selRef = useRef({ selTrackId, selRegionIds, dialog });
  selRef.current = { selTrackId, selRegionIds, dialog };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const L = latest.current;
      const S = selRef.current;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (S.dialog) {
        if (key === "Escape") setDialog(null);
        return;
      }
      if (mod) {
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) L.redo();
          else L.undo();
        } else if (key === "y") {
          e.preventDefault();
          L.redo();
        } else if (key === "d") {
          e.preventDefault();
          L.duplicateSelected();
        } else if (key === "c") {
          if (L.copySelected()) e.preventDefault();
        } else if (key === "x") {
          if (L.copySelected()) {
            e.preventDefault();
            L.deleteSelected();
          }
        } else if (key === "v") {
          e.preventDefault();
          L.paste();
        } else if (key === "s") {
          e.preventDefault();
          L.flushSave();
          L.notify("Saved");
        } else if (key === "e") {
          e.preventDefault();
          setDialog("export");
        }
        return;
      }
      if (e.altKey) return;
      if (keyScope.current && keyScope.current(e)) return;
      const p = projectRef.current;
      const track = p.tracks.find((t) => t.id === S.selTrackId);
      // musical typing
      if (settingsRef.current.typing && track && track.kind !== "audio") {
        if (key === "z" || key === "x") {
          typingOctave.current = Math.min(3, Math.max(-3, typingOctave.current + (key === "x" ? 1 : -1)));
          L.notify(`Keyboard octave ${typingOctave.current >= 0 ? "+" : ""}${typingOctave.current}`);
          e.preventDefault();
          return;
        }
        const pitch = track.kind === "drums" ? TYPE_DRUMS[key] : TYPE_KEYS[key] !== undefined ? 60 + typingOctave.current * 12 + TYPE_KEYS[key] : undefined;
        if (pitch !== undefined) {
          e.preventDefault();
          if (e.repeat || heldKeys.current.has(key)) return;
          heldKeys.current.set(key, { trackId: track.id, pitch });
          L.playNote(track.id, pitch, true, 0.85);
          return;
        }
      }
      const bar = stepsPerBar(p);
      switch (key) {
        case " ":
          e.preventDefault();
          if (takeRef.current) void L.toggleRecord();
          else L.togglePlay();
          break;
        case "Enter":
          e.preventDefault();
          L.seek(0);
          break;
        case "Home":
          L.seek(0);
          break;
        case "r":
          void L.toggleRecord();
          break;
        case "c":
        case "l":
          L.update((prev) => ({ ...prev, loop: { ...prev.loop, on: !prev.loop.on } }));
          break;
        case "k":
          L.update((prev) => ({ ...prev, metronome: !prev.metronome }));
          break;
        case "h":
          if (!e.repeat && hearRef.current.trackId) hearRef.current.toggle();
          break;
        case "a":
          if (track) L.updateTrack(track.id, (t) => ({ ...t, autoLane: t.autoLane ? "" : "volume" }));
          break;
        case "m":
          if (track) L.updateTrack(track.id, (t) => ({ ...t, mute: !t.mute }));
          break;
        case "s":
          if (e.shiftKey) {
            if (track) L.updateTrack(track.id, (t) => ({ ...t, solo: !t.solo }));
          } else {
            L.splitSelected();
          }
          break;
        case "Delete":
        case "Backspace":
          if (S.selRegionIds.length) {
            e.preventDefault();
            L.deleteSelected();
          }
          break;
        case "ArrowLeft":
        case "ArrowRight": {
          e.preventDefault();
          const g = gridSteps(settingsRef.current.grid as GridId, bar) || 1;
          const pos = snapStep(engine.positionSteps(), g) + (key === "ArrowRight" ? g : -g);
          L.seek(Math.max(0, pos));
          break;
        }
        case "=":
        case "+":
          setSettings({ zoom: Math.min(48, settingsRef.current.zoom * 1.25) });
          break;
        case "-":
        case "_":
          setSettings({ zoom: Math.max(2.5, settingsRef.current.zoom / 1.25) });
          break;
        case "?":
          setDialog("keys");
          break;
        case "Escape":
          setSelRegionIds([]);
          break;
        case "1":
        case "2":
        case "3":
        case "4":
        case "5":
        case "6":
        case "7": {
          const next = tabsRef.current[Number(key) - 1];
          if (!next) break;
          setTab(next.id);
          setPanelSize((s) => (s === "min" ? "half" : s));
          break;
        }
        default:
          break;
      }
    };
    const up = (e: KeyboardEvent) => {
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const held = heldKeys.current.get(key);
      if (held) {
        heldKeys.current.delete(key);
        latest.current.playNote(held.trackId, held.pitch, false);
      }
    };
    const blur = () => {
      for (const held of heldKeys.current.values()) latest.current.playNote(held.trackId, held.pitch, false);
      heldKeys.current.clear();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [engine, setSettings]);

  // -- assembled handle ----------------------------------------------------

  // AutoPitch: whenever a track's tuning, the song's key or the takes change, tune what is missing.
  const tuneSig = project.tracks
    .map((t) => {
      const params = tuneParamsFor(project, t);
      return params ? `${t.id}:${tuneCacheKey(params)}:${t.regions.map((r) => (r.type === "audio" ? r.clipId : "")).join(",")}` : "";
    })
    .join("|");
  useEffect(() => {
    engine.onTuneChange = () => setTuneTick((n) => n + 1);
    return () => {
      engine.onTuneChange = null;
    };
  }, [engine]);
  useEffect(() => {
    if (!tuneSig.replace(/\|/g, "")) return;
    const t = window.setTimeout(() => void engine.ensureTuned(projectRef.current), 120);
    return () => clearTimeout(t);
  }, [engine, tuneSig, buffersVersion]);

  const studio: Studio = {
    project,
    engine,
    userId,
    guest: userId === GUEST_ID,
    signIn: () => {
      flushSave();
      onSignOut();
    },
    locked: seal !== null,
    openLock: onLock
      ? () => {
          setDialog(null);
          onLock();
        }
      : null,
    toPack: () => toPack(projectRef.current),
    getClip: clipsFrom(clipFolder),
    presets,
    share: {
      role: collab?.role ?? "owner",
      ownerId: collab?.ownerId ?? userId,
      ownerName: collab?.ownerName ?? "",
      live: collab !== null,
      state: collabState,
      peers,
      members: memberCount,
      goLive: () => {
        flushSave();
        return onGoLive();
      },
      leave: onLeave,
      keepCopy: () => onKeepCopy(projectRef.current),
    },
    settings,
    setSettings,
    isTouch,
    selTrack,
    selRegionIds,
    selRegion,
    select,
    update,
    updateTrack,
    updateRegion,
    playing,
    recording,
    take: takeInfo,
    togglePlay,
    seek,
    toggleRecord: () => void toggleRecord(),
    playNote,
    hear,
    midi: { supported: midiSupported, connected: midiOn, connect: () => void connectMidi() },
    openTab,
    openDialog: setDialog,
    notify,
    buffersVersion,
    absent,
    tune: (trackId) => engine.tuneState(trackId),
    tuneTick,
    addTrack,
    deleteTrack,
    duplicateTrack,
    moveTrack,
    addPattern,
    importAudio,
    addTakes,
    swapSound,
    addLoop,
    splitSelected,
    duplicateSelected,
    deleteSelected,
    keyScope,
  };

  const exit = (away = false) => {
    if (takeRef.current) finishRecording();
    flushSave();
    // a live session uploads what is pending and says goodbye; whoever opens the projects screen waits for that
    const session = sessionRef.current;
    onExit(session ? session.stop() : undefined, away);
  };
  const exitRef = useRef(exit);
  exitRef.current = exit;
  // A locked song doesn't stay open for whoever picks the device up later. Never in the middle of a recording.
  useEffect(() => {
    if (!seal) return;
    let left = 0;
    const onVisible = () => {
      if (document.visibilityState === "hidden") left = Date.now();
      else {
        if (left && Date.now() - left > LOCKED_AWAY_MS && !takeRef.current) exitRef.current(true);
        left = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [seal]);

  const editorRegion = selRegion && selTrack && selTrack.regions.some((r) => r.id === selRegion.id) ? selRegion : null;
  const h = hist.current;

  const transport = (
    <div className="dw-transport" role="group" aria-label="Transport">
      <button type="button" className="dw-tbtn" onClick={() => seek(0)} aria-label="Back to the start" disabled={recording}>
        <SkipBack size={18} />
      </button>
      <button type="button" className={`dw-tbtn dw-tbtn-play${playing && !recording ? " is-on" : ""}`} onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} disabled={recording}>
        {playing && !recording ? <Pause size={20} /> : <Play size={20} />}
      </button>
      <button
        type="button"
        className={`dw-tbtn dw-tbtn-rec${recording ? " is-on" : ""}`}
        onClick={() => void toggleRecord()}
        aria-label={recording ? "Stop recording" : selTrack ? `Record on ${selTrack.name}` : "Record"}
        title={selTrack ? `Record on ${selTrack.name}` : "Add a track to record"}
      >
        {recording ? <Square size={15} fill="currentColor" /> : <span className="dw-rec-dot" />}
      </button>
    </div>
  );

  const toggles = (
    <>
      <HearToggle studio={studio} />
      <button
        type="button"
        className={`dw-ibtn${project.metronome ? " is-on" : ""}`}
        aria-pressed={project.metronome}
        aria-label="Metronome"
        title="Metronome (K)"
        onClick={() => update((p) => ({ ...p, metronome: !p.metronome }))}
      >
        <Metronome size={18} />
      </button>
      <button
        type="button"
        className={`dw-ibtn${project.loop.on ? " is-on is-loop" : ""}`}
        aria-pressed={project.loop.on}
        aria-label="Loop"
        title="Loop the marked range (L)"
        onClick={() => update((p) => ({ ...p, loop: { ...p.loop, on: !p.loop.on } }))}
      >
        <Repeat size={18} />
      </button>
    </>
  );

  return (
    <div className="dw-studio" data-panel={panelSize} data-recording={recording ? "true" : undefined}>
      <header className="dw-top">
        <div className="dw-top-left">
          <button type="button" className="dw-ibtn" onClick={() => exit()} aria-label="Back to projects">
            <ArrowLeft size={19} />
          </button>
          <input
            className="dw-title"
            value={project.name}
            maxLength={60}
            onChange={(e) => update((p) => ({ ...p, name: e.target.value }), "name")}
            onBlur={(e) => {
              if (!e.target.value.trim()) update((p) => ({ ...p, name: "Untitled 999" }));
            }}
            aria-label="Project name"
            spellCheck={false}
          />
          <button type="button" className="dw-ibtn" onClick={undo} disabled={h.past.length === 0} aria-label="Undo" title="Undo (Ctrl/⌘ Z)">
            <Undo2 size={18} />
          </button>
          <button type="button" className="dw-ibtn" onClick={redo} disabled={h.future.length === 0} aria-label="Redo" title="Redo (Shift Ctrl/⌘ Z)">
            <Redo2 size={18} />
          </button>
        </div>
        <div className="dw-top-mid">
          {transport}
          <Readout studio={studio} />
        </div>
        <div className="dw-top-right">
          <Presence studio={studio} />
          <span className="dw-top-toggles">{toggles}</span>
          {collab ? null : (
            <button type="button" className="dw-ibtn dw-share-btn" onClick={() => setDialog("share")} aria-label="Work on this song together" title="Work on this song together">
              <Users size={18} />
            </button>
          )}
          <button type="button" className="dw-btn dw-btn-primary dw-export-btn" onClick={() => setDialog("export")}>
            <Share2 size={16} />
            <span>Export</span>
          </button>
          <button type="button" className="dw-ibtn" onClick={() => setDialog("menu")} aria-label="Studio menu">
            <Ellipsis size={20} />
          </button>
        </div>
      </header>

      <div className="dw-sub">
        <Readout studio={studio} />
        <span className="dw-sub-toggles">{toggles}</span>
      </div>

      <DawTimeline studio={studio} />

      <section className="dw-panel" aria-label="Track panel">
        <nav className="dw-tabs">
          <div className="dw-tabs-scroll" role="tablist" ref={tabsRow}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={shownTab === t.id && panelSize !== "min"}
                className={`dw-tab${shownTab === t.id && panelSize !== "min" ? " is-on" : ""}`}
                onClick={() => {
                  if (shownTab === t.id && panelSize !== "min") setPanelSize("min");
                  else openTab(t.id);
                }}
                data-tab={t.id}
              >
                {t.label}
              </button>
            ))}
            <span className={`dw-tab-ink${ink.on ? " is-on" : ""}`} style={{ transform: `translate3d(${ink.x}px, 0, 0)`, width: ink.w }} aria-hidden="true" />
          </div>
          <span className="dw-tabs-track" style={selTrack ? { color: selTrack.color } : undefined}>
            {selTrack ? selTrack.name : ""}
          </span>
          <button
            type="button"
            className="dw-ibtn dw-ibtn-sm"
            onClick={() => setPanelSize((s) => (s === "full" ? "half" : "full"))}
            aria-label={panelSize === "full" ? "Shrink panel" : "Expand panel"}
          >
            {panelSize === "full" ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="dw-ibtn dw-ibtn-sm"
            onClick={() => setPanelSize((s) => (s === "min" ? "half" : "min"))}
            aria-label={panelSize === "min" ? "Open panel" : "Close panel"}
          >
            {panelSize === "min" ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </nav>
        {panelSize !== "min" ? (
          <div className="dw-panel-body" data-dir={tabDir.current}>
            {shownTab === "mixer" ? (
              <MixerPanel studio={studio} />
            ) : shownTab === "loops" ? (
              <LoopsPanel studio={studio} />
            ) : shownTab === "chop" ? (
              <ChopPanel studio={studio} />
            ) : shownTab === "lyrics" ? (
              <LyricsPanel studio={studio} />
            ) : !selTrack ? (
              <div className="dw-empty">
                <p className="dw-empty-title">No track selected</p>
                <p className="dw-dim">Add a track to play an instrument, program drums or record your voice.</p>
                <button type="button" className="dw-btn dw-btn-primary" onClick={() => setDialog("add")}>
                  <Plus size={16} /> Add track
                </button>
              </div>
            ) : shownTab === "tune" ? (
              <AutoPitchPanel studio={studio} track={selTrack} />
            ) : shownTab === "instrument" ? (
              selTrack.kind === "drums" ? (
                <PadsPanel studio={studio} track={selTrack} />
              ) : selTrack.kind === "keys" ? (
                <KeysPanel studio={studio} track={selTrack} />
              ) : (
                <AudioPanel studio={studio} track={selTrack} recError={recError} />
              )
            ) : shownTab === "fx" ? (
              <FxPanel studio={studio} track={selTrack} />
            ) : editorRegion ? (
              editorRegion.type === "audio" ? (
                <AudioEditor key={editorRegion.id} studio={studio} track={selTrack} region={editorRegion as AudioRegion} />
              ) : selTrack.kind === "drums" ? (
                <StepSequencer key={editorRegion.id} studio={studio} track={selTrack} region={editorRegion as MidiRegion} />
              ) : (
                <PianoRoll key={editorRegion.id} studio={studio} track={selTrack} region={editorRegion as MidiRegion} />
              )
            ) : (
              <div className="dw-empty">
                <p className="dw-empty-title">{selTrack.kind === "audio" ? "Pick a take to edit" : "Nothing to edit yet"}</p>
                <p className="dw-dim">
                  {selTrack.kind === "audio"
                    ? "Select a recording on the timeline to trim, fade, re-pitch or reverse it."
                    : `Select a pattern on ${selTrack.name}, or start a new one at the playhead.`}
                </p>
                {selTrack.kind !== "audio" ? (
                  <button type="button" className="dw-btn dw-btn-primary" onClick={() => addPattern(selTrack.id)}>
                    <Plus size={16} /> New pattern
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </section>

      <footer className="dw-dock">
        <button type="button" className="dw-dock-btn" onClick={() => setDialog("add")}>
          <Plus size={20} />
          <span>Track</span>
        </button>
        {transport}
        <button type="button" className="dw-dock-btn" onClick={() => setDialog("export")}>
          <Share2 size={19} />
          <span>Export</span>
        </button>
      </footer>

      <div className="dw-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`dw-toast${t.kind === "error" ? " is-error" : ""}`}>
            {t.text}
          </div>
        ))}
      </div>

      {dialog === "add" ? <AddTrackDialog studio={studio} onClose={() => setDialog(null)} /> : null}
      {dialog === "song" ? <SongDialog studio={studio} onClose={() => setDialog(null)} /> : null}
      {dialog === "export" ? <ExportDialog studio={studio} userId={userId} onClose={() => setDialog(null)} /> : null}
      {dialog === "keys" ? <ShortcutsDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "look" ? <LookSheet onClose={() => setDialog(null)} /> : null}
      {dialog === "drive" ? <DriveSongSheet project={project} userId={userId} toPack={studio.toPack} onClose={() => setDialog(null)} /> : null}
      {dialog === "hear" ? <HearSheet studio={studio} onClose={() => setDialog(null)} /> : null}
      {dialog === "prompter" ? <Prompter studio={studio} recError={recError} onClose={() => setDialog(null)} /> : null}
      {dialog === "video" ? <VideoSheet studio={studio} name={studio.guest ? "" : myName} onClose={() => setDialog(null)} /> : null}
      {dialog === "shield" ? <ShieldSheet studio={studio} name={studio.guest ? "" : myName} onClose={() => setDialog(null)} /> : null}
      {dialog === "privacy" ? <PrivacySheet userId={userId} guest={studio.guest} manage={false} onClose={() => setDialog(null)} /> : null}
      {dialog === "share" ? <ShareDialog studio={studio} onClose={() => setDialog(null)} /> : null}
      {dialog === "menu" ? (
        <StudioMenu
          studio={studio}
          userEmail={userEmail}
          onClose={() => setDialog(null)}
          onExit={() => exit()}
          onSignOut={() => {
            flushSave();
            onSignOut();
          }}
          canUndo={h.past.length > 0}
        />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Position / time / tempo / key readout. Tapping it opens the song settings. */
function Readout({ studio }: { studio: Studio }) {
  const { project, engine } = studio;
  const posRef = useRef<HTMLSpanElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const rootRef = useRef<HTMLButtonElement | null>(null);
  const last = useRef("");
  const spb = stepsPerBar(project);

  useFrame(() => {
    const root = rootRef.current;
    if (!root || root.offsetParent === null) return;
    const count = engine.countInBeats();
    const step = engine.positionSteps();
    const text = count > 0 ? `-${count}` : formatPosition(step, spb);
    if (text === last.current) return;
    last.current = text;
    if (posRef.current) posRef.current.textContent = text;
    if (timeRef.current) timeRef.current.textContent = formatTime(stepsToSec(step, project.bpm));
  });

  return (
    <button ref={rootRef} type="button" className="dw-readout" onClick={() => studio.openDialog("song")} aria-label="Song settings: tempo, key and time signature">
      <span className="dw-readout-pos" ref={posRef}>
        1.1.1
      </span>
      <span className="dw-readout-time" ref={timeRef}>
        0:00.0
      </span>
      <span className="dw-readout-sep" />
      <span className="dw-readout-val dw-readout-tempo">
        {project.bpm}
        <small>bpm</small>
      </span>
      <span className="dw-readout-val dw-readout-key">{keyLabel(project.root, project.scale)}</span>
      <span className="dw-readout-val dw-readout-sig">{project.beatsPerBar}/4</span>
    </button>
  );
}
