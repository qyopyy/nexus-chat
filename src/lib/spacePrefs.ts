"use client";

import { create } from "zustand";
import { loadJSON, saveJSON } from "@/lib/utils";

/** A Discord-style folder for servers on the rail, or chats in the list. */
export type NestFolder = {
  id: string;
  name: string;
  color: string;
  kind: "server" | "chat";
  itemIds: string[];
};

export const FOLDER_SWATCHES = ["#5865f2", "#eb459e", "#23a55a", "#f0b232", "#00a8fc", "#ed4245", "#9146ff", "#1DB954"];

/** Per-device server (space) + chat list preferences — favorites, mute, custom order. */
/** Per-server quiet-hours schedule (v1.66.0): minutes-of-day window, local to this device. */
export type SpaceQuietSchedule = QuietSchedule;
export { inQuietWindow } from "./quietHours";
import type { QuietSchedule } from "./quietHours";
import { cleanQuietSchedule, inQuietWindow as inQuietWindowImpl } from "./quietHours";

type SpacePrefs = {
  favorites: string[];
  muted: string[];
  collapsed: Record<string, string[]>; // spaceId → category labels
  /** Full custom rail order for servers (left-click ↑↓). Missing ids append at end. */
  order: string[];
  /** Custom home sidebar order for DMs / groups. */
  chatOrder: string[];
  nestFolders: NestFolder[];
  /** spaceId → quiet-hours schedule; inside the window the server counts as muted. */
  quietSchedules: Record<string, SpaceQuietSchedule>;
};

const KEY = "nexus.spaceprefs";
const EMPTY: SpacePrefs = { favorites: [], muted: [], collapsed: {}, order: [], chatOrder: [], nestFolders: [], quietSchedules: {} };
/** Shared empty list for selectors — never return a fresh `[]` from a Zustand selector. */
export const EMPTY_SPACE_LIST: string[] = [];

export const useSpacePrefs = create<SpacePrefs>(() => {
  if (typeof window === "undefined") return EMPTY;
  const loaded = loadJSON<Partial<SpacePrefs>>(KEY, EMPTY);
  return {
    favorites: Array.isArray(loaded.favorites) ? loaded.favorites : [],
    muted: Array.isArray(loaded.muted) ? loaded.muted : [],
    collapsed: loaded.collapsed && typeof loaded.collapsed === "object" ? loaded.collapsed : {},
    order: Array.isArray(loaded.order) ? loaded.order : Array.isArray(loaded.favorites) ? [...loaded.favorites] : [],
    chatOrder: Array.isArray(loaded.chatOrder) ? loaded.chatOrder : [],
    nestFolders: Array.isArray(loaded.nestFolders)
      ? loaded.nestFolders.filter((f) => f && (f.kind === "server" || f.kind === "chat") && typeof f.id === "string").map((f) => ({
          id: f.id,
          name: String(f.name || "Folder").slice(0, 24),
          color: typeof f.color === "string" && f.color.startsWith("#") ? f.color : FOLDER_SWATCHES[0],
          kind: f.kind,
          itemIds: Array.isArray(f.itemIds) ? f.itemIds.filter((id) => typeof id === "string") : [],
        }))
      : [],
    quietSchedules: cleanQuietSchedules(loaded.quietSchedules),
  };
});

function cleanQuietSchedules(raw: unknown): Record<string, SpaceQuietSchedule> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, SpaceQuietSchedule> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const clean = cleanQuietSchedule(v);
    if (clean) out[id] = clean;
  }
  return out;
}

export function setSpaceQuietSchedule(id: string, schedule: SpaceQuietSchedule | null) {
  useSpacePrefs.setState((s) => {
    const next = { ...s.quietSchedules };
    if (schedule) next[id] = schedule;
    else delete next[id];
    return { quietSchedules: next };
  });
  persist();
}

/** Muted by hand OR inside its quiet-hours window right now. */
export function isSpaceEffectivelyMuted(id: string, now = new Date()): boolean {
  const s = useSpacePrefs.getState();
  return s.muted.includes(id) || inQuietWindowImpl(s.quietSchedules[id], now);
}

function persist() {
  saveJSON(KEY, useSpacePrefs.getState());
}

export function toggleFavoriteSpace(id: string) {
  useSpacePrefs.setState((s) => ({
    favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [id, ...s.favorites].slice(0, 40),
  }));
  persist();
}

