"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

const ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const PTT_KEY = "nx.riftforge.ptt";

/** Room voice. The mic stays closed until the chosen key is held. */
export default function VoiceChat({ code, meId, name }: { code: string; meId: string; name: string }) {
  const [joined, setJoined] = useState(false);
  const [talking, setTalking] = useState(false);
  const [keyName, setKeyName] = useState("KeyV");
  const [arming, setArming] = useState(false);
  const [err, setErr] = useState("");
  const track = useRef<MediaStreamTrack | null>(null);
  const pcs = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audios = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setKeyName(localStorage.getItem(PTT_KEY) || "KeyV");
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    if (!joined || !code || !meId) return;
    let gone = false;
    const mine = track.current;
    const channel = supabase.channel(`riftvoice-${code}`, { config: { broadcast: { self: false }, presence: { key: meId } } });
    const send = (event: string, payload: Record<string, unknown>) => {
      void channel.send({ type: "broadcast", event, payload: { ...payload, from: meId } });
    };
    const ensure = async (other: string, offer: boolean) => {
      if (pcs.current.has(other) || !mine) return;
      const pc = new RTCPeerConnection({ iceServers: ICE });
      pcs.current.set(other, pc);
      pc.addTrack(mine);
      pc.onicecandidate = (e) => {
        if (e.candidate) send("ice", { to: other, candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        const el = document.createElement("audio");
        el.autoplay = true;
        el.srcObject = e.streams[0];
        audios.current?.appendChild(el);
      };
      if (offer) {
        const desc = await pc.createOffer();
        await pc.setLocalDescription(desc);
        send("offer", { to: other, sdp: desc });
      }
    };
    channel.on("broadcast", { event: "offer" }, async ({ payload }) => {
      const p = payload as { from?: string; to?: string; sdp?: RTCSessionDescriptionInit };
      if (p.to !== meId || !p.from || !p.sdp) return;
      await ensure(p.from, false);
      const pc = pcs.current.get(p.from);
      if (!pc) return;
      await pc.setRemoteDescription(p.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send("answer", { to: p.from, sdp: answer });
    });
    channel.on("broadcast", { event: "answer" }, async ({ payload }) => {
      const p = payload as { from?: string; to?: string; sdp?: RTCSessionDescriptionInit };
      if (p.to !== meId || !p.from || !p.sdp) return;
      await pcs.current.get(p.from)?.setRemoteDescription(p.sdp);
    });
    channel.on("broadcast", { event: "ice" }, async ({ payload }) => {
      const p = payload as { from?: string; to?: string; candidate?: RTCIceCandidateInit };
      if (p.to !== meId || !p.from || !p.candidate) return;
      await pcs.current.get(p.from)?.addIceCandidate(p.candidate);
    });
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState() as Record<string, unknown[]>;
      for (const id of Object.keys(state)) {
        if (id !== meId && meId < id) void ensure(id, true);
      }
    });
    void channel.subscribe(async (status) => {
      if (gone || status !== "SUBSCRIBED") return;
      await channel.track({ name });
    });
    const down = (e: KeyboardEvent) => {
      if (e.code !== keyName || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      e.stopPropagation();
      if (mine) mine.enabled = true;
      setTalking(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== keyName) return;
      e.stopPropagation();
      if (mine) mine.enabled = false;
      setTalking(false);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      gone = true;
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      pcs.current.forEach((pc) => pc.close());
      pcs.current.clear();
      void supabase.removeChannel(channel);
    };
  }, [joined, code, meId, name, keyName]);

  const join = async () => {
    setErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const mic = stream.getAudioTracks()[0];
      if (!mic) throw new Error("No microphone");
      mic.enabled = false;
      track.current = mic;
      setJoined(true);
    } catch {
      setErr("Allow the microphone to join voice.");
    }
  };

  const listen = () => {
    setArming(true);
    const once = (e: KeyboardEvent) => {
      e.preventDefault();
      setKeyName(e.code);
      try {
        localStorage.setItem(PTT_KEY, e.code);
      } catch {
        /* private mode */
      }
      setArming(false);
      window.removeEventListener("keydown", once, true);
    };
    window.addEventListener("keydown", once, true);
  };

  return (
    <div className="rounded-2xl bg-white/10 p-3 text-sm">
      <div className="font-bold">Voice</div>
      <p className="mt-1 text-xs text-white/50">Hold {keyName.replace("Key", "")} to talk. The mic is closed the rest of the time.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {!joined ? (
          <button type="button" onClick={() => void join()} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black">Join voice</button>
        ) : (
          <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${talking ? "bg-emerald-400 text-black" : "bg-white/15"}`}>{talking ? "Talking" : "Muted"}</span>
        )}
        <button type="button" onClick={listen} className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">{arming ? "Press any key" : "Set push-to-talk key"}</button>
        {joined && (
          <button
            type="button"
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold"
            onPointerDown={(e) => { e.preventDefault(); if (track.current) track.current.enabled = true; setTalking(true); }}
            onPointerUp={() => { if (track.current) track.current.enabled = false; setTalking(false); }}
            onPointerCancel={() => { if (track.current) track.current.enabled = false; setTalking(false); }}
            onPointerLeave={() => { if (track.current) track.current.enabled = false; setTalking(false); }}
          >
            Hold to talk
          </button>
        )}
      </div>
      {err && <p className="mt-2 text-xs text-amber-200">{err}</p>}
      <div ref={audios} className="hidden" />
    </div>
  );
}
