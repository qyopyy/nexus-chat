"use client";

import { useEffect, useRef, useState } from "react";
import { openRoom, validRoomCode } from "@/lib/room";
import { isConfigured } from "@/lib/supabase";
import { isDirectVideo, videoLink } from "@/lib/subvita";

type Invite = { code: string; src: string };
type Timeline = { position: number; playing: boolean; received: number };

export default function WatchPage() {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [message, setMessage] = useState("Opening room…");
  const [host, setHost] = useState(false);
  const [count, setCount] = useState(0);
  const [share, setShare] = useState("");
  const [blocked, setBlocked] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const publish = useRef<() => void>(() => {});
  useEffect(() => {
    const load = () => {
      const params = new URLSearchParams(location.hash.slice(1));
      const code = params.get("room") || "";
      const src = videoLink(params.get("src") || "");
      setShare("");
      setBlocked(false);
      if (!validRoomCode(code) || !src || !isDirectVideo(src)) {
        setInvite(null);
        setMessage("This invite is incomplete. Ask for a new watch link.");
      } else {
        setInvite({ code, src });
        setMessage("Connecting…");
      }
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);

  useEffect(() => {
    if (!invite) return;
    if (!isConfigured) {
      setMessage("This Nexus instance needs Supabase Realtime to open watch rooms.");
      return;
    }
    const room = openRoom("subvita-watch", invite.code, crypto.randomUUID(), "Viewer", ["timeline", "sync"]);
    let active = true;
    let latest: Timeline | null = null;
    const broadcast = () => {
      const v = player.current;
      if (active && room.isHost() && v && v.readyState >= 1) room.send("timeline", { position: v.currentTime, playing: !v.paused && !v.ended });
    };
    publish.current = broadcast;
    const apply = () => {
      const v = player.current;
      if (!latest || !v || v.readyState < 1 || room.isHost()) return;
      const elapsed = latest.playing ? (performance.now() - latest.received) / 1000 : 0;
      const target = Math.min(v.duration || Infinity, latest.position + elapsed);
      if (Math.abs(v.currentTime - target) > (latest.playing ? 0.8 : 0.15)) v.currentTime = target;
      if (!latest.playing) { v.pause(); setBlocked(false); }
      else if (v.paused && !v.ended) void v.play().then(() => active && setBlocked(false), () => active && setBlocked(true));
    };
    room.on("timeline", p => {
      if (!active || p.from !== room.hostId() || typeof p.position !== "number" || !Number.isFinite(p.position) || p.position < 0 || typeof p.playing !== "boolean") return;
      latest = { position: p.position, playing: p.playing, received: performance.now() };
      apply();
    });
    room.on("sync", broadcast);
    room.onPlayers(players => {
      if (!active) return;
      setCount(players.length);
      setHost(room.isHost());
      if (!room.isHost()) room.send("sync", {});
    });
    room.onStatus(status => { if (active) setMessage(status === "live" ? "Connected" : status === "offline" ? "Offline" : "Reconnecting…"); });
    const timer = window.setInterval(broadcast, 2000);
    const v = player.current;
    v?.addEventListener("loadedmetadata", apply);
    return () => {
      active = false;
      publish.current = () => {};
      clearInterval(timer);
      v?.removeEventListener("loadedmetadata", apply);
      room.leave();
    };
  }, [invite]);

  return <main className="min-h-dvh bg-[#070b14] px-4 py-10 text-white">
    <div className="mx-auto max-w-3xl space-y-4">
      <a href="/" className="text-sm text-white/70">← Nexus chat</a>
      <h1 className="text-2xl font-black">Watch together</h1>
      <p role="status" className="text-sm text-white/70">{message}{invite && count > 0 && ` · ${count} watching`}</p>
      {invite && <>
        <video ref={player} src={invite.src} controls={host} playsInline preload="metadata"
          onPlay={() => publish.current()} onPause={() => publish.current()} onSeeked={() => publish.current()}
          onEnded={() => publish.current()} onError={() => setMessage("The video could not be played on this device.")}
          className="aspect-video w-full rounded-2xl bg-black" />
        {blocked && !host && <button className="rounded-full bg-white px-4 py-2 text-black" onClick={() => {
          void player.current?.play().then(() => setBlocked(false), () => setBlocked(true));
        }}>Tap to join playback</button>}
        <p className="text-sm text-white/70">{host ? "Your play, pause and seek controls update everyone’s player." : "Playback follows the room host."}</p>
        <button className="rounded-full bg-[#7CFF3A] px-4 py-2 font-bold text-black" onClick={async () => {
          try { await navigator.clipboard.writeText(location.href); setShare("Copied"); }
          catch { setShare(location.href); }
        }}>Copy Nexus watch link</button>
        {share === "Copied" ? <span role="status" className="ml-3 text-sm">Link copied</span> : share && <input readOnly aria-label="Nexus watch link" value={share} onFocus={e => e.target.select()} className="w-full rounded bg-white/10 p-2" />}
      </>}
    </div>
  </main>;
}
