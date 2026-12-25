"use client";

import { useEffect, useMemo, useState } from "react";
import { Hash, MessageCircle, Search, Users } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { filterSwitchItems, SWITCH_PLACES, type SwitchItem } from "@/lib/quickSwitch";
import { openConversation, openDM } from "@/lib/data";
import { openModal, useApp } from "@/store/app";
import { usePrefs } from "@/store/prefs";

export default function QuickSwitcher() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const spaces = useApp((s) => s.spaces);
  const channels = useApp((s) => s.channels);
  const friendships = useApp((s) => s.friendships);
  const me = useApp((s) => s.userId);
  // Chat Lock (1.94.0 fix): locked chats (and their last messages) used
  // to surface here — the switcher now skips them like the chat list.
  const lockedChats = usePrefs((s) => s.locked);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("nexus:quick-switch", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("nexus:quick-switch", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const items = useMemo(() => {
    const rows: SwitchItem[] = [];
    for (const chat of chatList) {
      if ((lockedChats ?? []).includes(chat.id)) continue;
      const title = chat.kind === "dm" ? profiles[chat.other_user_id ?? ""]?.display_name ?? "Direct message" : chat.name ?? "Group";
      rows.push({
        id: `chat:${chat.id}`,
        kind: "chat",
        title,
        subtitle: chat.last_message ?? undefined,
        conversationId: chat.id,
        spaceId: null,
      });
    }
    for (const space of spaces) {
      for (const channel of channels[space.id] ?? []) {
        rows.push({
          id: `channel:${channel.id}`,
          kind: "channel",
          title: channel.name ?? "channel",
          subtitle: space.name,
          conversationId: channel.id,
          spaceId: space.id,
        });
      }
    }
    for (const f of friendships) {
      if (f.status !== "accepted") continue;
      const other = f.requester_id === me ? f.addressee_id : f.requester_id;
      const p = profiles[other];
      if (!p) continue;
      rows.push({
        id: `friend:${other}`,
        kind: "friend",
        title: p.display_name || p.username,
        subtitle: `@${p.username}`,
        userId: other,
      });
    }
    rows.push(
      { id: "hub:bump", kind: "hub", title: "Wump", subtitle: "Live map", hub: "bump" },
      { id: "hub:music", kind: "hub", title: "Music", subtitle: "Listen and radio", hub: "music" },
      ...SWITCH_PLACES,
    );
    return rows;
  }, [chatList, profiles, spaces, channels, friendships, me, lockedChats]);

  const hits = filterSwitchItems(items, q, 14);

  function go(item: SwitchItem) {
    setOpen(false);
    if (item.kind === "action") {
      if (item.action === "settings") openModal("settings");
      else if (item.action === "mark-all-read") window.dispatchEvent(new CustomEvent("nexus:mark-all-read"));
      else if (item.action === "shortcuts") window.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }));
      return;
    }
    if (item.kind === "tool" && item.tool) {
      useApp.setState({ hub: "apps", appsTool: item.tool, conversationId: null });
      return;
    }
    if (item.kind === "hub" && item.hub) {
      useApp.setState({ hub: item.hub as "bump" | "music", conversationId: null, mobileTab: item.hub === "music" ? "music" : "apps" });
      return;
    }
    if (item.kind === "friend" && item.userId) {
      void openDM(item.userId);
      return;
    }
    if (item.conversationId) openConversation(item.conversationId, item.spaceId ?? null);
  }

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Jump to" subtitle="Chats, channels, friends, places and actions" className="max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search chats, people, channels…"
          className="w-full rounded-xl border border-line bg-rail py-2.5 pr-3 pl-9 text-sm outline-none focus:border-accent"
        />
      </div>
      <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {hits.length === 0 && <p className="py-6 text-center text-sm text-sub">No matches</p>}
        {hits.map((item) => (
          <button
            key={item.id}
            onClick={() => go(item)}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover"
          >
            <span className="grid size-8 place-items-center rounded-lg bg-panel text-sub">
              {item.kind === "channel" ? <Hash className="size-4" /> : item.kind === "friend" ? <Users className="size-4" /> : <MessageCircle className="size-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.title}</span>
              {item.subtitle && <span className="block truncate text-xs text-sub">{item.subtitle}</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[11px] text-sub">Ctrl/⌘ + K</p>
    </Modal>
  );
}
