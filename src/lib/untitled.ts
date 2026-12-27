"use client";

// Cutroom (internal: untitled) — WIP music projects, share links, listens, profiles.

import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { create } from "zustand";
import { clampVolume, neighbour, nextRepeat, playOrder, reorder, type RepeatMode } from "./cutroomKit.ts";
import { hasPlayerPrefs, noteRecent, readPlayerPrefs, writePlayerPrefs } from "./cutroomDevice.ts";

export type Visibility = "private" | "unlisted" | "public";
export type SharePermission = "listen" | "download" | "edit";

export type UntitledProject = {
  id: string;
  owner_id: string;
  title: string;
  note: string | null;
  color: string;
  visibility: Visibility;
  cover_path: string | null;
  track_count: number;
  listen_count: number;
  created_at: string;
  updated_at: string;
};

export type UntitledTrack = {
  id: string;
  project_id: string;
  owner_id: string;
  title: string;
  path: string;
  mime: string | null;
  bytes: number;
  duration: number | null;
  position: number;
  note: string | null;
  folder: string | null;
  version: number;
  listen_count: number;
  created_at: string;
};

export type UntitledTrackVersion = {
  id: string;
  track_id: string;
  owner_id: string;
  path: string;
  mime: string | null;
  bytes: number;
  duration: number | null;
  version: number;
  created_at: string;
};

export type UntitledShare = {
  id: string;
  project_id: string;
  owner_id: string;
  token: string;
  permission: SharePermission;
  label: string | null;
  pass_hash: string | null;
  expires_at: string | null;
  revoked: boolean;
  views: number;
  listens: number;
  last_at: string | null;
  created_at: string;
};

export type UntitledListen = {
  id: number;
  project_id: string;
  track_id: string | null;
  share_id: string | null;
  listener_id: string | null;
  guest_name: string | null;
  created_at: string;
};

export type UntitledProfile = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  bio: string | null;
  followers: number;
  following: number;
  is_following: boolean;
  follows_you: boolean;
  projects: {
    id: string;
    title: string;
    color: string;
    note: string | null;
    track_count: number;
    listen_count: number;
    visibility: Visibility;
    updated_at: string;
  }[];
};

export type UntitledRoute =
  | { view: "home" }
  | { view: "project"; id: string }
  | { view: "profile"; username: string }
  | { view: "explore" };

export type PlayingState = {
  projectId: string;
  /** The cut's title, for the lock screen and the queue. */
  projectTitle: string;
  trackId: string;
  title: string;
  url: string;
  queue: string[];
  /** The queue's own tracks, kept with it so Next and Previous work from any screen. */
  tracks: UntitledTrack[];
  /** Goes up each time a track is started, so starting the same track again restarts it. */
  nonce: number;
};

export const useUntitled = create<{
  stack: UntitledRoute[];
  playing: PlayingState | null;
  rate: number;
  /** A–B loop start (seconds), or null when unset. */
  loopA: number | null;
  /** A–B loop end (seconds), or null when unset. */
  loopB: number | null;
  /** When true and both points set, seek to A when currentTime >= B. */
  loopOn: boolean;
  /** 0..1 (ignored by iPhones, where the side buttons set the volume). */
  volume: number;
  muted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  /** Fixes the shuffled order for as long as a queue plays, so Previous walks back through it. */
  shuffleSeed: number;
  /** The track the shuffled order starts from: the one playing when shuffle went on or the queue began. */
  shuffleFrom: string | null;
  /** Stop when the current track ends instead of going on. */
  stopAfter: boolean;
  /** The row of tools under the transport is open. */
  expanded: boolean;
  /** True once the settings this device remembered have been read. */
  prefsLoaded: boolean;
  /** Whether the sound is stopped right now (the player keeps this in step). */
  paused: boolean;
}>(() => ({
  stack: [{ view: "home" }],
  playing: null,
  rate: 1,
  loopA: null,
  loopB: null,
  loopOn: false,
  volume: 1,
  muted: false,
  repeat: "off",
  shuffle: false,
  shuffleSeed: 1,
  shuffleFrom: null,
  stopAfter: false,
  expanded: true,
  prefsLoaded: false,
  paused: true,
}));

