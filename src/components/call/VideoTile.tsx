"use client";

import { useEffect, useRef, useState } from "react";
import { HeadphoneOff, Maximize, MicOff, Monitor, PictureInPicture2, Volume2, VolumeX } from "lucide-react";
import { useApp } from "@/store/app";
import { useCall } from "@/lib/call";
import { syncSharedQueue } from "@/lib/handQueue";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import VolumeMenu from "./VolumeMenu";
import ScreenVolumeControl from "./ScreenVolumeControl";

export type Tile = {
  key: string;
  userId: string;
  kind: "cam" | "screen";
  stream: MediaStream | null;
  isMe: boolean;
  speaking: boolean;
  muted: boolean;
  deafened: boolean;
  connecting?: boolean;
};

export default function VideoTile({
  tile,
  focused,
  compact,
  onClick,
}: {
  tile: Tile;
  focused?: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const profile = useApp((s) => s.profiles[tile.userId]);
  const localMuted = useCall((s) => !!s.localMutes[tile.userId]);
  const volume = useCall((s) => s.userVolumes[tile.userId] ?? 1);
  const stat = useCall((s) => s.peerStats[tile.userId]);
  const screenAdjusted = useCall((s) => (s.screenVolumes[tile.userId] ?? 1) !== 1 || !!s.screenMutes[tile.userId]);
  const lowBandwidth = useCall((s) => s.settings.lowBandwidth);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [screenZoom, setScreenZoom] = useState(1);
  const pipOk = typeof document !== "undefined" && "pictureInPictureEnabled" in document && !!document.pictureInPictureEnabled;

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    // low-bandwidth: don't attach remote streams at all, so nothing decodes
    const stream = lowBandwidth && !tile.isMe ? null : tile.stream;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => {});
  }, [tile.stream, lowBandwidth, tile.isMe]);

  // Low-bandwidth mode (v1.70.0): remote video isn't rendered on this
  // client (avatar instead) — audio keeps flowing through the call graph.
  const videoPaused = lowBandwidth && !tile.isMe;
  const hasVideo = !!tile.stream && !videoPaused;
  const avatarOn = useCall((s) => s.avatarOn);
  const mirrorSelf = useCall((s) => s.settings.mirrorSelf !== false);
  const hand = useCall((s) => (tile.kind !== "cam" ? false : tile.isMe ? s.myHand : !!s.participants[tile.userId]?.hand));
  const myId = useApp((s) => s.userId);
  const myHand = useCall((s) => s.myHand);
  const raisedKey = useCall((s) => Object.values(s.participants).filter((x) => x.hand).map((x) => x.id).sort().join(","));
  // queue position for the raised-hand badge (shared singleton, kept cheap + guarded)
  let handPos: number | null = null;
  if (hand) {
    try {
      const ids = [...(raisedKey ? raisedKey.split(",") : []), ...(myHand && myId ? [myId] : [])].sort();
      const i = syncSharedQueue(ids).indexOf(tile.userId);
      handPos = i >= 0 ? i + 1 : null;
    } catch {
      handPos = null;
    }
  }
  const remotePingTest = useCall((s) => (tile.isMe ? false : !!s.participants[tile.userId]?.pingTest));
  const mirror = tile.isMe && tile.kind === "cam" && !avatarOn && mirrorSelf; // V-Avatar already moves like a reflection
  const name = tile.isMe ? `${profile?.display_name ?? "You"}` : profile?.display_name ?? "…";

  return (
    <div
      ref={box}
      onClick={onClick}
      onContextMenu={(e) => {
        if (tile.isMe) return;
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      className={cn(
        "nexus-tile group relative flex h-full w-full cursor-pointer items-center justify-center overflow-hidden rounded-xl bg-[#232428] transition-shadow",
        tile.speaking && tile.kind === "cam" ? "ring-[3px] ring-ok" : "ring-0",
        compact && "rounded-lg",
      )}
      style={!hasVideo ? { background: `radial-gradient(circle at 50% 40%, ${profile?.avatar_color ?? "#5865f2"}55, #1e1f22 70%)` } : undefined}
    >
      {hasVideo ? (
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          className={cn("h-full w-full", tile.kind === "screen" || focused ? "object-contain" : "object-cover", mirror && "-scale-x-100")}
          style={tile.kind === "screen" && screenZoom !== 1 ? { transform: `scale(${screenZoom})` } : undefined}
        />
      ) : (
        <>
          <video ref={video} className="hidden" muted />
          <Avatar userId={tile.userId} size={compact ? 44 : 84} speaking={tile.speaking} />
        </>
      )}

      {/* name tag */}
      <div className={cn("absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 text-white backdrop-blur", compact ? "text-[11px]" : "text-xs sm:text-sm")}>
        {tile.kind === "screen" && <Monitor className="size-3.5 shrink-0" />}
        <span className="truncate font-medium">{tile.kind === "screen" ? `${name}'s screen` : name}</span>
        {videoPaused && <span className="shrink-0 rounded bg-white/15 px-1 text-[9px] font-black tracking-wide">VIDEO PAUSED · LOW DATA</span>}
        {tile.kind === "cam" && tile.deafened && <HeadphoneOff className="size-3.5 shrink-0 text-dnd" />}
        {tile.kind === "cam" && !tile.deafened && tile.muted && <MicOff className="size-3.5 shrink-0 text-dnd" />}
        {!tile.isMe && localMuted && <VolumeX className="size-3.5 shrink-0 text-dnd" />}
        {!tile.isMe && tile.kind === "cam" && stat?.rttMs != null && (
          <span
            className={cn("shrink-0 tabular-nums", stat.rttMs > 180 || stat.lossPct > 4 ? "font-bold text-[#f0b232]" : "text-white/50")}
            title={`Connection to ${name}: ${stat.rttMs} ms round-trip${stat.jitterMs != null ? ` · ${stat.jitterMs} ms jitter` : ""} · ${stat.lossPct}% packet loss`}
          >
            {stat.rttMs} ms
          </span>
        )}
      </div>

      {/* top-left badges live in ONE stack — they used to be three separate
          absolute spans all pinned to top-2/left-2, so on a black screen
          tile they collapsed into a single detached red sliver */}
      <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
        {tile.kind === "screen" && <span className="rounded bg-dnd px-1.5 py-0.5 text-[10px] font-bold text-white">LIVE</span>}
        {tile.kind === "screen" && hasVideo && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setScreenZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1));
            }}
            className="rounded bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white opacity-0 transition group-hover:opacity-100"
            title="Zoom the shared screen (fit → 1.5× → 2×)"
          >
            {screenZoom === 1 ? "Fit" : `${screenZoom}×`}
          </button>
        )}
        {hand && (
          <span className="animate-pop rounded-full bg-[#f0b232] px-2 py-0.5 text-sm shadow-lg" title={handPos ? `Hand raised — #${handPos} in the queue` : "Hand raised"}>
            ✋{handPos ? ` ${handPos}` : ""}
          </span>
        )}
        {tile.connecting && <span className="rounded bg-black/60 px-2 py-0.5 text-[11px] text-idle">connecting…</span>}
        {remotePingTest && (
          <span className="rounded-full bg-[#f0b232]/85 px-2 py-0.5 text-[10px] font-bold text-black" title={`${name} is running the founder High-Ping Tester — the bad connection you see from them is simulated, on purpose.`}>
            🧪 ping test
          </span>
        )}
      </div>

      {/* screen-share audio gets its OWN volume slider on the share tile —
          until now the only slider here was the person's voice volume.
          Compact filmstrip tiles skip it (too narrow) — the tile menu
          carries the same Stream Volume section there. */}
      {!tile.isMe && tile.kind === "screen" && !compact && (
        <div
          className={cn(
            "absolute right-2 bottom-2 z-10 transition-opacity",
            focused || screenAdjusted ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
          )}
        >
          <ScreenVolumeControl userId={tile.userId} />
        </div>
      )}

      {/* hover actions */}
      <div className="absolute top-2 right-2 hidden gap-1 group-hover:flex">
        {!tile.isMe && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMenu({ x: r.right, y: r.bottom + 4 });
            }}
            className="flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-xs text-white hover:bg-black/80"
            title="User volume"
          >
            {localMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            {Math.round(volume * 100)}%
          </button>
        )}
        {hasVideo && pipOk && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              const el = video.current;
              if (el) void el.requestPictureInPicture?.().catch(() => {});
            }}
            className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
            title="Picture in picture"
          >
            <PictureInPicture2 className="size-4" />
          </button>
        )}
        {hasVideo && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void box.current?.requestFullscreen?.();
            }}
            className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
            title="Fullscreen"
          >
            <Maximize className="size-4" />
          </button>
        )}
      </div>

      {menu && <VolumeMenu userId={tile.userId} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}
