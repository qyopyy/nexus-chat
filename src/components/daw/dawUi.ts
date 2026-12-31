"use client";

// 999 Studio — shared studio plumbing: the Studio handle every panel
// receives, a frame hook for playhead/meter drawing (kept out of React
// state so playback never re-renders the tree), and small helpers.

import { useEffect, useRef } from "react";
import { type AudioRegion, type AutoParam, type DawFx, type DawProject, type DawRegion, type DawTrack, type TrackKind, cutoffHz } from "@/lib/daw";
import type { PictureColors } from "@/lib/dawPicture";
import type { CollabState, Peer } from "@/lib/dawCollab";
import { type DawEngine, faderGain } from "@/lib/dawEngine";
import type { UserPreset } from "@/lib/dawPresets";
import type { FxCategory } from "@/lib/dawSounds";
import type { DawSettings } from "@/lib/dawStore";
import { isIosLike, saveBlob } from "@/lib/saveFile";

export type PanelTab = "instrument" | "tune" | "editor" | "fx" | "mixer" | "loops" | "lyrics" | "chop";
export type DialogId = "add" | "song" | "export" | "keys" | "menu" | "share" | "look" | "drive" | "privacy" | "shield" | "video" | "prompter" | "hear";

/** Where the person's own presets are kept: only on this device, or level with their Nexus account. */
export type PresetCloud = "local" | "synced" | "offline";

/** The person's own effect presets (dawPresets.ts). Lives above the studio so every screen sees the same book. */
export interface PresetsApi {
  /** by name */
  mine: UserPreset[];
  cloud: PresetCloud;
  /** Save a rack under a name. Null when the book is full. */
  save: (name: string, category: FxCategory, fx: DawFx) => UserPreset | null;
  update: (id: string, patch: Partial<Pick<UserPreset, "name" | "category" | "fx">>) => void;
  remove: (id: string) => void;
  /** Line up with the account now. */
  refresh: () => void;
  /** The book on the device was changed from outside: read it again. */
  reload: () => void;
}

/** Hear myself: the live voice through the effects of a voice track (DawHear.tsx). */
export interface HearHandle {
  state: "off" | "opening" | "on";
  /** the voice track it goes through, or would; null when the song has none */
  trackId: string | null;
  /** From a tap. The first time on a device it asks about headphones. With a track, it is about that one: on somewhere else, it moves here. */
  toggle: (trackId?: string) => void;
  start: () => void;
  stop: () => void;
  /** the microphone went away by itself */
  lost: () => void;
  /** the voice comes in too quietly: how many dB would do, 0 when it is fine */
  quiet: number;
  /** Raise the microphone by that. */
  raise: () => void;
  /** you hear yourself late, and by how much (0 ms: the browser doesn't tell) */
  late: { ms: number; wireless: boolean } | null;
}

/** Working on this song with other people (dawCollab.ts). */
export interface ShareView {
  role: "owner" | "member";
  ownerId: string;
  /** whose song it is, for a collaborator */
  ownerName: string;
  /** a live session is running: other people may be in the song */
  live: boolean;
  state: CollabState;
  /** who else has the song open right now */
  peers: Peer[];
  /** how many collaborators the song has, as the last heartbeat counted them (0 until a live session has answered) */
  members: number;
  /** Owner: put the song in the cloud and start working live. False when the cloud can't be reached or sharing isn't switched on. */
  goLive: () => Promise<boolean>;
  /** Collaborator: step out of the song for good. */
  leave: () => Promise<void>;
  /** Collaborator: put a copy of the song, as it is now, among my own projects and open it. */
  keepCopy: () => void;
}

export interface AddTrackOptions {
  name?: string;
  instrument?: string;
  fxPreset?: string;
}