// The <audio> element lives in the player; a track row asks it to play or pause through here.
let playerToggle: (() => void) | null = null;
export function registerPlayerToggle(fn: (() => void) | null) {
  playerToggle = fn;
}
/** Play or pause what is loaded. Does nothing when no player is on screen. */
export function togglePlayback() {
  playerToggle?.();
}

/** Read the player settings this device remembered. Safe to call more than once. */
export function loadPlayerPrefs() {
  if (useUntitled.getState().prefsLoaded) return;
  const p = readPlayerPrefs();
  // until the person chooses: every control on a wide screen, the small player on a phone
  const expanded = hasPlayerPrefs() ? p.expanded : typeof window === "undefined" || window.innerWidth >= 768;
  useUntitled.setState({ volume: p.volume, muted: p.muted, rate: p.rate, repeat: p.repeat, shuffle: p.shuffle, expanded, prefsLoaded: true });
}

function savePlayerPrefs() {
  const s = useUntitled.getState();
  if (!s.prefsLoaded) return;
  writePlayerPrefs({ volume: s.volume, muted: s.muted, rate: s.rate, repeat: s.repeat, shuffle: s.shuffle, expanded: s.expanded });
}

export function setVolume(volume: number) {
  const v = clampVolume(volume);
  useUntitled.setState({ volume: v, muted: v === 0 });
  savePlayerPrefs();
}

export function setMuted(muted: boolean) {
  useUntitled.setState((s) => ({ muted, volume: !muted && s.volume === 0 ? 0.5 : s.volume }));
  savePlayerPrefs();
}

export function cycleRepeat() {
  useUntitled.setState((s) => ({ repeat: nextRepeat(s.repeat) }));
  savePlayerPrefs();
  return useUntitled.getState().repeat;
}

export function setShuffle(shuffle: boolean) {
  useUntitled.setState((s) => ({ shuffle, shuffleSeed: (Date.now() & 0x7fffffff) || 1, shuffleFrom: s.playing?.trackId ?? null }));
  savePlayerPrefs();
}

export function setStopAfter(stopAfter: boolean) {
  useUntitled.setState({ stopAfter });
}

export function setPlayerExpanded(expanded: boolean) {
  useUntitled.setState({ expanded });
  savePlayerPrefs();
}

export function closePlayer() {
  useUntitled.setState({ playing: null, loopA: null, loopB: null, loopOn: false, stopAfter: false, paused: true });
}

export function clearLoopPoints() {
  useUntitled.setState({ loopA: null, loopB: null, loopOn: false });
}

export function setLoopA(t: number | null) {
  useUntitled.setState((s) => {
    const loopA = t == null || !Number.isFinite(t) ? null : Math.max(0, t);
    const loopB = s.loopB != null && loopA != null && s.loopB <= loopA ? null : s.loopB;
    const loopOn = loopA != null && loopB != null ? s.loopOn : false;
    return { loopA, loopB, loopOn };
  });
}

export function setLoopB(t: number | null) {
  useUntitled.setState((s) => {
    const loopB = t == null || !Number.isFinite(t) ? null : Math.max(0, t);
    const loopA = s.loopA != null && loopB != null && s.loopA >= loopB ? null : s.loopA;
    const loopOn = loopA != null && loopB != null ? s.loopOn : false;
    return { loopA, loopB, loopOn };
  });
}

export function setLoopOn(on: boolean) {
  useUntitled.setState((s) => ({
    loopOn: on && s.loopA != null && s.loopB != null && s.loopB > s.loopA,
  }));
}

