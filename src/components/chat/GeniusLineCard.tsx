"use client";

import { Music2 } from "lucide-react";
import { geniusStyle, parseGeniusLineToken } from "@/lib/genius";
import { cn } from "@/lib/utils";

/**
 * A shared Genius lyric line (1.50.0): renders a `[[genius:…]]` token as a
 * styled card in chat — the line in the owner's chosen lyric style, its
 * translation underneath, and the song credit. MessageBubble swaps the raw
 * token for this card; anything unparseable renders nothing.
 */
export default function GeniusLineCard({ token }: { token: string }) {
  const share = parseGeniusLineToken(token);
  if (!share) return null;
  const style = geniusStyle(share.style);
  return (
    <div className={cn("genius-stage my-1 max-w-sm", style.stageClass)} aria-label={`Shared lyric from ${share.songTitle || "a Genius page"}`}>
      <div className="mb-1 flex items-center gap-1 text-[10px] font-bold tracking-widest uppercase opacity-70">
        <Music2 className="size-3" /> Genius line
      </div>
      <div className={cn("genius-line text-base leading-snug", style.activeClass)}>{share.text}</div>
      {share.alt && <div className="mt-0.5 px-1.5 text-xs italic opacity-75">{share.alt}</div>}
      {(share.songTitle || share.songArtist) && (
        <div className="mt-1.5 px-1.5 text-[11px] opacity-75">
          {share.songTitle}
          {share.songArtist ? ` — ${share.songArtist}` : ""}
        </div>
      )}
    </div>
  );
}
