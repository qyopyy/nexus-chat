"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Hash, MapPinned, MessageCircle, Music2, Search, Users } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { filterSwitchItems, type SwitchItem } from "@/lib/quickSwitch";
import { openConversation, openDM } from "@/lib/data";
import { useApp } from "@/store/app";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<SwitchItem["kind"], string> = {
  chat: "Chat",
  channel: "Channel",
  friend: "Friend",
  hub: "Hub",
};

function preview(text?: string) {
  if (!text || text.startsWith("nx1:")) return undefined;
  return text;
}

export default function QuickSwitcher() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const spaces = useApp((s) => s.spaces);
  const channels = useApp((s) => s.channels);
  const friendships = useApp((s) => s.friendships);
  const me = useApp((s) => s.userId);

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
    if (!open) {
      setQ("");
      setActive(0);
    }
  }, [open]);

  const items = useMemo(() => {
    const rows: SwitchItem[] = [];
    for (const chat of chatList) {
      const title = chat.kind === "dm" ? profiles[chat.other_user_id ?? ""]?.display_name ?? "Direct message" : chat.name ?? "Group";
      rows.push({
        id: `chat:${chat.id}`,
        kind: "chat",
        title,
        subtitle: preview(chat.last_message ?? undefined),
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
    );
    return rows;
  }, [chatList, profiles, spaces, channels, friendships, me]);

  const hits = filterSwitchItems(items, q, 14);

  useEffect(() => {
    setActive(0);
  }, [q]);

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-switch="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active, hits.length]);

  function go(item: SwitchItem) {
    setOpen(false);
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

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((n) => Math.min(hits.length - 1, n + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((n) => Math.max(0, n - 1));
    } else if (e.key === "Enter" && hits[active]) {
      e.preventDefault();
      go(hits[active]);
    }
  }

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Jump to" subtitle="Chats, channels, friends, and hubs" className="max-w-lg">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onInputKey}
          placeholder="Search chats, people, channels…"
          aria-autocomplete="list"
          aria-controls="nexus-quick-switch"
          className="w-full rounded-xl border border-line bg-rail py-2.5 pr-3 pl-9 text-sm outline-none focus:border-accent"
        />
      </div>
      <div id="nexus-quick-switch" ref={listRef} role="listbox" className="max-h-[50dvh] min-h-40 space-y-1 overflow-y-auto">
        {hits.length === 0 && <p className="py-10 text-center text-sm text-sub">No matches</p>}
        {hits.map((item, i) => (
          <button
            key={item.id}
            type="button"
            role="option"
            data-switch={i}
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => go(item)}
            className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left", i === active ? "bg-hover" : "hover:bg-hover")}
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-panel text-sub">
              {item.kind === "channel" ? <Hash className="size-4" /> : item.kind === "friend" ? <Users className="size-4" /> : item.hub === "bump" ? <MapPinned className="size-4" /> : item.hub === "music" ? <Music2 className="size-4" /> : <MessageCircle className="size-4" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.title}</span>
              {item.subtitle && <span className="block truncate text-xs text-sub">{item.subtitle}</span>}
            </span>
            <span className="shrink-0 text-[10px] font-semibold tracking-wide text-faint uppercase">{KIND_LABEL[item.kind]}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[11px] text-sub">↑↓ to move · Enter to open · Ctrl/⌘ + K</p>
    </Modal>
  );
}
