"use client";

import { useEffect, useState } from "react";
import { Heart, MessageCircle, UserPlus } from "lucide-react";
import { ago, gramGo } from "@/lib/gram";
import { gramActivity } from "@/lib/gramSocial";
import type { GramActivityItem } from "@/lib/gramSocialCore";
import { useApp } from "@/store/app";
import Avatar from "@/components/ui/Avatar";

export default function GramActivity() {
  const profiles = useApp((s) => s.profiles);
  const [rows, setRows] = useState<GramActivityItem[] | null>(null);
  useEffect(() => {
    void gramActivity().then(setRows);
  }, []);

  if (rows === null) return <div className="grid h-48 place-items-center text-sm text-white/40">Loading activity…</div>;
  if (!rows.length) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="font-semibold">No activity yet</p>
        <p className="mt-1 text-sm text-white/45">Likes, comments, and new followers show up here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-1 px-3 py-4 pb-10">
      <h2 className="px-1 pb-2 text-lg font-semibold">Activity</h2>
      {rows.map((row) => {
        const p = profiles[row.actorId];
        const Icon = row.kind === "like" ? Heart : row.kind === "comment" ? MessageCircle : UserPlus;
        return (
          <button
            key={row.id}
            onClick={() => {
              if (row.postId) gramGo({ view: "post", id: row.postId });
              else if (p) gramGo({ view: "profile", username: p.username });
            }}
            className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-white/5"
          >
            <Avatar userId={row.actorId} size={40} plain />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">
                <b>{p?.username ?? "Someone"}</b> {row.kind === "comment" ? "commented" : row.text}
              </span>
              {row.kind === "comment" && <span className="mt-0.5 block truncate text-sm text-white/55">{row.text}</span>}
              <span className="text-xs text-white/35">{ago(row.createdAt)}</span>
            </span>
            <Icon className="size-4 shrink-0 text-white/35" />
          </button>
        );
      })}
    </div>
  );
}
