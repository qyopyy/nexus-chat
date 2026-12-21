"use client";

import { create } from "zustand";
import { moveToPlayNext } from "@/lib/queueOrder";
import { EQ_PRESETS, eqPreset, migrateEq5, normalizeGains, type HeadphoneProfileId } from "@/lib/audioEq";

export type AcetateQueueItem = {
  key: string;
  trackId: string;
  versionId: string;
  title: string;
  versionLabel: string;
  artist: string;
  album: string | null;
  artUrl: string | null;
  peaks: number[];
  duration: number;
  url: string;
  shareUrl: string | null;
  lyrics?: string | null;
  lyricCues?: { t: number; line: string }[] | null;
};

export type AcetateRepeat = "off" | "all" | "one";

type PlayerState = {
  queue: AcetateQueueItem[];
  index: number;
  playing: boolean;
  current: number;
  seekTo: number | null;
  repeat: AcetateRepeat;
  shuffle: boolean;
  volume: number;
  rate: number;
  queueOpen: boolean;
  crossfade: number;
  loopA: number | null;
  loopB: number | null;
  loopOn: boolean;
  sleepUntil: number | null;
  sleepEnd: boolean;
  eq: number[];
  eqOn: boolean;
  eqPreset: string;
  spatialOn: boolean;
  loudnessNorm: boolean;
  headphoneProfile: HeadphoneProfileId;
  setQueue: (queue: AcetateQueueItem[], index?: number) => void;
  playAt: (index: number) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setCurrent: (seconds: number) => void;
  setPlaying: (playing: boolean) => void;
  clearSeek: () => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  setVolume: (volume: number) => void;
  cycleRate: () => void;
  toggleQueue: () => void;
  setCrossfade: (ms: number) => void;
  setLoop: (which: "a" | "b" | "off") => void;
  setSleep: (minutes: number) => void;
  setSleepEnd: (on: boolean) => void;
  setEqBand: (index: number, gain: number) => void;
  toggleEq: () => void;
  applyEqPreset: (id: string) => void;
  saveCustomEq: () => void;
  loadCustomEq: () => boolean;
  toggleSpatial: () => void;
  toggleLoudnessNorm: () => void;
  setHeadphoneProfile: (id: HeadphoneProfileId) => void;
  removeAt: (index: number) => void;
  moveAt: (index: number, dir: -1 | 1) => void;
  playNext: (index: number) => void;
  clearQueue: () => void;
  applyRemote: (queue: AcetateQueueItem[], index: number, position: number, playing: boolean) => void;
};

const RATES = [0.75, 1, 1.25, 1.5];

