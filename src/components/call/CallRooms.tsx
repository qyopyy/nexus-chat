"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import { joinCall, prepareCallCapture, releaseCallCapture, unlockCallAudio } from "@/lib/call";
import { schemaNotReady } from "@/lib/callAccess";
import { openConversation, refreshChatList } from "@/lib/data";
import { useApp } from "@/store/app";

type Room = { id: string; name: string; host: string; owned: boolean; server_name: string | null; admitted: boolean };
const field = "w-full rounded-lg bg-input p-2 text-sm";
const button = "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const validPin = (s: string) => /^[0-9]{4}$/.test(s);
const UNAVAILABLE = "PIN call rooms aren't available on this account yet.";

function roomError(error: { code?: string; message?: string } | null, fallback: string) {
  if (schemaNotReady(error)) return UNAVAILABLE;
  const message = error?.message ?? "";
  if (message && message.length < 160 && !/sql|syntax|postgres|pgrst|column |relation /i.test(message)) return message;
  return fallback;
}

export default function CallRooms({ source, onClose }: { source: string | null; onClose: () => void }) {
  const user = useApp(s => s.userId);
  const [enabled, setEnabled] = useState(false);
  const [serverCalls, setServerCalls] = useState(false);
  const [installed, setInstalled] = useState(true);
  const spaces = useApp(s => s.spaces);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [server, setServer] = useState("");
  const [name, setName] = useState("");
  const [createPin, setCreatePin] = useState("");
  const [selected, setSelected] = useState("");
  const [guest, setGuest] = useState("");
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const room = rooms.find(r => r.id === selected);
  const reload = useCallback(async () => {
    if (!user) return;
    const pref = await supabase.from("user_privacy").select("pin_calls_enabled,server_call_join").eq("user_id",user).maybeSingle();
    if (pref.error) {
      if (schemaNotReady(pref.error)) { setInstalled(false); setEnabled(false); setServerCalls(false); setRooms([]); return; }
      throw new Error("Couldn't load call rooms. Try again.");
    }
    setInstalled(true);
    const pinOn = !!pref.data?.pin_calls_enabled;
    setEnabled(pinOn);
    setServerCalls(pinOn && !!pref.data?.server_call_join);
    if (!pinOn) { setRooms([]); return; }
    const { data, error } = await supabase.rpc("pin_call_list");
    if (error) {
      if (schemaNotReady(error)) { setInstalled(false); setEnabled(false); setRooms([]); return; }
      throw new Error("Couldn't load call rooms. Try again.");
    }
    setRooms(data || []);
  }, [user]);
  useEffect(() => {
    const refresh = () => { void reload().catch(e => setError(e.message)).finally(() => setLoading(false)); };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [reload]);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError(e instanceof Error ? roomError({ message: e.message }, "Call request failed. Try again.") : "Call request failed. Try again."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function create() {
    const {data,error} = await supabase.rpc("pin_call_create", {p_source: source, p_server: server || null, p_pin: createPin, p_name: name});
    if (error) throw new Error(roomError(error, "Couldn't create that room."));
    setCreatePin(""); setName(""); setPin(""); setGuest(""); await reload(); setSelected(data);
    setMessage("Room created. Share the PIN privately with the people joining.");
    void refreshChatList();
  }
  async function enter() {
    if (!room) return;
    prepareCallCapture(false);
    unlockCallAudio();
    const {data,error} = await supabase.rpc("pin_call_join", {p_room: room.id, p_pin: pin});
    if (error || data !== "ok") {
      await releaseCallCapture();
      throw new Error(error ? roomError(error, "Couldn't join that room.") : data || "Room unavailable");
    }
    await refreshChatList(); onClose(); openConversation(room.id,null); await joinCall(room.id);
  }
  return createPortal(<Modal open title="Call rooms" onClose={onClose}>
    <div className="max-h-[70dvh] space-y-4 overflow-y-auto text-txt">
      {!installed && !loading && <p role="status">{UNAVAILABLE}</p>}
      {installed && !enabled && <p role="status">{loading ? "Loading…" : "Enable PIN-protected calls in Settings → Privacy & Safety to use call rooms."}</p>}
      {enabled && <>
      <details className="rounded-lg bg-side p-3" open={!rooms.length && !loading || undefined}>
        <summary className="cursor-pointer font-semibold">Create a PIN call</summary>
        <div className="mt-2 space-y-2">
          <input className={field} aria-label="Room name" maxLength={64} placeholder="Group call name" value={name} onChange={e => setName(e.target.value)} />
          <select className={field} aria-label="Who can join" value={serverCalls ? server : ""} onChange={e => setServer(e.target.value)}>
            <option value="">Invited people only</option>
            {serverCalls && spaces.map(s => <option key={s.id} value={s.id}>{s.name} members with the PIN</option>)}
          </select>
          {!serverCalls && <p className="text-xs text-sub">Server rooms stay off until you turn on Connected server calls in Settings → Privacy &amp; Safety.</p>}
          <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} className={field} aria-label="Create four-digit PIN" placeholder="Choose a four-digit PIN" value={createPin} onChange={e => setCreatePin(e.target.value.replace(/\D/g,""))} />
          <p className="text-xs text-sub">Joining adds the person to a separate group chat. Entry closes after four hours.</p>
          <button type="button" className={button} disabled={busy || !validPin(createPin)} onClick={() => void run(create)}>Create room</button>
        </div>
      </details>
      <label className="block text-sm font-semibold">Your calls and invitations
        <select className={field} value={room?.id || ""} onChange={e => { setSelected(e.target.value); setPin(""); setGuest(""); setMessage(""); setError(""); }}>
          <option value="">{loading ? "Loading…" : rooms.length ? "Select a room" : "No open calls"}</option>
          {rooms.map(r => <option key={r.id} value={r.id}>{r.name} · @{r.host} · {r.server_name || "Invite only"}</option>)}
        </select>
      </label>
      {room && <div className="space-y-2">
        {room.owned && !room.server_name && <div className="flex gap-2">
          <input aria-label="Invite by username" className={field} placeholder="Friend or group member @username" value={guest} onChange={e => setGuest(e.target.value)} />
          <button className={button} disabled={busy || !guest.trim()} onClick={() => void run(async () => {
            const {error} = await supabase.rpc("pin_call_invite", {p_room: room.id, p_username: guest});
            if (error) throw new Error(roomError(error, "Couldn't send that invitation."));
            setMessage("Invitation sent to " + guest + ". Share the PIN separately."); setGuest("");
          })}>Invite</button>
        </div>}
        {!room.admitted && <input type="password" inputMode="numeric" maxLength={4} autoComplete="off" aria-label="Join PIN" placeholder="Enter the host’s PIN" className={field} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g,""))} />}
        <button className={button} disabled={busy || (!room.admitted && !validPin(pin))} onClick={() => void run(enter)}>Join call</button>
        {room.owned && <button className="ml-3 text-sm underline" disabled={busy} onClick={() => void run(async () => {
          const {error} = await supabase.rpc("pin_call_close", {p_room: room.id}); if (error) throw new Error(roomError(error, "Couldn't close that room."));
          await reload(); setSelected(""); setMessage("Room closed to new connections.");
        })}>Close entry</button>}
      </div>}
      </>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {error && <p role="alert" className="text-sm text-dnd">{error}</p>}
    </div>
  </Modal>,document.body);
}
