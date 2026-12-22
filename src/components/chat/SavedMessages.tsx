"use client";

import { useEffect, useState } from "react";
import { Bookmark, ExternalLink } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { listSavedMessages, type SavedRow } from "@/lib/chatDelight";
import { folderNames, loadBookmarkFolders, savedExportText, saveBookmarkFolders, setBookmarkFolder, type BookmarkFolders } from "@/lib/megaChat";
import { openConversation } from "@/lib/data";
import { useApp } from "@/store/app";
import { useChat } from "@/store/chat";
import { formatTime } from "@/lib/utils";

type SavedProps = { open: boolean; onClose: () => void };

export default function SavedMessages(props: SavedProps) {
  const userId = useApp(s => s.userId);
  return props.open && userId ? <SavedList key={userId} {...props} /> : null;
}

function SavedList({ open, onClose }: SavedProps) {
  const profiles = useApp((s) => s.profiles);
  const channels = useApp((s) => s.channels);
  const chatList = useApp((s) => s.chatList);
  const [rows, setRows] = useState<SavedRow[]>([]);
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState("");
  const [filesOnly, setFilesOnly] = useState(false);
  const [folders, setFolders] = useState<BookmarkFolders>(() => loadBookmarkFolders());
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const assignFolder = (messageId: string, folder: string | null) => {
    setFolders((prev) => {
      const next = setBookmarkFolder(prev, messageId, folder);
      saveBookmarkFolders(next);
      return next;
    });
  };
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    setBusy(true);
    setRows([]);
    setFailed(false);
    void listSavedMessages(100).then(result => {
      if (current) setRows(result);
    }).catch(() => { if (current) setFailed(true); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [revision]);

  const needle = query.trim().toLowerCase();
  const visible = rows.filter(row => (!filesOnly || row.attachment_name || row.attachment_type) &&
    (folderFilter === "all" || (folderFilter === "none" ? !folders[row.message_id] : folders[row.message_id] === folderFilter)) &&
    (!needle || [row.content, row.attachment_name, profiles[row.author_id]?.display_name, profiles[row.author_id]?.username]
      .some(value => value?.toLowerCase().includes(needle))));
  const knownFolders = folderNames(folders);
  const exportSaved = () => {
    const text = savedExportText(visible.map(r => ({
      author: profiles[r.author_id]?.display_name ?? "Someone",
      when: new Date(r.created_at).toLocaleString(),
      content: r.content || r.attachment_name || "Attachment",
    })));
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "nexus-saved-messages.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  function openSaved(r: SavedRow) {
    onClose();
    const inChats = chatList.some((c) => c.id === r.conversation_id);
    let spaceId: string | null = null;
    if (!inChats) {
      for (const [sid, list] of Object.entries(channels)) {
        if (list.some((c) => c.id === r.conversation_id)) spaceId = sid;
      }
    }
    useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
    openConversation(r.conversation_id, spaceId);
    // jump after messages load
    setTimeout(() => useChat.setState({ jumpTo: r.message_id }), 350);
  }

  return (
    <Modal open={open} onClose={onClose} title="Saved messages" subtitle="Starred from any chat" className="max-w-lg">
      <div className="mb-2 flex gap-2">
        <input aria-label="Search recent saves" placeholder="Search recent saves by text, file or author" value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-side p-2 text-sm" />
        <button aria-pressed={filesOnly} onClick={() => setFilesOnly(!filesOnly)} className="rounded-lg bg-side px-2 text-sm aria-pressed:bg-accent">Files only</button>
        <button onClick={exportSaved} disabled={!visible.length} className="rounded-lg bg-side px-2 text-sm disabled:opacity-40">Export</button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold tracking-wide text-sub uppercase">Folders (this device)</span>
        {["all", ...knownFolders, "none"].map(f => (
          <button key={f} onClick={() => setFolderFilter(f)} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${folderFilter === f ? "bg-accent text-white" : "bg-side"}`}>
            {f === "all" ? "All" : f === "none" ? "No folder" : f}
          </button>
        ))}
      </div>
      <div className="max-h-[55dvh] space-y-1 overflow-y-auto">
        {busy && <p className="py-8 text-center text-sm text-sub">Loading…</p>}
        {failed && <button onClick={() => setRevision(n => n+1)}>Couldn’t load saved messages. Retry</button>}
        {!busy && !failed && rows.length === 0 && (
          <div className="py-10 text-center">
            <Bookmark className="mx-auto mb-2 size-8 text-sub" />
            <p className="text-sm text-sub">Long-press a message → Save</p>
          </div>
        )}
        {!busy && rows.length > 0 && !visible.length && <p className="py-4 text-center text-sub">No matching saved messages.</p>}
        {visible.map((r) => (
          <div key={r.message_id} className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-hover">
            <button onClick={() => openSaved(r)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
              <Bookmark className="mt-1 size-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-sub">
                  <span className="font-semibold text-txt">{profiles[r.author_id]?.display_name ?? "Someone"}</span>
                  <span>{formatTime(r.created_at)}</span>
                </div>
                <div className="line-clamp-2 text-sm">{r.content || r.attachment_name || "Attachment"}</div>
              </div>
              <ExternalLink className="mt-1 size-3.5 shrink-0 text-sub" />
            </button>
            <select
              aria-label="Bookmark folder"
              value={folders[r.message_id] ?? ""}
              onChange={e => {
                const v = e.target.value;
                if (v === "__new") {
                  const name = window.prompt("New folder name (saved on this device)");
                  if (name) assignFolder(r.message_id, name);
                } else {
                  assignFolder(r.message_id, v || null);
                }
              }}
              className="mt-1 max-w-28 shrink-0 rounded-lg bg-side px-1.5 py-1 text-[11px]"
            >
              <option value="">No folder</option>
              {knownFolders.map(f => (
                <option key={f} value={f}>{f}</option>
              ))}
              <option value="__new">+ New folder…</option>
            </select>
          </div>
        ))}
      </div>
    </Modal>
  );
}
