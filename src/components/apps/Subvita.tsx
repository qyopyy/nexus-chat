"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { newRoomCode, openRoom, validRoomCode, type Room } from "@/lib/room";
import { isDirectVideo, tvCmd, videoLink, type TvCmd } from "@/lib/subvita";
import { applyTvCmd } from "@/lib/tvPad";
import { useApp } from "@/store/app";

const LINK_KEY = "nx.subvita.url";

/** Play a video from a link you paste, or drive the Apple TV from this phone. */
export default function Subvita({ onBack }: { onBack: () => void }) {
  const name = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name : "") || "Phone");
  const [raw, setRaw] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [code, setCode] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const saved = sessionStorage.getItem(LINK_KEY);
    if (saved) setUrl(saved);
    const onLink = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (typeof next === "string") setUrl(next);
    };
    window.addEventListener("nx-subvita-link", onLink);
    return () => window.removeEventListener("nx-subvita-link", onLink);
  }, []);

  useEffect(() => {
    if (!room) return;
    room.onReady(() => setLive(true));
    room.on("pad", (payload) => {
      const cmd = tvCmd(payload.cmd);
      if (cmd) applyTvCmd(cmd);
    });
    room.on("link", (payload) => {
      const next = videoLink(String(payload.url || ""));
      if (!next) return;
      sessionStorage.setItem(LINK_KEY, next);
      setUrl(next);
    });
    return () => room.leave();
  }, [room]);

  const play = () => {
    const next = videoLink(raw);
    if (!next) {
      setProblem("Paste a full http or https link.");
      return;
    }
    setProblem("");
    sessionStorage.setItem(LINK_KEY, next);
    setUrl(next);
  };

  const join = () => {
    const next = code.trim().toUpperCase();
    if (!validRoomCode(next)) {
      setProblem("The TV code is 6 letters.");
      return;
    }
    setProblem("");
    const me = useApp.getState().userId || `phone-${newRoomCode()}`;
    setRoom(openRoom("tv", next, me, name, ["pad", "link"]));
  };

  const send = (cmd: TvCmd) => room?.send("pad", { cmd });
  const sendLink = () => {
    const next = videoLink(raw);
    if (!next || !room) {
      setProblem("Join the TV code, then paste a link.");
      return;
    }
    room.send("link", { url: next });
    setProblem("");
  };

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-1 flex-col bg-[#070b14] text-white">
      <div className="flex items-center gap-3 px-4 pt-4">
        <button type="button" onClick={onBack} className="grid size-10 place-items-center rounded-full bg-white/10" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <div>
          <h2 className="text-lg font-black">Subvita</h2>
          <p className="text-xs text-white/60">Paste a video link. It plays here, and the phone can send it to the Apple TV.</p>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="overflow-hidden rounded-2xl bg-black">
          {url && isDirectVideo(url) ? (
            <video key={url} src={url} controls autoPlay playsInline className="aspect-video w-full bg-black" />
          ) : url ? (
            <iframe title="Custom link" src={url} sandbox="allow-scripts allow-presentation allow-forms" className="aspect-video w-full bg-black" />
          ) : (
            <div className="grid aspect-video place-items-center text-sm text-white/50">No link yet</div>
          )}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); play(); }}>
          <input value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="https://…" className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm outline-none" />
          <button type="submit" className="rounded-full bg-[#7CFF3A] px-4 py-2 text-sm font-black text-black">Play</button>
        </form>
        <section className="rounded-2xl bg-white/10 p-3">
          <h3 className="text-sm font-black">Phone controller</h3>
          <p className="mt-1 text-xs text-white/60">On the Apple TV, the code is in the corner. Type it here. The pad moves and clicks on the TV.</p>
          <div className="mt-3 flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={6} placeholder="TV code" className="w-32 rounded-xl bg-black/40 px-3 py-2 font-mono text-sm tracking-widest outline-none" data-i18n-skip />
            <button type="button" onClick={join} className="rounded-full bg-white px-4 py-2 text-sm font-black text-black">{live ? "Linked" : "Link"}</button>
            <button type="button" onClick={sendLink} disabled={!live} className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold disabled:opacity-40">Send link</button>
          </div>
          <div className="mx-auto mt-4 grid w-48 grid-cols-3 gap-2">
            <span />
            <Pad label="Up" onPress={() => send("up")} />
            <span />
            <Pad label="Left" onPress={() => send("left")} />
            <Pad label="OK" onPress={() => send("select")} />
            <Pad label="Right" onPress={() => send("right")} />
            <Pad label="Back" onPress={() => send("menu")} />
            <Pad label="Down" onPress={() => send("down")} />
            <Pad label="Play" onPress={() => send("play")} />
          </div>
          <button type="button" onClick={() => send("pause")} disabled={!live} className="mt-2 w-full rounded-full bg-white/15 py-2 text-sm font-bold disabled:opacity-40">Pause</button>
        </section>
        {problem && <p className="text-sm text-red-300">{problem}</p>}
      </div>
    </div>
  );
}

function Pad({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button type="button" onClick={onPress} className="rounded-2xl bg-white py-3 text-xs font-black text-black">
      {label}
    </button>
  );
}
