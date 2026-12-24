"use client";

import { useEffect, useMemo, useState } from "react";
import { AtSign, Heart, MessageCircle, UserPlus } from "lucide-react";
import { ago, gramGo } from "@/lib/gram";
import { gramActivity } from "@/lib/gramSocial";
import { activitySummary, groupActivity } from "@/lib/gramTrio";
import { activityMentionsUser, type GramActivityItem } from "@/lib/gramSocialCore";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";

export default function GramActivity() {
  const profiles = useApp((s) => s.profiles);
  const meId = useApp((s) => s.userId);
  const [rows, setRows] = useState<GramActivityItem[] | null>(null);
  const [tab, setTab] = useState<"all" | "mentions">("all");
  useEffect(() => {
    void gramActivity().then(setRows);
  }, []);

  const myUsername = meId ? profiles[meId]?.username : undefined;
  const shown = useMemo(() => (rows ?? []).filter((r) => tab === "all" || activityMentionsUser(r, myUsername)), [rows, tab, myUsername]);

  return (
    <div className="pb-10">
      <h2 className="px-4 pt-4 text-xl font-extrabold">Notifications</h2>
      {/* OG notifications tabs: All / Mentions (mentions = comments that
          @mention you — the only mention data Gram activity carries) */}
      <div className="mt-2 flex border-b border-[#37215c]">
        {(
          [
            ["all", "All"],
            ["mentions", "Mentions"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className="relative flex-1 py-3.5 text-[15px] transition hover:bg-[#1e0f33]" aria-pressed={tab === k}>
            <span className={tab === k ? "font-bold text-[#f3efff]" : "font-medium text-[#a794c9]"}>{l}</span>
            {tab === k && <span className="absolute inset-x-0 bottom-0 mx-auto h-1 w-14 rounded-full bg-[#1d9bf0]" />}
          </button>
        ))}
      </div>
      {rows !== null && rows.length > 0 && tab === "all" && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3" aria-label="Activity summary">
          {(() => {
            const s = activitySummary(rows);
            return (
              <>
                <span className="rounded-full bg-[#1e0f33] px-2.5 py-1 text-xs font-semibold">♥ {s.likes} likes</span>
                <span className="rounded-full bg-[#1e0f33] px-2.5 py-1 text-xs font-semibold">💬 {s.comments} comments</span>
                <span className="rounded-full bg-[#1e0f33] px-2.5 py-1 text-xs font-semibold">＋ {s.follows} new followers</span>
                <span className="rounded-full bg-[#1e0f33] px-2.5 py-1 text-xs font-semibold">{s.today} today</span>
              </>
            );
          })()}
        </div>
      )}
      {rows === null ? (
        <div className="grid h-48 place-items-center text-sm text-[#a794c9]">Loading activity…</div>
      ) : shown.length === 0 ? (
        <div className="mx-auto max-w-sm px-6 py-16 text-center">
          <p className="text-2xl font-extrabold">{tab === "mentions" ? "Nothing to see here — yet" : "No activity yet"}</p>
          <p className="mt-2 text-[15px] text-[#a794c9]">
            {tab === "mentions" ? "When someone @mentions you in a comment, you'll find it here." : "Likes, comments, and new followers show up here."}
          </p>
        </div>
      ) : (
        <div>
          {groupActivity(shown).map((g) => (
            <div key={g.label}>
              <h3 className="px-4 pt-4 pb-1 text-sm font-bold text-[#a794c9]">{g.label}</h3>
              {g.items.map((row) => {
                const p = profiles[row.actorId];
                const Icon = row.kind === "like" ? Heart : row.kind === "comment" ? MessageCircle : UserPlus;
                const iconColor = row.kind === "like" ? "text-[#f91880]" : row.kind === "comment" ? "text-[#1d9bf0]" : "text-[#00ba7c]";
                return (
                  <button
                    key={row.id}
                onClick={() => {
                  if (row.postId) gramGo({ view: "post", id: row.postId });
                  else if (p) gramGo({ view: "profile", username: p.username });
                }}
                className="flex w-full items-start gap-3 border-b border-[#37215c] px-4 py-3 text-left transition hover:bg-[#1e0f33]"
              >
                <span className="relative shrink-0">
                  <Avatar userId={row.actorId} size={40} plain />
                  <span className={cn("absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-[#1e0f33]", iconColor)}>
                    <Icon className="size-3.5" />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">
                    <b>{p?.username ?? "Someone"}</b> {row.kind === "comment" ? "commented" : row.text}
                  </span>
                  {row.kind === "comment" && <span className="mt-0.5 block truncate text-[15px] text-[#a794c9]">{row.text}</span>}
                  <span className="text-[13px] text-[#a794c9]">{ago(row.createdAt)}</span>
                </span>
                    {activityMentionsUser(row, myUsername) && <AtSign className="mt-1 size-4 shrink-0 text-[#1d9bf0]" aria-label="Mentions you" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