function loadPlayerPrefs() {
  if (typeof window === "undefined") return {} as Record<string, unknown>;
  try {
    return JSON.parse(localStorage.getItem("acetate:player") || "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}

function savePlayerPrefs(partial: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  const prev = loadPlayerPrefs();
  localStorage.setItem("acetate:player", JSON.stringify({ ...prev, ...partial }));
}

export const useAcetatePlayer = create<PlayerState>((set, get) => {
  const prefs = loadPlayerPrefs();
  // EQ grew from 5 to 10 bands in 1.37.0: old saved curves are interpolated onto the new bands.
  const eq = Array.isArray(prefs.eq) && prefs.eq.length === 10
    ? normalizeGains(prefs.eq as number[])
    : Array.isArray(prefs.eq) && prefs.eq.length === 5
      ? migrateEq5(prefs.eq as number[])
      : [...eqPreset(typeof prefs.eqPreset === "string" ? prefs.eqPreset : "flat").gains];
  const eqPresetId = typeof prefs.eqPreset === "string" && (prefs.eqPreset === "custom" || EQ_PRESETS.some((p) => p.id === prefs.eqPreset)) ? prefs.eqPreset : "flat";
  return ({
  queue: [],
  index: 0,
  playing: false,
  current: 0,
  seekTo: null,
  repeat: prefs.repeat === "all" || prefs.repeat === "one" ? prefs.repeat : "off",
  shuffle: prefs.shuffle === true,
  volume: typeof prefs.volume === "number" ? prefs.volume : 1,
  rate: typeof prefs.rate === "number" ? prefs.rate : 1,
  queueOpen: false,
  crossfade: typeof prefs.crossfade === "number" ? prefs.crossfade : 0,
  loopA: null,
  loopB: null,
  loopOn: false,
  sleepUntil: null,
  sleepEnd: false,
  eq,
  eqOn: prefs.eqOn === true,
  eqPreset: eqPresetId,
  spatialOn: prefs.spatialOn === true,
  loudnessNorm: prefs.loudnessNorm === true,
  headphoneProfile: (["auto", "airpods-pro", "bluetooth", "wired", "speaker"].includes(prefs.headphoneProfile as string) ? prefs.headphoneProfile : "auto") as HeadphoneProfileId,
  setQueue: (queue, index = 0) => set({ queue, index, current: 0, playing: queue.length > 0, seekTo: 0 }),
  playAt: (index) => {
    const { queue } = get();
    if (!queue[index]) return;
    set({ index, current: 0, playing: true, seekTo: 0 });
  },
  toggle: () => set((s) => ({ playing: s.queue.length > 0 ? !s.playing : false })),
  next: () => {
    const { queue, index, repeat, shuffle } = get();
    if (!queue.length) return;
    if (repeat === "one") {
      set({ current: 0, seekTo: 0, playing: true });
      return;
    }
    if (shuffle && queue.length > 1) {
      let pick = index;
      while (pick === index) pick = Math.floor(Math.random() * queue.length);
      set({ index: pick, current: 0, seekTo: 0, playing: true });
      return;
    }
    const next = index + 1;
    if (next < queue.length) {
      set({ index: next, current: 0, seekTo: 0, playing: true });
      return;
    }
    if (repeat === "all") {
      set({ index: 0, current: 0, seekTo: 0, playing: true });
      return;
    }
    set({ playing: false, current: 0, seekTo: 0 });
  },
  prev: () => {
    const { queue, index, current } = get();
    if (!queue.length) return;
    if (current > 2) {
      set({ current: 0, seekTo: 0, playing: true });
      return;
    }
    const prev = Math.max(0, index - 1);
    set({ index: prev, current: 0, playing: true, seekTo: 0 });
  },
  seek: (seconds) => set({ seekTo: Math.max(0, seconds), current: Math.max(0, seconds) }),
  setCurrent: (seconds) => set({ current: seconds }),
  setPlaying: (playing) => set({ playing }),
  clearSeek: () => set({ seekTo: null }),
  cycleRepeat: () => set((s) => {
    const repeat = s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off";
    savePlayerPrefs({ repeat });
    return { repeat };
  }),
  toggleShuffle: () => set((s) => {
    savePlayerPrefs({ shuffle: !s.shuffle });
    return { shuffle: !s.shuffle };
  }),
  setVolume: (volume) => {
    const next = Math.min(1, Math.max(0, volume));
    savePlayerPrefs({ volume: next });
    set({ volume: next });
  },
  cycleRate: () => set((s) => {
    const i = RATES.indexOf(s.rate as 0.75);
    const rate = RATES[(Math.max(0, i) + 1) % RATES.length];
    savePlayerPrefs({ rate });
    return { rate };
  }),
  toggleQueue: () => set((s) => ({ queueOpen: !s.queueOpen })),
  setCrossfade: (ms) => {
    const crossfade = ms > 0 ? Math.min(4000, ms) : 0;
    savePlayerPrefs({ crossfade });
    set({ crossfade });
  },
  setLoop: (which) => set((s) => {
    if (which === "off") return { loopOn: false, loopA: null, loopB: null };
    if (which === "a") return { loopA: s.current, loopOn: s.loopB != null };
    return { loopB: s.current, loopOn: true };
  }),
  setSleep: (minutes) => set({ sleepUntil: minutes > 0 ? Date.now() + minutes * 60_000 : null, sleepEnd: false }),
  setSleepEnd: (on) => set({ sleepEnd: on, sleepUntil: null }),
  setEqBand: (index, gain) => set((s) => {
    const eq = normalizeGains(s.eq);
    if (index < 0 || index >= eq.length) return s;
    eq[index] = gain;
    const next = normalizeGains(eq);
    savePlayerPrefs({ eq: next, eqPreset: "custom" });
    return { eq: next, eqOn: true, eqPreset: "custom" };
  }),
  toggleEq: () => set((s) => {
    savePlayerPrefs({ eqOn: !s.eqOn });
    return { eqOn: !s.eqOn };
  }),
  applyEqPreset: (id) => {
    const preset = eqPreset(id);
    const gains = [...preset.gains];
    savePlayerPrefs({ eq: gains, eqPreset: preset.id, eqOn: true });
    set({ eq: gains, eqPreset: preset.id, eqOn: true });
  },
  saveCustomEq: () => {
    savePlayerPrefs({ eqCustom: normalizeGains(get().eq) });
  },
  loadCustomEq: () => {
    const saved = loadPlayerPrefs().eqCustom;
    if (!Array.isArray(saved) || saved.length !== 10) return false;
    const gains = normalizeGains(saved as number[]);
    savePlayerPrefs({ eq: gains, eqPreset: "custom", eqOn: true });
    set({ eq: gains, eqPreset: "custom", eqOn: true });
    return true;
  },
  toggleSpatial: () => set((s) => {
    savePlayerPrefs({ spatialOn: !s.spatialOn });
    return { spatialOn: !s.spatialOn };
  }),
  toggleLoudnessNorm: () => set((s) => {
    savePlayerPrefs({ loudnessNorm: !s.loudnessNorm });
    return { loudnessNorm: !s.loudnessNorm };
  }),
  setHeadphoneProfile: (id) => {
    savePlayerPrefs({ headphoneProfile: id });
    set({ headphoneProfile: id });
  },
  removeAt: (index) => set((s) => {
    const queue = s.queue.filter((_, i) => i !== index);
    let next = s.index;
    if (index < s.index) next -= 1;
    if (next >= queue.length) next = Math.max(0, queue.length - 1);
    return { queue, index: next, playing: queue.length > 0 && s.playing };
  }),
  moveAt: (index, dir) => set((s) => {
    const to = index + dir;
    if (to < 0 || to >= s.queue.length) return s;
    const queue = s.queue.slice();
    const [row] = queue.splice(index, 1);
    queue.splice(to, 0, row);
    let next = s.index;
    if (s.index === index) next = to;
    else if (index < s.index && to >= s.index) next -= 1;
    else if (index > s.index && to <= s.index) next += 1;
    return { queue, index: next };
  }),
  playNext: (index) => set((s) => moveToPlayNext(s.queue, s.index, index) ?? {}),
  clearQueue: () => set({ queue: [], index: 0, playing: false, current: 0 }),
  applyRemote: (queue, index, position, playing) => set({
    queue,
    index: queue[index] ? index : 0,
    current: position,
    seekTo: position,
    playing: queue.length > 0 && playing,
  }),
});
});
