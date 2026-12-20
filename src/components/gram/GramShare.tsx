"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { sendMessage } from "@/lib/data";
import { publicContentUrl } from "@/lib/gram";
import { useApp, toast } from "@/store/app";
import Avatar from "@/components/ui/Avatar";
import Sheet from "@/components/ui/Sheet";
import type { ChatListItem } from "@/lib/types";

export default function GramShare({ postId, open, onClose }: { postId: string; open: boolean; onClose: () => void }) {
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const titleOf = (c: ChatListItem) => (c.kind === "dm" ? (profiles[c.other_user_id ?? ""]?.display_name ?? "Direct message") : (c.name ?? "Group"));
  const query = q.trim().toLowerCase();
  const list = useMemo(() => {
    if (!query) return chatList;
    return chatList.filter((c) => {
      const p = c.other_user_id ? profiles[c.other_user_id] : undefined;
      return `${titleOf(c)} ${p?.username ?? ""}`.toLowerCase().includes(query);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatList, query, profiles]);

  const pick = async (c: ChatListItem) => {
    if (busy) return;
    setBusy(c.id);
    const sent = await sendMessage(c.id, publicContentUrl(postId));
    setBusy(null);
    if (sent) {
      toast("Sent to chat", "success");
      onClose();
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Send to chat" className="bg-menu">
      <div className="space-y-3 px-1 pb-2">
        <div className="relative px-2">
          <Search className="pointer-events-none absolute top-1/2 left-5 size-4 -translate-y-1/2 text-sub" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats"
            className="h-10 w-full rounded-xl bg-white/[.07] pr-3 pl-10 text-[15px] outline-none placeholder:text-sub/80"
          />
        </div>
        <div className="max-h-[min(60dvh,420px)] space-y-0.5 overflow-y-auto">
          {list.length === 0 && <p className="px-3 py-6 text-center text-sm text-sub">No chats yet.</p>}
          {list.map((c) => (
            <button key={c.id} type="button" disabled={!!busy} onClick={() => void pick(c)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-hover disabled:opacity-50">
              {c.other_user_id ? <Avatar userId={c.other_user_id} size={36} plain /> : <span className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-bold">#</span>}
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{titleOf(c)}</span>
              <span className="text-xs text-sub">{busy === c.id ? "Sending…" : "Send"}</span>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
