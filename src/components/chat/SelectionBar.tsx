"use client";

// Selection bar (1.50.0): appears above the composer while multi-select mode
// is on — copy / save / delete the picked messages, or leave selection mode.

import { useEffect } from "react";
import { Bookmark, Copy, Trash2, X } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { useChat } from "@/store/chat";
import { bulkCopyText, selectable } from "@/lib/messageSelect";
import { toggleSaveMessage } from "@/lib/chatDelight";
import { deleteMessage } from "@/lib/data";
import { nicknameFor, useFriendNotes } from "@/lib/friendNotes";

export default function SelectionBar({ conversationId }: { conversationId: string }) {
  const selectMode = useChat((s) => s.selectMode);
  const selectedIds = useChat((s) => s.selectedIds);
  const messages = useChat((s) => s.messages);
  const profiles = useApp((s) => s.profiles);
  const byUser = useFriendNotes((s) => s.byUser);
  const me = useApp((s) => s.userId);

  // selection belongs to one conversation — clear it when the chat changes
  useEffect(() => {
    return () => useChat.setState({ selectedIds: [], selectMode: false });
  }, [conversationId]);

  if (!selectMode) return null;

  const selected = messages.filter((m) => selectedIds.includes(m.id) && selectable(m));
  const own = selected.filter((m) => m.author_id === me);
  const done = () => useChat.setState({ selectedIds: [], selectMode: false });

  const copy = () => {
    const text = bulkCopyText(selected, (id) => nicknameFor(byUser, id) ?? profiles[id]?.display_name ?? "Someone");
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(
      () => toast(`Copied ${selected.length} message${selected.length === 1 ? "" : "s"}`, "success"),
      () => toast("Copy failed", "error"),
    );
  };
  const saveAll = () => {
    for (const m of selected) void toggleSaveMessage(m.id);
    done();
  };
  const deleteMine = () => {
    if (!own.length) return;
    if (!confirm(`Delete ${own.length} of your message${own.length === 1 ? "" : "s"}?`)) return;
    for (const m of own) void deleteMessage(m.id);
    done();
  };

  return (
    <div className="mx-3 mb-2 flex items-center gap-2 rounded-2xl bg-side px-3 py-2 shadow-lg ring-1 ring-accent/50">
      <span className="text-sm font-semibold whitespace-nowrap">
        {selected.length} selected
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" onClick={copy} disabled={!selected.length} className="flex items-center gap-1.5 rounded-md bg-rail px-2.5 py-1.5 text-sm font-medium hover:bg-hover disabled:opacity-40">
          <Copy className="size-4" /> Copy
        </button>
        <button type="button" onClick={saveAll} disabled={!selected.length} className="flex items-center gap-1.5 rounded-md bg-rail px-2.5 py-1.5 text-sm font-medium hover:bg-hover disabled:opacity-40">
          <Bookmark className="size-4" /> Save all
        </button>
        <button type="button" onClick={deleteMine} disabled={!own.length} className="flex items-center gap-1.5 rounded-md bg-rail px-2.5 py-1.5 text-sm font-medium text-dnd hover:bg-hover disabled:opacity-40">
          <Trash2 className="size-4" /> Delete mine
        </button>
        <button type="button" onClick={done} className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-accent-2">
          <X className="size-4" /> Done
        </button>
      </div>
    </div>
  );
}
