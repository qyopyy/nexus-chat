"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Mic, MicOff } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { sendFriendRequest } from "@/lib/data";
import { useApp } from "@/store/app";
import { useGames } from "@/store/games";
import RoomInvite from "@/components/games/RoomInvite";

type Line = { id: string; name: string; text: string; at: number };

/** Nexus lobby for Fractured Stick: the same room code, chat, and mic as the game. */
export default function SouthParkNexus({ onBack }: { onBack: () => void }) {
  const pending = useGames((s) => (s.joinGame === "southpark" ? s.joinCode : null));
  const name = useApp((s) => s.profiles[s.userId ?? ""]?.display_name || "New Kid");
  const [code, setCode] = useState(pending || "");
  const [live, setLive] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [friend, setFriend] = useState("");
  const [note, setNote] = useState("");
  const [mic, setMic] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const meRef = useRef("");
  const streamRef = useRef<MediaStream | null>(null);
  const pcs = useRef(new Map<string, RTCPeerConnection>());

  useEffect(() => {
    if (!live) return;
    const me = useApp.getState().userId || crypto.randomUUID();
    meRef.current = me;
    const joined = Date.now();
    const signal = (to: string, kind: string, data: unknown) => {
      void channelRef.current?.send({ type: "broadcast", event: "sig", payload: { from: me, to, kind, data } });
    };
    const peer = (id: string) => {
      const existing = pcs.current.get(id);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pcs.current.set(id, pc);
      streamRef.current?.getTracks().forEach((t) => pc.addTrack(t, streamRef.current!));
      pc.onicecandidate = (ev) => { if (ev.candidate) signal(id, "ice", ev.candidate); };
      pc.ontrack = (ev) => {
        const el = new Audio();
        el.autoplay = true;
        el.srcObject = ev.streams[0];
      };
      return pc;
    };
    const ch = supabase.channel(`southpark-${live}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: me } },
    });
    channelRef.current = ch;
    ch.on("broadcast", { event: "chat" }, ({ payload }) => {
      const line = payload as Line;
      if (!line?.text || line.id === me) return;
      setLines((list) => [...list, line].slice(-40));
    });
    ch.on("broadcast", { event: "sig" }, ({ payload }) => {
      const msg = payload as { from: string; to: string; kind: string; data: RTCSessionDescriptionInit | RTCIceCandidateInit };
      if (!msg || msg.to !== me) return;
      void (async () => {
        const pc = peer(msg.from);
        if (msg.kind === "offer") {
          await pc.setRemoteDescription(msg.data as RTCSessionDescriptionInit);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          signal(msg.from, "answer", answer);
        } else if (msg.kind === "answer") await pc.setRemoteDescription(msg.data as RTCSessionDescriptionInit);
        else if (msg.kind === "ice") await pc.addIceCandidate(msg.data as RTCIceCandidateInit).catch(() => undefined);
      })();
    });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState() as Record<string, { joined?: number }[]>;
      for (const [id, metas] of Object.entries(state)) {
        if (id === me || pcs.current.has(id)) continue;
        if (joined <= (metas[0]?.joined || 0) && streamRef.current) {
          void (async () => {
            const pc = peer(id);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            signal(id, "offer", offer);
          })();
        }
      }
    });
    void ch.subscribe((state) => {
      if (state === "SUBSCRIBED") void ch.track({ name, joined });
    });
    return () => {
      channelRef.current = null;
      pcs.current.forEach((pc) => pc.close());
      pcs.current.clear();
      void supabase.removeChannel(ch);
    };
  }, [live, name]);

  const say = () => {
    const text = draft.trim();
    if (!text || !live || !channelRef.current) return;
    const line = { id: meRef.current, name, text: text.slice(0, 180), at: Date.now() };
    setLines((list) => [...list, line].slice(-40));
    setDraft("");
    void channelRef.current.send({ type: "broadcast", event: "chat", payload: line });
  };

  const toggleMic = async () => {
    if (mic) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setMic(false);
      return;
    }
    streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    setMic(true);
    setNote("Microphone is open in this room.");
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b1220] text-white">
      <header className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <div>
          <div className="font-black">Fractured Stick</div>
          <div className="text-xs text-white/60">Same Nexus account, invite code, chat, and mic as the game.</div>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {live ? <RoomInvite game="southpark" code={live} /> : null}
        <div className="flex gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="Invite code" className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 font-mono tracking-widest" />
          <button type="button" className="rounded-full bg-white px-4 py-2 text-sm font-black text-black" onClick={() => setLive(code.replace(/[^A-Z0-9]/g, "").slice(0, 6) || live)}>
            Join
          </button>
        </div>
        <p className="text-sm text-white/70">Enter this code in Fractured Stick under Play online. Your New Kid walks the town there. Chat and the microphone use this room.</p>
        <div className="flex gap-2">
          <input value={friend} onChange={(e) => setFriend(e.target.value)} placeholder="Nexus username" className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2" />
          <button
            type="button"
            className="rounded-full bg-white/15 px-3 py-2 text-sm font-bold"
            onClick={() => void sendFriendRequest(friend).then((err) => setNote(err || `Friend request sent to ${friend}`))}
          >
            Friend request
          </button>
        </div>
        {note ? <p className="text-sm text-amber-200">{note}</p> : null}
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-white/5 p-2 text-sm">
          {lines.length === 0 ? <p className="text-white/50">No messages yet.</p> : lines.map((l) => <p key={l.at + l.id}>{l.name}: {l.text}</p>)}
        </div>
        <div className="flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") say(); }} placeholder="Chat" className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2" />
          <button type="button" className="rounded-full bg-white px-3 py-2 text-sm font-black text-black" onClick={say}>Send</button>
          <button type="button" className="grid size-10 place-items-center rounded-full bg-white/15" onClick={() => void toggleMic()} aria-label="Microphone">
            {mic ? <Mic className="size-4" /> : <MicOff className="size-4" />}
          </button>
        </div>
        {mic ? <p className="text-xs text-white/60">Turn the mic on inside Fractured Stick too. Both sides join the same room, then the game opens the microphone for voice.</p> : null}
      </div>
    </div>
  );
}
