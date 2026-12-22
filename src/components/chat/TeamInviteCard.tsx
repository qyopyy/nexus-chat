"use client";

import { useEffect, useState } from "react";
import { Hash, Users } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { parseTeamInvite } from "@/lib/teams";
import { joinTeamByCode, loadMyTeams, previewTeamByCode, useTeams, type TeamPreview } from "@/lib/teamsClient";

/** In-chat team invite card for /team/<code> links and [[team:…]] invite DMs, with a working Join button. */
export default function TeamInviteCard({ text }: { text: string }) {
  const invite = parseTeamInvite(text);
  const myTeams = useTeams((s) => s.teams);
  const [preview, setPreview] = useState<TeamPreview | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!invite) return;
    void loadMyTeams();
    let cancelled = false;
    void previewTeamByCode(invite.code).then((p) => {
      if (!cancelled) setPreview(p);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite?.code]);

  if (!invite) return null;
  const already = preview ? myTeams.some((t) => t.id === preview.id) : false;
  const openTeams = () => useApp.setState({ hub: "apps", appsTool: "teams", mobileTab: "apps" });

  return (
    <div className={cn("mt-1.5 w-full max-w-sm overflow-hidden rounded-2xl border border-white/10 bg-[#1a1d24] text-left shadow-lg")}>
      <div className="h-16" style={{ background: `linear-gradient(135deg, ${preview?.icon_color ?? "#faa61a"}99, #1a1d24)` }} />
      <div className="relative -mt-7 px-3 pb-3">
        <div
          className="mb-2 grid size-14 place-items-center overflow-hidden rounded-2xl border-4 border-[#1a1d24] text-2xl shadow-lg"
          style={{ background: preview?.icon_color ?? "#faa61a" }}
        >
          {preview?.icon_emoji ?? "🏆"}
        </div>
        <div className="text-[10px] font-bold tracking-widest text-[#faa61a] uppercase">Team invite</div>
        <div className="truncate text-base font-black">{preview?.name ?? `Team · ${invite.code}`}</div>
        <div className="mt-2 flex items-center gap-3 text-[11px] font-semibold text-sub">
          {preview && (
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5" />
              {preview.member_count.toLocaleString()}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Hash className="size-3.5" />
            {invite.code}
          </span>
        </div>
        <button
          disabled={busy}
          onClick={async () => {
            if (already) return openTeams();
            setBusy(true);
            const team = await joinTeamByCode(invite.code);
            setBusy(false);
            if (team) {
              toast(`Welcome to ${team.name}! 🎉`, "success");
              openTeams();
            }
          }}
          className="mt-3 w-full rounded-full bg-[#faa61a] py-2 text-sm font-bold text-black disabled:opacity-50"
        >
          {already ? "Open team" : busy ? "Joining…" : "Join team"}
        </button>
      </div>
    </div>
  );
}
