"use client";

import { useEffect, useState } from "react";
import { savedPartyCode, useParty } from "@/lib/party";
import { useApp } from "@/store/app";

/** Party code on every Nexus screen. Nexus Link stays the bio pages. */
export default function PartyDock() {
  const me = useApp((s) => s.userId);
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "Player") ?? "Player");
  const open = useParty((s) => s.open);
  const code = useParty((s) => s.code);
  const players = useParty((s) => s.players);
  const note = useParty((s) => s.note);
  const room = useParty((s) => s.room);
  const setOpen = useParty((s) => s.setOpen);
  const create = useParty((s) => s.create);
  const join = useParty((s) => s.join);
  const leave = useParty((s) => s.leave);
  const kick = useParty((s) => s.kick);
  const [typed, setTyped] = useState("");
  const leader = room?.isHost() ?? false;

  useEffect(() => {
    if (!me || code) return;
    const saved = savedPartyCode();
    if (saved) join(saved, me, name);
  }, [me, name, code, join]);

  if (!me) return null;
  return (
    <div className="fixed right-3 bottom-[4.5rem] z-[70] md:bottom-4">
      {open && (
        <div className="mb-2 w-72 rounded-2xl bg-[#0c1220] p-3 text-white shadow-2xl ring-1 ring-white/15">
          <div className="text-sm font-black">Nexus Party</div>
          <p className="mt-1 text-[11px] text-white/55">A six-digit code to bring someone into the same party from any Nexus app. The first person in is the leader.</p>
          {code ? (
            <>
              <div className="mt-2 font-mono text-2xl tracking-[0.28em]">{code}</div>
              <ul className="mt-2 space-y-1 text-sm">
                {players.map((p, i) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-2 py-1">
                    <span className="truncate">{p.name}{i === 0 ? " · Leader" : ""}{p.id === me ? " · You" : ""}</span>
                    {leader && p.id !== me && (
                      <button type="button" onClick={() => kick(p.id)} className="text-xs font-bold text-rose-300">Kick</button>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={leave} className="mt-2 w-full rounded-full bg-white/15 py-2 text-xs font-bold">Leave party</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => create(me, name)} className="mt-2 w-full rounded-full bg-white py-2 text-xs font-bold text-black">Create party</button>
              <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); join(typed, me, name); }}>
                <input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} placeholder="CODE" maxLength={6} className="min-w-0 flex-1 rounded-xl bg-black/40 px-2 py-2 font-mono tracking-widest" />
                <button type="submit" className="rounded-full bg-cyan-300 px-3 text-xs font-bold text-black">Join</button>
              </form>
            </>
          )}
          {note && <p className="mt-2 text-xs text-amber-200">{note}</p>}
        </div>
      )}
      <button type="button" onClick={() => setOpen(!open)} className="ml-auto block rounded-full bg-cyan-300 px-4 py-2 text-sm font-black text-black shadow-lg">
        {code ? `Party ${code}` : "Party"}
      </button>
    </div>
  );
}