export const untitledGo = (r: UntitledRoute) => useUntitled.setState((s) => ({ stack: [...s.stack, r].slice(-20) }));
export const untitledBack = () => useUntitled.setState((s) => ({ stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack }));
export const untitledHome = (r: UntitledRoute = { view: "home" }) => useUntitled.setState({ stack: [r] });

/** Product name shown in the UI. */
export const CUTROOM = "Cutroom";

export function openUntitled(r?: UntitledRoute) {
  if (r) untitledHome(r);
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  useApp.setState(mobile ? { mobileTab: "music", hub: "cutroom" } : { hub: "cutroom" });
}

export const openCutroom = openUntitled;

/** Snapshot FileList before clearing an <input> (Safari/Capacitor invalidates live FileList). */
export async function snapshotAudioFiles(list: FileList | File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of [...list]) {
    try {
      const buf = await f.arrayBuffer();
      const type = untitledContentType(f) || f.type || "application/octet-stream";
      const name = f.name || `track.${type.includes("wav") ? "wav" : type.includes("mp4") ? "m4a" : "mp3"}`;
      out.push(new File([buf], name, { type, lastModified: f.lastModified || Date.now() }));
    } catch {
      /* skip unreadable */
    }
  }
  return out;
}

const me = () => useApp.getState().userId!;