export function isFavoriteSpace(id: string) {
  return useSpacePrefs.getState().favorites.includes(id);
}

export function toggleMuteSpace(id: string) {
  useSpacePrefs.setState((s) => ({
    muted: s.muted.includes(id) ? s.muted.filter((x) => x !== id) : [...s.muted, id],
  }));
  persist();
}

export function isSpaceMuted(id: string) {
  return useSpacePrefs.getState().muted.includes(id);
}

export function toggleCollapsedCategory(spaceId: string, label: string) {
  useSpacePrefs.setState((s) => {
    const cur = s.collapsed[spaceId] ?? EMPTY_SPACE_LIST;
    const next = cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label];
    return { collapsed: { ...s.collapsed, [spaceId]: next } };
  });
  persist();
}

export function isCategoryCollapsed(spaceId: string, label: string) {
  return (useSpacePrefs.getState().collapsed[spaceId] ?? []).includes(label);
}

function ensureOrder(ids: string[], existing: string[]) {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of existing) {
    if (ids.includes(id) && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  for (const id of ids) {
    if (!seen.has(id)) next.push(id);
  }
  return next;
}

/** Sort by custom `order`, falling back to favorites-first for legacy prefs. */
export function sortSpaces<T extends { id: string }>(list: T[]): T[] {
  const { order, favorites } = useSpacePrefs.getState();
  const rankList = order.length ? order : favorites;
  if (!rankList.length) return list;
  const rank = new Map(ensureOrder(list.map((x) => x.id), rankList).map((id, i) => [id, i]));
  return [...list].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
}

/** Reorder using the visible server list (so ↑↓ matches what you see). Left-click friendly. */
export function moveSpaceInList(ids: string[], id: string, dir: -1 | 1) {
  const list = ensureOrder(ids, useSpacePrefs.getState().order.length ? useSpacePrefs.getState().order : ids);
  const i = list.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  useSpacePrefs.setState({ order: next });
  persist();
  return true;
}

export function sortChats<T extends { id: string }>(list: T[]): T[] {
  const order = useSpacePrefs.getState().chatOrder;
  if (!order.length) return list;
  const rank = new Map(ensureOrder(list.map((x) => x.id), order).map((id, i) => [id, i]));
  return [...list].sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
}

export function createNestFolder(kind: NestFolder["kind"], name = "New folder") {
  const id = `nf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const color = FOLDER_SWATCHES[useSpacePrefs.getState().nestFolders.length % FOLDER_SWATCHES.length];
  const folder: NestFolder = { id, name: name.trim().slice(0, 24) || "New folder", color, kind, itemIds: [] };
  useSpacePrefs.setState((s) => ({ nestFolders: [...s.nestFolders, folder] }));
  persist();
  return id;
}

export function renameNestFolder(id: string, name: string) {
  useSpacePrefs.setState((s) => ({
    nestFolders: s.nestFolders.map((f) => (f.id === id ? { ...f, name: name.trim().slice(0, 24) || f.name } : f)),
  }));
  persist();
}

export function recolorNestFolder(id: string, color: string) {
  if (!color.startsWith("#")) return;
  useSpacePrefs.setState((s) => ({
    nestFolders: s.nestFolders.map((f) => (f.id === id ? { ...f, color } : f)),
  }));
  persist();
}

export function deleteNestFolder(id: string) {
  useSpacePrefs.setState((s) => ({ nestFolders: s.nestFolders.filter((f) => f.id !== id) }));
  persist();
}

/** Put an item in one folder of its kind. Pass null to take it back out. */
export function fileInNestFolder(kind: NestFolder["kind"], itemId: string, folderId: string | null) {
  useSpacePrefs.setState((s) => ({
    nestFolders: s.nestFolders.map((f) => {
      if (f.kind !== kind) return f;
      const without = f.itemIds.filter((id) => id !== itemId);
      if (f.id !== folderId) return { ...f, itemIds: without };
      return { ...f, itemIds: without.includes(itemId) ? without : [...without, itemId] };
    }),
  }));
  persist();
}

export function moveChatInList(ids: string[], id: string, dir: -1 | 1) {
  const list = ensureOrder(ids, useSpacePrefs.getState().chatOrder.length ? useSpacePrefs.getState().chatOrder : ids);
  const i = list.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  useSpacePrefs.setState({ chatOrder: next });
  persist();
  return true;
}
