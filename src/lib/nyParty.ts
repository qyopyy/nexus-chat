/**
 * New Year Countdown Party Room (slate 2026-12-23) — a LOCAL party room:
 * a live countdown to Jan 1 in the device's timezone, a shared playlist
 * of song titles kept on this device, and a confetti moment at zero.
 * The "party code" is just a label for your invite text — rooms are NOT
 * synced across devices, and the UI says so honestly.
 */

export type PartySong = { id: string; title: string; addedBy: string };

export type PartyRoom = {
  id: string;
  name: string;
  /** label-only code shown on invites, e.g. "NYE-7K2P" */
  code: string;
  songs: PartySong[];
  createdAt: number;
};

let seq = 0;
export function partyId(): string {
  seq += 1;
  return `ny${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function makePartyCode(rng: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let body = "";
  for (let i = 0; i < 4; i++) body += alphabet[Math.floor(rng() * alphabet.length)];
  return `NYE-${body}`;
}

export function emptyRoom(name = "New Year's Eve Party"): PartyRoom {
  return { id: partyId(), name, code: makePartyCode(), songs: [], createdAt: Date.now() };
}

/** Next Jan 1 00:00 local time strictly after `now`. */
export function nextNewYear(now: Date = new Date()): Date {
  const jan1ThisYear = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  if (now.getTime() < jan1ThisYear.getTime()) return jan1ThisYear;
  // On/after Jan 1 00:00, the party target is next year's Jan 1 —
  // except during Jan 1 itself, when "now" IS the moment (see partyPhase).
  return new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
}

export type PartyPhase = "countdown" | "midnight";

export type CountdownParts = {
  phase: PartyPhase;
  targetYear: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
};

/**
 * Countdown state at `now`: "midnight" for the first hour of Jan 1
 * (the confetti window), otherwise counting down to the next Jan 1.
 */
export function countdownParts(now: Date = new Date()): CountdownParts {
  const isJan1 = now.getMonth() === 0 && now.getDate() === 1;
  if (isJan1 && now.getHours() === 0) {
    return { phase: "midnight", targetYear: now.getFullYear(), days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }
  const target = nextNewYear(now);
  const totalSeconds = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  return {
    phase: "countdown",
    targetYear: target.getFullYear(),
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalSeconds,
  };
}

export function inviteText(room: PartyRoom): string {
  return [
    `🎉 You're invited: ${room.name}`,
    `Party label: ${room.code}`,
    `We count down to midnight together — playlist so far: ${room.songs.length} song${room.songs.length === 1 ? "" : "s"}.`,
    ...(room.songs.slice(0, 5).map((s, i) => `  ${i + 1}. ${s.title}${s.addedBy ? ` (via ${s.addedBy})` : ""}`)),
    "",
    "Note: this room lives on the host's device in Nexus — the label is for fun, rooms aren't synced between phones yet.",
  ].join("\n");
}

const KEY = "nexus.nyParty.v1";

export function loadRooms(): PartyRoom[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as PartyRoom[];
    return Array.isArray(arr) ? arr.filter((r) => r && typeof r.id === "string" && Array.isArray(r.songs)) : [];
  } catch {
    return [];
  }
}

export function saveRooms(rooms: PartyRoom[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rooms.slice(0, 10)));
  } catch {
    /* storage full/blocked */
  }
}