/** A sound the studio made from a recording (harmonies, doubles). */
export interface MadeTake {
  /** what the new track is called */
  track: string;
  /** what the sound on it is called */
  name: string;
  samples: Float32Array;
  sampleRate: number;
  /** the track whose effects it gets, and below which it goes */
  like: string;
  /** the take it was made from: it plays at the same place, with the same fades and pitch */
  region: AudioRegion;
  pan: number;
  /** 0..1, against the take's own track */
  level: number;
}

export interface Studio {
  project: DawProject;
  engine: DawEngine;
  /** the signed-in Nexus account, or dawStore.GUEST_ID */
  userId: string;
  /** used without an account: nothing that needs one is offered as if it worked */
  guest: boolean;
  /** Save the song and go to the sign-in screen. */
  signIn: () => void;
  /** the song is encrypted with a PIN or password */
  locked: boolean;
  /** Lock the song, or change its lock. Null where that is not this person's to do. */
  openLock: (() => void) | null;
  /** The song as it goes into a file: a locked one stays sealed. */
  toPack: () => Promise<DawProject>;
  /** a recording of this song as it is stored, for a file: from this device, or else from the account it is in */
  getClip: (id: string) => Promise<Blob | null>;
  share: ShareView;
  presets: PresetsApi;
  settings: DawSettings;
  setSettings: (patch: Partial<DawSettings>) => void;
  isTouch: boolean;

  selTrack: DawTrack | null;
  selRegionIds: string[];
  /** the single selected region on the selected track, when exactly one is selected */
  selRegion: DawRegion | null;
  select: (trackId: string | null, regionIds?: string[]) => void;

  /** Apply an edit. Edits sharing a `coalesce` key within a moment collapse into one undo step. */
  update: (fn: (p: DawProject) => DawProject, coalesce?: string) => void;
  updateTrack: (trackId: string, fn: (t: DawTrack) => DawTrack, coalesce?: string) => void;
  updateRegion: (trackId: string, regionId: string, fn: (r: DawRegion) => DawRegion, coalesce?: string) => void;

  playing: boolean;
  recording: boolean;
  /** the take being recorded right now (drawn live on the timeline) */
  take: { trackId: string; startStep: number; kind: "audio" | "midi"; /** seconds of one round, when it goes round the loop */ round?: number | null } | null;
  togglePlay: () => void;
  seek: (step: number) => void;
  toggleRecord: () => void;
  /** Sound a note on a track now; while recording on that track it is also captured. */
  playNote: (trackId: string, pitch: number, on: boolean, velocity?: number) => void;

  hear: HearHandle;

  /** hardware MIDI keyboards (Web MIDI; not available on iPhone) */
  midi: { supported: boolean; connected: boolean; connect: () => void };

  openTab: (tab: PanelTab) => void;
  openDialog: (d: DialogId | null) => void;
  notify: (text: string, kind?: "info" | "error") => void;
  /** bumps when clip buffers finish decoding so waveforms redraw */
  buffersVersion: number;
  /** recordings that couldn't be found anywhere: they stay silent */
  absent: ReadonlySet<string>;
  /** AutoPitch progress for a track (re-read when `tuneTick` changes) */
  tune: (trackId: string) => { on: boolean; busy: boolean; progress: number; ready: number; total: number };
  tuneTick: number;

  addTrack: (kind: TrackKind, opts?: AddTrackOptions) => string;
  deleteTrack: (trackId: string) => void;
  duplicateTrack: (trackId: string) => void;
  moveTrack: (trackId: string, dir: -1 | 1) => void;
  addPattern: (trackId: string, atStep?: number) => void;
  importAudio: (files: File[], trackId?: string | null) => Promise<void>;
  /** Put sounds made from a take on tracks of their own, below the take's track and with its effects. One undo step. */
  addTakes: (takes: MadeTake[]) => void;
  /**
   * Put another sound in the place of a recording, wherever the song uses it. One undo step; the old one is kept.
   * `scale`: how much longer the new one is, so trims and takes stay where they were in the music.
   */
  swapSound: (clipId: string, channels: Float32Array[], sampleRate: number, scale?: number) => void;
  addLoop: (loopId: string) => void;
  splitSelected: () => void;
  duplicateSelected: () => void;
  deleteSelected: () => void;

