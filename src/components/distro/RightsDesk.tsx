"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { isrcClashes, rightsText, splitProblems, writerGaps, type RightsTrack } from "@/lib/distroRights";
import type { DistRelease, DistTrack } from "@/lib/types";

export default function RightsDesk({ releases }: { releases: DistRelease[] }) {
  const [tracks, setTracks] = useState<RightsTrack[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const ids = releases.map((release) => release.id).slice(0, 300);
    if (!ids.length) {
      setTracks([]);
      return;
    }
    const titles = new Map(releases.map((release) => [release.id, release.title]));
    void supabase.from("dist_tracks").select("release_id, position, title, isrc, songwriter, splits").in("release_id", ids).then(({ data, error }) => {
      if (error) {
        setNote(error.message);
        setTracks([]);
        return;
      }
      setTracks(((data ?? []) as DistTrack[]).map((track) => ({
        releaseId: track.release_id,
        releaseTitle: titles.get(track.release_id) ?? "Release",
        position: track.position,
        title: track.title,
        isrc: track.isrc,
        songwriter: track.songwriter,
        splits: (track.splits ?? []).map((split) => ({ name: split.name, share: split.share })),
      })));
    });
  }, [releases]);
  const clashes = tracks ? isrcClashes(tracks) : [];
  const splits = tracks ? splitProblems(tracks) : [];
  const writers = tracks ? writerGaps(tracks) : [];
  return (
    <section className="dx-panel p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-medium">Rights desk</h2>
        {tracks && (
          <button type="button" className="dx-btn dx-btn-sm" onClick={() => void navigator.clipboard?.writeText(rightsText(tracks))}>Copy report</button>
        )}
      </div>
      <p className="mt-1 text-[13px] text-[var(--dx-muted)]">ISRC codes, split totals, and songwriter credits from the tracks already in the catalog. Nothing here is a royalty estimate.</p>
      {note && <p className="mt-2 text-[13px] text-[#f0b232]">{note}</p>}
      {tracks == null ? <p className="mt-2 text-[14px] text-[var(--dx-muted)]">Loading tracks…</p> : (
        <ul className="mt-3 space-y-2 text-[14px] text-[var(--dx-sub)]">
          <li>{clashes.length ? `${clashes.length} ISRC ${clashes.length === 1 ? "code appears" : "codes appear"} on more than one release.` : "No ISRC is reused across releases."}</li>
          {clashes.slice(0, 6).map((clash) => <li key={clash.isrc}>{clash.isrc}: {clash.uses.map((use) => use.releaseTitle).join(", ")}</li>)}
          <li>{splits.length ? `${splits.length} split ${splits.length === 1 ? "sheet does" : "sheets do"} not add to 100%.` : "Split sheets that exist add to 100%."}</li>
          <li>{writers.length ? `${writers.length} ${writers.length === 1 ? "track is" : "tracks are"} missing a songwriter.` : "Every loaded track has a songwriter."}</li>
        </ul>
      )}
    </section>
  );
}