export const shareUrl = (token: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/t/${token}`;
export const profileUrl = (username: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/m/${username}`;
export const fmtDur = (s?: number | null) => {
  if (s == null || !Number.isFinite(s)) return "—";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};
export const fmtBytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const fmtCount = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

export async function listMyProjects() {
  const { data, error } = await supabase.from("untitled_projects").select("*").eq("owner_id", me()).order("updated_at", { ascending: false });
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledProject[];
}

export async function getProject(id: string) {
  const { data, error } = await supabase.from("untitled_projects").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(errorText(error));
  return data as UntitledProject | null;
}

export async function createProject(title = "New cut") {
  const { data, error } = await supabase
    .from("untitled_projects")
    .insert({ owner_id: me(), title: title.trim().slice(0, 120) || "New cut" })
    .select()
    .single();
  if (error) throw new Error(errorText(error));
  return data as UntitledProject;
}

export async function updateProject(id: string, patch: Partial<Pick<UntitledProject, "title" | "note" | "color" | "visibility">>) {
  const { error } = await supabase.from("untitled_projects").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function deleteProject(id: string) {
  const tracks = await listTracks(id);
  const paths = new Set<string>();
  for (const t of tracks) {
    paths.add(t.path);
    try {
      const versions = await listTrackVersions(t.id);
      for (const v of versions) paths.add(v.path);
    } catch {
      /* best-effort */
    }
  }
  if (paths.size) await supabase.storage.from("untitled").remove([...paths]);
  const { error } = await supabase.from("untitled_projects").delete().eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function listTracks(projectId: string) {
  const { data, error } = await supabase.from("untitled_tracks").select("*").eq("project_id", projectId).order("position").order("created_at");
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledTrack[];
}

const UNTITLED_EXT = /\.(mp3|wav|flac|m4a|aac|ogg|opus|webm|mp4|m4b|aiff?|caf)$/i;

/** Phones often send M4A/MP4 as video/mp4 and WAV without a useful type. */
export function isUntitledAudioFile(f: File): boolean {
  const t = (f.type || "").toLowerCase().trim();
  if (t.startsWith("audio/")) return true;
  if (t === "video/mp4" || t === "video/quicktime" || t === "application/mp4" || t === "audio/mp4") return true;
  if (t === "application/octet-stream" || t === "binary/octet-stream" || !t) return UNTITLED_EXT.test(f.name) || !f.name.includes(".");
  return UNTITLED_EXT.test(f.name);
}

function byExt(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const m: Record<string, string> = {
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    m4b: "audio/mp4",
    aac: "audio/aac",
    wav: "audio/wav",
    flac: "audio/flac",
    ogg: "audio/ogg",
    opus: "audio/ogg",
    webm: "audio/webm",
    mp4: "video/mp4",
    mov: "video/mp4",
    caf: "audio/mp4",
    aiff: "audio/wav",
    aif: "audio/wav",
  };
  return m[ext] || "";
}

function untitledContentType(file: File): string {
  const t = (file.type || "").toLowerCase().trim();
  const map: Record<string, string> = {
    "audio/mpeg": "audio/mpeg",
    "audio/mp3": "audio/mpeg",
    "audio/mp4": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/aac": "audio/aac",
    "audio/wav": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/vnd.wave": "audio/wav",
    "audio/flac": "audio/flac",
    "audio/x-flac": "audio/flac",
    "audio/ogg": "audio/ogg",
    "audio/opus": "audio/ogg",
    "audio/webm": "audio/webm",
    "video/mp4": "video/mp4",
    "video/quicktime": "video/mp4",
    "application/mp4": "video/mp4",
    "application/octet-stream": "",
  };
  if (t && map[t]) return map[t] || byExt(file.name) || "application/octet-stream";
  if (t.startsWith("audio/")) return t;
  return byExt(file.name) || t || "application/octet-stream";
}

function untitledUploadBody(file: File, safeName: string, contentType: string): Blob {
  try {
    if (file.type && file.type.toLowerCase() === contentType) return file;
    return new File([file], safeName, { type: contentType, lastModified: file.lastModified || Date.now() });
  } catch {
    return file.slice(0, file.size, contentType);
  }
}

function isPhone() {
  return typeof navigator !== "undefined" && /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent);
}

async function audioDuration(file: File): Promise<number | null> {
  const budget = isPhone() ? 1500 : 4000;
  const url = URL.createObjectURL(file);
  try {
    const a = new Audio();
    a.preload = "metadata";
    a.src = url;
    await new Promise<void>((res) => {
      a.onloadedmetadata = () => res();
      a.onerror = () => res();
      setTimeout(res, budget);
    });
    return Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function putAudio(projectId: string, file: File, onProgress?: (p: number) => void) {
  if (!isUntitledAudioFile(file)) throw new Error("Upload an audio file (mp3, wav, m4a, mp4…)");
  if (file.size <= 0) throw new Error("That file is empty — try picking it again");
  if (file.size > 1024 * 1024 * 1024) throw new Error("Tracks can be up to 1 GB");
  const { scanUpload } = await import("./malwareGuard");
  const scan = await scanUpload(file, { fileName: file.name, context: "audio" });
  if (!scan.ok) throw new Error(scan.reason);
  const uid = me();
  if (!uid) throw new Error("Sign in to upload");

  const { fitFileForStorage } = await import("./storageFit");
  const fitted = await fitFileForStorage(file, { hd: true });
  file = fitted.file;
  const contentType = fitted.contentType || untitledContentType(file) || "application/octet-stream";
  const id = crypto.randomUUID();
  const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const ext =
    rawExt ||
    (contentType.includes("mpeg") ? "mp3" : contentType.includes("wav") ? "wav" : contentType.includes("mp4") ? "m4a" : contentType.includes("flac") ? "flac" : "bin");
  const safeName = `${id}.${ext}`;
  const path = `${uid}/${projectId}/${safeName}`;

  // Read bytes up front — Capacitor/Safari File handles can go stale mid-upload.
  let body: Blob;
  try {
    const buf = await file.arrayBuffer();
    if (!buf.byteLength) throw new Error("empty");
    body = new Blob([buf], { type: contentType });
  } catch {
    body = untitledUploadBody(file, safeName, contentType);
  }
  if (!body.size) throw new Error("That file is empty — try picking it again");

  onProgress?.(0.05);
  // Duration after bytes are safe; don't block phones long.
  const durationPromise = audioDuration(file instanceof File ? file : new File([body], safeName, { type: contentType }));

  const { error } = await supabase.storage.from("untitled").upload(path, body, {
    contentType,
    upsert: true,
    cacheControl: "3600",
  });
  if (error) {
    const msg = errorText(error);
    if (/mime|not supported|invalid/i.test(msg)) throw new Error(`File type blocked (${contentType}). Try MP3 or WAV.`);
    if (/row-level security|policy|authorized|jwt|permission|401|403/i.test(msg)) {
      throw new Error("Upload failed: storage permission denied. Re-sign in and try again.");
    }
    if (/payload|too large|entity too large|413/i.test(msg)) throw new Error("Upload failed: file is too large for the server.");
    throw new Error(msg || "Upload failed");
  }
  onProgress?.(0.95);
  const duration = await durationPromise;
  onProgress?.(1);
  return { id, path, duration, mime: contentType, bytes: body.size };
}

export async function uploadTrack(projectId: string, file: File, onProgress?: (p: number) => void, folder?: string | null) {
  const existing = await listTracks(projectId);
  const uploaded = await putAudio(projectId, file, onProgress);
  const title = file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "Untitled cut";

  const { data, error } = await supabase
    .from("untitled_tracks")
    .insert({
      id: uploaded.id,
      project_id: projectId,
      owner_id: me(),
      title,
      path: uploaded.path,
      mime: uploaded.mime,
      bytes: uploaded.bytes,
      duration: uploaded.duration,
      position: existing.length + 1,
      folder: folder?.trim().slice(0, 80) || null,
      version: 1,
    })
    .select()
    .single();
  if (error) {
    await supabase.storage.from("untitled").remove([uploaded.path]);
    throw new Error(errorText(error));
  }
  await supabase.from("untitled_projects").update({ updated_at: new Date().toISOString() }).eq("id", projectId);
  return data as UntitledTrack;
}

export async function uploadMany(projectId: string, files: File[], folder?: string | null, onProgress?: (done: number, total: number) => void) {
  const out: UntitledTrack[] = [];
  for (let i = 0; i < files.length; i++) {
    out.push(await uploadTrack(projectId, files[i]!, (p) => onProgress?.((i + p) / files.length, 1), folder));
  }
  return out;
}

/**
 * Upload several files one after another. A file that fails does not stop the ones after it:
 * the tracks that made it and the files that did not are both returned.
 */
export async function uploadAll(
  projectId: string,
  files: File[],
  folder: string | null,
  onProgress?: (p: { index: number; total: number; name: string; fraction: number }) => void,
) {
  const tracks: UntitledTrack[] = [];
  const failed: { name: string; reason: string }[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const report = (part: number) => onProgress?.({ index: i, total: files.length, name: file.name, fraction: (i + part) / files.length });
    report(0);
    try {
      tracks.push(await uploadTrack(projectId, file, report, folder));
    } catch (e) {
      failed.push({ name: file.name || "file", reason: String((e as Error)?.message ?? e) });
    }
  }
  return { tracks, failed };
}

export async function renameTrack(id: string, title: string) {
  const { error } = await supabase.from("untitled_tracks").update({ title: title.trim().slice(0, 200) || "Untitled track" }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function setTrackFolder(id: string, folder: string | null) {
  const { error } = await supabase
    .from("untitled_tracks")
    .update({ folder: folder?.trim().slice(0, 80) || null })
    .eq("id", id)
    .eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

/**
 * Put a cut's tracks in this order (ids not named keep their place at the end).
 * Only the tracks whose number actually changes are written.
 */
export async function reorderTracks(projectId: string, orderedIds: string[]) {
  const tracks = await listTracks(projectId);
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const named = orderedIds.filter((id, i) => byId.has(id) && orderedIds.indexOf(id) === i);
  const order = [...named, ...tracks.filter((t) => !named.includes(t.id)).map((t) => t.id)];
  const changes = order.map((id, i) => ({ id, position: i + 1 })).filter((c) => byId.get(c.id)!.position !== c.position);
  if (!changes.length) return true;
  const results = await Promise.all(changes.map((c) => supabase.from("untitled_tracks").update({ position: c.position }).eq("id", c.id).eq("owner_id", me())));
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    toast(errorText(failed.error), "error");
    return false;
  }
  return true;
}

export async function moveTrack(projectId: string, trackId: string, dir: -1 | 1) {
  const ids = (await listTracks(projectId)).map((t) => t.id);
  const i = ids.indexOf(trackId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  return reorderTracks(projectId, reorder(ids, i, j));
}

/** Move several tracks into a folder (or out of every folder with null) in one write. */
export async function setTracksFolder(ids: string[], folder: string | null) {
  if (!ids.length) return true;
  const { error } = await supabase
    .from("untitled_tracks")
    .update({ folder: folder?.trim().slice(0, 80) || null })
    .in("id", ids)
    .eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

/** Remove several tracks. Returns how many went. */
export async function removeTracks(tracks: UntitledTrack[]) {
  let removed = 0;
  for (const t of tracks) if (await removeTrack(t)) removed += 1;
  return removed;
}

export async function setTrackNote(id: string, note: string) {
  const { error } = await supabase.from("untitled_tracks").update({ note: note.trim().slice(0, 500) || null }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function replaceTrackAudio(track: UntitledTrack, file: File, onProgress?: (p: number) => void) {
  // archive current version
  await supabase.from("untitled_track_versions").insert({
    track_id: track.id,
    owner_id: me(),
    path: track.path,
    mime: track.mime,
    bytes: track.bytes,
    duration: track.duration,
    version: track.version,
  });
  const uploaded = await putAudio(track.project_id, file, onProgress);
  const next = track.version + 1;
  const { data, error } = await supabase
    .from("untitled_tracks")
    .update({
      path: uploaded.path,
      mime: uploaded.mime,
      bytes: uploaded.bytes,
      duration: uploaded.duration,
      version: next,
    })
    .eq("id", track.id)
    .eq("owner_id", me())
    .select()
    .single();
  if (error) throw new Error(errorText(error));
  await supabase.from("untitled_projects").update({ updated_at: new Date().toISOString() }).eq("id", track.project_id);
  return data as UntitledTrack;
}

export async function listTrackVersions(trackId: string) {
  const { data, error } = await supabase.from("untitled_track_versions").select("*").eq("track_id", trackId).order("version", { ascending: false });
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledTrackVersion[];
}

export async function restoreTrackVersion(track: UntitledTrack, ver: UntitledTrackVersion) {
  await supabase.from("untitled_track_versions").insert({
    track_id: track.id,
    owner_id: me(),
    path: track.path,
    mime: track.mime,
    bytes: track.bytes,
    duration: track.duration,
    version: track.version,
  });
  const next = Math.max(track.version, ver.version) + 1;
  const { error } = await supabase
    .from("untitled_tracks")
    .update({ path: ver.path, mime: ver.mime, bytes: ver.bytes, duration: ver.duration, version: next })
    .eq("id", track.id)
    .eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function removeTrack(t: UntitledTrack) {
  const versions = await listTrackVersions(t.id).catch(() => [] as UntitledTrackVersion[]);
  const paths = [t.path, ...versions.map((v) => v.path)];
  await supabase.storage.from("untitled").remove(paths);
  const { error } = await supabase.from("untitled_tracks").delete().eq("id", t.id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function trackUrl(path: string, downloadName?: string) {
  const { data, error } = await supabase.storage.from("untitled").createSignedUrl(path, 3600, downloadName ? { download: downloadName } : undefined);
  if (error) {
    console.warn("[cutroom] signed url", error.message);
    return null;
  }
  return data?.signedUrl ?? null;
}

export async function listShares(projectId: string) {
  const { data, error } = await supabase.from("untitled_shares").select("*").eq("project_id", projectId).eq("revoked", false).order("created_at", { ascending: false });
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledShare[];
}

export async function createShare(
  projectId: string,
  o: { permission: SharePermission; password?: string; expiresInHours?: number | null; label?: string },
) {
  // "edit" was never a real collaborator mode — treat as download.
  const permission: SharePermission = o.permission === "edit" ? "download" : o.permission;
  const { data, error } = await supabase.rpc("untitled_share_create", {
    p_project: projectId,
    p_permission: permission,
    p_password: o.password || null,
    p_expires: o.expiresInHours ? new Date(Date.now() + o.expiresInHours * 3600_000).toISOString() : null,
    p_label: o.label || null,
  });
  if (error) throw new Error(errorText(error));
  return data as UntitledShare;
}

export async function updateSharePermission(id: string, permission: SharePermission) {
  const { error } = await supabase.from("untitled_shares").update({ permission }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function renameShare(id: string, label: string) {
  const { error } = await supabase.from("untitled_shares").update({ label: label.trim().slice(0, 80) || null }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function revokeShare(id: string) {
  const { error } = await supabase.from("untitled_shares").update({ revoked: true }).eq("id", id).eq("owner_id", me());
  if (error) toast(errorText(error), "error");
  return !error;
}

export async function listListens(projectId: string) {
  const { data, error } = await supabase.from("untitled_listens").select("*").eq("project_id", projectId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledListen[];
}

export async function recordListen(projectId: string, trackId?: string, shareId?: string) {
  await supabase.rpc("untitled_record_listen", {
    p_project: projectId,
    p_track: trackId ?? null,
    p_share: shareId ?? null,
    p_guest: null,
  });
}

export async function loadUntitledProfile(username: string) {
  const { data, error } = await supabase.rpc("untitled_profile", { p_username: username });
  if (error) throw new Error(errorText(error));
  return (data ?? null) as UntitledProfile | null;
}

export async function setUntitledFollow(userId: string, on: boolean) {
  const q = on
    ? supabase.from("untitled_follows").insert({ follower_id: me(), followee_id: userId })
    : supabase.from("untitled_follows").delete().eq("follower_id", me()).eq("followee_id", userId);
  const { error } = await q;
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  return true;
}

export async function untitledFollowList(userId: string, which: "followers" | "following") {
  const { data, error } = await supabase.rpc("untitled_follow_list", { p_user: userId, p_which: which });
  if (error) throw new Error(errorText(error));
  const ids = (data ?? []) as string[];
  if (ids.length) await loadProfilesSafe(ids);
  return ids;
}

async function loadProfilesSafe(ids: string[]) {
  try {
    const { loadProfiles } = await import("./data");
    await loadProfiles(ids);
  } catch {
    /* ignore */
  }
}

export async function explorePublic(limit = 24) {
  const { data, error } = await supabase
    .from("untitled_projects")
    .select("id, owner_id, title, color, note, track_count, listen_count, updated_at, visibility")
    .eq("visibility", "public")
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(errorText(error));
  return (data ?? []) as UntitledProject[];
}

let playNonce = 0;

export async function playTrack(projectId: string, track: UntitledTrack, queue?: UntitledTrack[], projectTitle?: string) {
  const tracks = queue?.length ? queue : [track];
  const url = await trackUrl(track.path);
  if (!url) {
    toast("That track did not load. Try again, or upload it again.", "error");
    return false;
  }
  const before = useUntitled.getState().playing;
  const sameQueue = !!before && before.projectId === projectId && before.queue.length === tracks.length && before.queue.every((id, i) => id === tracks[i]!.id);
  useUntitled.setState((s) => ({
    playing: {
      projectId,
      projectTitle: projectTitle ?? (before?.projectId === projectId ? before.projectTitle : ""),
      trackId: track.id,
      title: track.title,
      url,
      queue: tracks.map((t) => t.id),
      tracks,
      nonce: ++playNonce,
    },
    // a new queue gets a new shuffled order; the same queue keeps the one it has
    shuffleSeed: sameQueue ? s.shuffleSeed : (Date.now() & 0x7fffffff) || 1,
    shuffleFrom: sameQueue ? s.shuffleFrom : track.id,
    loopA: null,
    loopB: null,
    loopOn: false,
  }));
  noteRecent({ projectId, trackId: track.id, title: track.title, at: Date.now() });
  void recordListen(projectId, track.id);
  return true;
}

/**
 * Go to the track after (1) or before (-1) the one playing, by the queue's order, shuffle and repeat.
 * `ended` is true when the track finished by itself. Returns false when there is nowhere to go.
 */
export async function playNeighbour(dir: -1 | 1, ended = false) {
  const s = useUntitled.getState();
  const playing = s.playing;
  if (!playing) return false;
  // the order is fixed by the seed and its first track, so it is the same list every time it is asked for
  const order = playOrder(playing.queue, s.shuffle, s.shuffleSeed, s.shuffleFrom ?? undefined);
  const id = neighbour(order, playing.trackId, dir, s.repeat, ended);
  const next = id ? playing.tracks.find((t) => t.id === id) : null;
  if (!next) return false;
  return playTrack(playing.projectId, next, playing.tracks, playing.projectTitle);
}

/** Jump straight to a track of the playing queue. */
export async function playFromQueue(trackId: string) {
  const playing = useUntitled.getState().playing;
  const track = playing?.tracks.find((t) => t.id === trackId);
  if (!playing || !track) return false;
  return playTrack(playing.projectId, track, playing.tracks, playing.projectTitle);
}

/** Put a track right after the one playing (or start it when nothing plays). */
export async function playNextUp(projectId: string, track: UntitledTrack, projectTitle?: string) {
  const playing = useUntitled.getState().playing;
  if (!playing) return playTrack(projectId, track, [track], projectTitle);
  if (playing.trackId === track.id) return true;
  const rest = playing.tracks.filter((t) => t.id !== track.id);
  const at = rest.findIndex((t) => t.id === playing.trackId) + 1;
  const tracks = [...rest.slice(0, at), track, ...rest.slice(at)];
  // straight order from here on: "next" has to mean next
  useUntitled.setState({ playing: { ...playing, tracks, queue: tracks.map((t) => t.id) }, shuffle: false });
  savePlayerPrefs();
  return true;
}

/** A track's link runs out after an hour: get a new one for what is playing. */
export async function refreshPlayingUrl() {
  const playing = useUntitled.getState().playing;
  const track = playing?.tracks.find((t) => t.id === playing.trackId);
  if (!playing || !track) return null;
  const url = await trackUrl(track.path);
  if (!url) return null;
  const now = useUntitled.getState().playing;
  if (!now || now.trackId !== playing.trackId || now.nonce !== playing.nonce) return null;
  useUntitled.setState({ playing: { ...now, url } });
  return url;
}

/** When a cut's tracks change (renamed, replaced, removed), keep the playing queue in step. */
export function syncPlayingTracks(projectId: string, tracks: UntitledTrack[]) {
  const playing = useUntitled.getState().playing;
  if (!playing || playing.projectId !== projectId) return;
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const kept = playing.tracks.map((t) => byId.get(t.id)).filter((t): t is UntitledTrack => !!t);
  const current = byId.get(playing.trackId);
  if (!current) return; // the playing track was removed: let it finish; Next falls back to the start of the queue
  useUntitled.setState({ playing: { ...playing, title: current.title, tracks: kept, queue: kept.map((t) => t.id) } });
}

export function setPlaybackRate(rate: number) {
  useUntitled.setState({ rate: Math.min(2, Math.max(0.5, rate)) });
  savePlayerPrefs();
}
