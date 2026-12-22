"use client";

// Friend notes & nicknames (1.50.0): private, per-device annotations on other
// users — a nickname only you see (shown instead of their display name) and a
// free-text note on their profile card. Never leaves this device.

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type FriendNoteEntry = {
  nickname?: string;
  note?: string;
};

export type FriendNotesState = {
  byUser: Record<string, FriendNoteEntry>;
  setEntry: (userId: string, entry: FriendNoteEntry) => void;
  clearEntry: (userId: string) => void;
};

export const MAX_NICKNAME_CHARS = 32;
export const MAX_NOTE_CHARS = 500;

/** Coerce anything into a safe entry; returns null when nothing usable remains. */
export function sanitizeEntry(raw: unknown): FriendNoteEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<FriendNoteEntry>;
  const out: FriendNoteEntry = {};
  if (typeof r.nickname === "string" && r.nickname.trim()) out.nickname = r.nickname.trim().slice(0, MAX_NICKNAME_CHARS);
  if (typeof r.note === "string" && r.note.trim()) out.note = r.note.trim().slice(0, MAX_NOTE_CHARS);
  return Object.keys(out).length > 0 ? out : null;
}

export function nicknameFor(byUser: Record<string, FriendNoteEntry>, userId: string): string | null {
  const n = byUser[userId]?.nickname;
  return typeof n === "string" && n.trim() ? n : null;
}

export function noteFor(byUser: Record<string, FriendNoteEntry>, userId: string): string | null {
  const n = byUser[userId]?.note;
  return typeof n === "string" && n.trim() ? n : null;
}

export const useFriendNotes = create<FriendNotesState>()(
  persist(
    (set) => ({
      byUser: {},
      setEntry: (userId, entry) =>
        set((s) => {
          const clean = sanitizeEntry(entry);
          const byUser = { ...s.byUser };
          if (clean) byUser[userId] = clean;
          else delete byUser[userId];
          return { byUser };
        }),
      clearEntry: (userId) =>
        set((s) => {
          const byUser = { ...s.byUser };
          delete byUser[userId];
          return { byUser };
        }),
    }),
    {
      name: "nexus.friendNotes",
      version: 1,
      partialize: (s) => ({ byUser: s.byUser }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as { byUser?: Record<string, unknown> };
        const byUser: Record<string, FriendNoteEntry> = {};
        if (p.byUser && typeof p.byUser === "object") {
          for (const [id, entry] of Object.entries(p.byUser)) {
            const clean = sanitizeEntry(entry);
            if (clean) byUser[id] = clean;
          }
        }
        return { ...current, byUser };
      },
    },
  ),
);
