"use client";

import { Volume2, VolumeX } from "lucide-react";
import { MAX_SCREEN_VOLUME, setScreenVolume, toggleScreenMute, useCall } from "@/lib/call";
import { cn } from "@/lib/utils";

/**
 * Dedicated volume for one person's SCREEN-SHARE audio (system / tab
 * sound), 0–200% with its own mute — deliberately separate from their
 * voice volume (that's the per-user slider in the tile menu). Lives
 * inside the screen tile; kept for this call session only.
 */
export default function ScreenVolumeControl({ userId }: { userId: string }) {
  const volume = useCall((s) => s.screenVolumes[userId] ?? 1);
  const muted = useCall((s) => !!s.screenMutes[userId]);
  const pct = Math.round(volume * 100);
  const fill = (pct / (MAX_SCREEN_VOLUME * 100)) * 100;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-1.5 text-white shadow-lg backdrop-blur"
      title="Stream volume — only the shared audio, not their voice"
    >
      <button
        onClick={() => toggleScreenMute(userId)}
        className="grid size-6 shrink-0 place-items-center rounded-md hover:bg-white/15"
        aria-label={muted ? "Unmute stream audio" : "Mute stream audio"}
        title={muted ? "Unmute stream audio" : "Mute stream audio"}
      >
        {muted || pct === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
      </button>
      <span className="hidden text-[10px] font-bold tracking-wide text-white/60 uppercase sm:inline">Stream</span>
      <input
        type="range"
        min={0}
        max={MAX_SCREEN_VOLUME * 100}
        step={1}
        value={pct}
        disabled={muted}
        onChange={(e) => setScreenVolume(userId, Number(e.target.value) / 100)}
        className="vol w-20 shrink-0 disabled:opacity-40 sm:w-24"
        style={{ ["--fill" as string]: `${fill}%` }}
        aria-label="Stream volume"
      />
      <span className={cn("w-10 shrink-0 text-right text-[11px] font-semibold tabular-nums", muted && "text-white/50")}>{muted ? "Muted" : `${pct}%`}</span>
    </div>
  );
}