  /** The open editor can claim keys (Delete, arrows…) before the studio's own shortcuts run. */
  keyScope: React.MutableRefObject<((e: KeyboardEvent) => boolean) | null>;
}

/** Run `cb` every animation frame while mounted (and `active`). The latest closure is always used. */
export function useFrame(cb: () => void, active = true) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      ref.current();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

/** Peak (0..1+) → meter fill fraction on a dB scale from -54 dB to +3 dB. */
export function meterFill(peak: number): number {
  if (peak <= 0.002) return 0;
  const db = 20 * Math.log10(peak);
  return Math.min(1, Math.max(0, (db + 54) / 57));
}

export function dbLabel(gain: number): string {
  if (gain <= 0.0005) return "-∞";
  const db = 20 * Math.log10(gain);
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
}

export function panLabel(v: number): string {
  if (Math.abs(v) < 0.04) return "C";
  return v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`;
}

/** True when a key event comes from a text field and shortcuts should stay out of the way. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** #RRGGBB → rgba() string. */
export function tint(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** A lane value (0..1) the way its knob would show it. */
export function autoLabel(param: AutoParam, v: number): string {
  switch (param) {
    case "volume":
      return `${dbLabel(faderGain(v))} dB`;
    case "pan":
      return panLabel(v * 2 - 1);
    case "cutoff": {
      const hz = cutoffHz(v);
      return v > 0.995 ? "Open" : hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${hz} Hz`;
    }
    default:
      return `${Math.round(v * 100)}%`;
  }
}

// ---------------------------------------------------------------------------
// Handing a finished file to the device

/** A file that is rendered and waiting for the person to save it. */
export interface PendingFile {
  blob: Blob;
  name: string;
}

/** iPhone and iPad save through the share sheet, and only from a tap. */
export function isIosDevice(): boolean {
  return typeof navigator !== "undefined" && isIosLike(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

/**
 * Save a file with the Nexus-wide helper: a normal download on computers,
 * the share sheet (Save to Files, AirDrop, Messages) on iPhone. Rendering a
 * song takes longer than iOS keeps a tap "alive", so there the first try
 * usually comes back "ready": the caller keeps the file and shows a Save
 * button, and that second tap opens the sheet straight away.
 */
export async function deliverFile(blob: Blob, name: string): Promise<"saved" | "ready" | "cancelled"> {
  const result = await saveBlob(blob, name);
  if (result === "ready" || result === "cancelled") return result;
  return "saved";
}

/** The colours and the typeface of the theme the studio is wearing, for the pictures and videos it makes. */
export function studioLook(): { colors: PictureColors; font: string } {
  const scope = document.querySelector(".daw-scope");
  const look = getComputedStyle(scope ?? document.documentElement);
  const color = (name: string, fallback: string) => look.getPropertyValue(name).trim() || fallback;
  return {
    colors: { ink: color("--ink", "#07040f"), deck: color("--groove-2", "#2b1b57"), text: color("--bone", "#f2edff"), dim: color("--ash", "#b5a9d8"), accent: color("--accent", "#7c4dff"), accentText: color("--accent-text", "#b79bff") },
    font: getComputedStyle(scope ?? document.body).fontFamily || "sans-serif",
  };
}

/** Hand a file to the system share sheet where the browser has one. False when it could not be shared. */
export async function shareFile(blob: Blob, filename: string, title: string): Promise<boolean> {
  try {
    const file = new File([blob], filename, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (!nav.share || !nav.canShare || !nav.canShare({ files: [file] })) return false;
    await nav.share({ files: [file], title });
    return true;
  } catch (err) {
    // closing the sheet is not a failure worth reporting
    return (err as { name?: string } | null)?.name === "AbortError";
  }
}
