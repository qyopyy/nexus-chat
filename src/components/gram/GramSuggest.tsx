"use client";

import { useEffect, useState } from "react";
import { gramGo, setFollow } from "@/lib/gram";
import { suggestedGramPeople, type GramPerson } from "@/lib/gramSocial";
import Avatar from "@/components/ui/Avatar";

export default function GramSuggest() {
  const [rows, setRows] = useState<GramPerson[]>([]);
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    void suggestedGramPeople().then(setRows);
  }, []);
  if (!rows.length) return null;
  return (
    <div className="mx-3 mb-3">
      <p className="mb-2 text-xs font-semibold tracking-wide text-[#a794c9] uppercase">Suggested for you</p>
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {rows.map((p) => (
          <div key={p.id} className="flex w-36 shrink-0 flex-col items-center rounded-2xl border border-[#37215c] bg-[#1a0c2c] px-3 py-3 text-center">
            <button onClick={() => gramGo({ view: "profile", username: p.username })} className="flex flex-col items-center">
              <Avatar userId={p.id} size={52} plain />
              <span className="mt-2 w-full truncate text-sm font-semibold">{p.display_name || p.username}</span>
              <span className="w-full truncate text-xs text-[#a794c9]">@{p.username}</span>
            </button>
            <button
              onClick={() => {
                void setFollow(p.id, true).then((ok) => ok && setFollowed((s) => ({ ...s, [p.id]: true })));
              }}
              disabled={!!followed[p.id]}
              className="mt-2 rounded-full bg-[#f3efff] px-3 py-1 text-xs font-semibold text-[#170b2a] disabled:opacity-50"
            >
              {followed[p.id] ? "Following" : "Follow"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
