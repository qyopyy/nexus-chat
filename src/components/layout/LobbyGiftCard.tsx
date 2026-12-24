"use client";

/** Lobby Christmas gift (December 2026): every signed-in user finds one
 *  wrapped present in the Home lobby. Tapping it unwraps Martin's song
 *  "Main" — nothing downloads or plays before that tap — and the card
 *  then stays as a compact player until the user dismisses it for good.
 *  State is per user on-device (see lib/lobbyGift). */

import { useEffect, useRef, useState } from "react";
import { Gift, Music2, Pause, Play, X } from "lucide-react";
import { useApp } from "@/store/app";
import {
  LOBBY_GIFT_ARTIST,
  LOBBY_GIFT_SRC,
  LOBBY_GIFT_TITLE,
  giftTimeLabel,
  loadLobbyGift,
  nextLobbyGiftState,
  saveLobbyGift,
  type LobbyGiftState,
} from "@/lib/lobbyGift";
import { cn } from "@/lib/utils";

export default function LobbyGiftCard() {
  const me = useApp((s) => s.userId);
  const [state, setState] = useState<LobbyGiftState | null>(null);
  const [opening, setOpening] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (me) setState(loadLobbyGift(me));
  }, [me]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!me || state === null || state === "dismissed") return null;

  const apply = (action: "open" | "dismiss") => {
    const next = nextLobbyGiftState(state, action);
    setState(next);
    saveLobbyGift(me, next);
    return next;
  };

  const open = () => {
    if (state !== "unopened" || opening) return;
    setOpening(true);
    timer.current = setTimeout(() => {
      setOpening(false);
      if (apply("open") === "opened") {
        setFailed(false);
        void audio.current?.play().catch(() => setFailed(true));
      }
    }, 650);
  };

  const dismiss = () => {
    audio.current?.pause();
    setPlaying(false);
    apply("dismiss");
  };

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      setFailed(false);
      void el.play().catch(() => setFailed(true));
    } else {
      el.pause();
    }
  };

  return (
    <div
      className="mx-2 mb-2 rounded-2xl bg-side px-3 py-3 ring-1 ring-white/[.06]"
      style={{ backgroundImage: "linear-gradient(135deg, rgba(193,18,43,.20), rgba(20,120,60,.12) 60%, transparent)" }}
    >
      <audio
        ref={audio}
        src={LOBBY_GIFT_SRC}
        preload="none"
        aria-label={`${LOBBY_GIFT_TITLE} by ${LOBBY_GIFT_ARTIST}`}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onError={() => setFailed(true)}
      />
      {state === "unopened" ? (
        <div className="flex items-center gap-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl bg-[#c1122f] text-white shadow-lg", opening ? "gift-unwrap" : "gift-wiggle")}>
            <Gift className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] leading-snug font-bold">You&apos;ve got a Christmas present — surprise! 🎁</div>
            <div className="text-xs text-sub">A song from {LOBBY_GIFT_ARTIST}, wrapped up for everyone on Nexus.</div>
          </div>
          <button
            type="button"
            onClick={open}
            disabled={opening}
            className="shrink-0 rounded-full bg-[#c1122f] px-3 py-1.5 text-[13px] font-bold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {opening ? "Opening…" : "Open"}
          </button>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-white shadow transition hover:brightness-110"
            >
              {playing ? <Pause className="size-5" /> : <Play className="ml-0.5 size-5" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13px] leading-tight font-bold">
                <Music2 className="size-3.5 shrink-0 text-accent" />
                <span className="truncate">
                  {LOBBY_GIFT_TITLE} · {LOBBY_GIFT_ARTIST}
                </span>
              </div>
              <div className="text-[11px] text-sub">Your Christmas present 🎁 — replay it any time.</div>
            </div>
            <button type="button" onClick={dismiss} aria-label="Dismiss present" className="rounded-md p-1 hover:bg-hover">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="w-9 text-right text-[11px] text-sub tabular-nums">{giftTimeLabel(pos)}</span>
            <input
              type="range"
              min={0}
              max={dur || 0}
              step={0.1}
              value={Math.min(pos, dur || 0)}
              onChange={(e) => {
                const v = Number(e.target.value);
                setPos(v);
                if (audio.current) audio.current.currentTime = v;
              }}
              className="vol flex-1"
              style={{ ["--fill" as string]: `${dur ? (Math.min(pos, dur) / dur) * 100 : 0}%` }}
              aria-label="Seek"
            />
            <span className="w-9 text-[11px] text-sub tabular-nums">{giftTimeLabel(dur)}</span>
          </div>
          {failed && <p className="mt-1.5 text-[11px] text-sub">Couldn&apos;t load the song just now — tap play to try again.</p>}
        </div>
      )}
    </div>
  );
}
