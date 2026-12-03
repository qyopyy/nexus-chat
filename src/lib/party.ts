"use client";

// A six-digit party that stays up while you move between Nexus apps.
// The earliest person in the room is the leader and can remove someone.

import { create } from "zustand";
import { newRoomCode, openRoom, validRoomCode, type Room, type RoomPlayer } from "./room";

const KEY = "nx.party";

type Party = {
  code: string;
  open: boolean;
  players: RoomPlayer[];
  note: string;
  room: Room | null;
  setOpen: (v: boolean) => void;
  create: (me: string, name: string) => void;
  join: (code: string, me: string, name: string) => void;
  leave: () => void;
  kick: (id: string) => void;
};

function remember(code: string) {
  try {
    if (code) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export function savedPartyCode() {
  try {
    const code = localStorage.getItem(KEY) ?? "";
    return validRoomCode(code) ? code : "";
  } catch {
    return "";
  }
}

export const useParty = create<Party>((set, get) => {
  const drop = (note = "") => {
    get().room?.leave();
    remember("");
    set({ room: null, code: "", players: [], note });
  };
  const start = (code: string, me: string, name: string) => {
    get().room?.leave();
    const room = openRoom("party", code, me, name, ["kick", "pos", "rider"]);
    room.onPlayers((players) => set({ players }));
    room.on("kick", (p) => {
      if (String(p.to) === me) drop("The party leader removed you.");
    });
    remember(code);
    set({ room, code, note: "", players: [{ id: me, name, joined: Date.now() }] });
  };
  return {
    code: "",
    open: false,
    players: [],
    note: "",
    room: null,
    setOpen: (open) => set({ open }),
    create: (me, name) => start(newRoomCode(), me, name),
    join: (raw, me, name) => {
      const code = raw.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6);
      if (!validRoomCode(code)) {
        set({ note: "A party code is 6 letters or numbers." });
        return;
      }
      start(code, me, name);
    },
    leave: () => drop(),
    kick: (id) => {
      const room = get().room;
      if (!room?.isHost() || id === room.me) return;
      room.send("kick", { to: id });
    },
  };
});
