"use client";

import { useEffect, useState } from "react";
import { newRoomCode, openRoom } from "@/lib/room";
import { tvCmd, videoLink } from "@/lib/subvita";
import { applyTvCmd } from "@/lib/tvPad";
import { useApp } from "@/store/app";

/** On Apple TV, show a code the phone uses as a controller. */
export default function TvHint() {
  const [tv, setTv] = useState(false);
  const [code, setCode] = useState("");
  const [phones, setPhones] = useState(0);

  useEffect(() => {
    const on = /NexusTV|Apple\s?TV/i.test(navigator.userAgent);
    if (!on) return;
    document.documentElement.classList.add("nx-tv");
    const next = newRoomCode();
    setCode(next);
    setTv(true);
    const me = useApp.getState().userId || `tv-${next}`;
    const room = openRoom("tv", next, me, "Apple TV", ["pad", "link"]);
    room.onPlayers((list) => setPhones(Math.max(0, list.length - 1)));
    room.on("pad", (payload) => {
      const cmd = tvCmd(payload.cmd);
      if (cmd) applyTvCmd(cmd);
    });
    room.on("link", (payload) => {
      const nextUrl = videoLink(String(payload.url || ""));
      if (!nextUrl) return;
      sessionStorage.setItem("nx.subvita.url", nextUrl);
      window.dispatchEvent(new CustomEvent("nx-subvita-link", { detail: nextUrl }));
      useApp.setState({ hub: "apps", appsTool: "subvita", mobileTab: "apps" });
    });
    return () => room.leave();
  }, []);

  if (!tv) return null;
  return (
    <div className="pointer-events-none fixed top-4 left-4 z-[80] rounded-2xl bg-black/75 px-4 py-3 text-white">
      <div className="text-xs font-bold tracking-widest text-white/60">PHONE REMOTE</div>
      <div className="font-mono text-3xl font-black tracking-[0.2em]" data-i18n-skip>{code}</div>
      <div className="text-xs text-white/70">{phones > 0 ? `${phones} phone linked` : "Open Subvita on your phone and type this code"}</div>
    </div>
  );
}
