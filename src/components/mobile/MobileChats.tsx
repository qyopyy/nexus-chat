"use client";

import { emojiPlain } from "@/lib/customEmoji";
import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, BellOff, Bell, CheckCheck, Lock, LockOpen, Mail, Mic, Phone, Pin, PinOff, Search, Settings, SquarePen, Users, X } from "lucide-react";
import { useApp, openModal, toast } from "@/store/app";
import { usePrefs, toggleArchive, toggleLock, toggleMute, togglePin } from "@/store/prefs";
import { createNestFolder, useSpacePrefs } from "@/lib/spacePrefs";
import { badgeLabel, folderUnread } from "@/lib/folderBadges";
import NestFolderEditor from "@/components/layout/NestFolderEditor";
import { friendIds, markRead, openConversation, openDM } from "@/lib/data";
import { cn, formatListTime } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import Sheet, { SheetGroup, SheetItem } from "@/components/ui/Sheet";
import { listPreviewAuthor } from "@/lib/hundred";
import StoriesStrip from "./StoriesStrip";
import StatusTray from "@/components/chat/StatusTray";
import PushPrompt from "./PushPrompt";
import SwipeRow from "./SwipeRow";
import LargeTitle from "./LargeTitle";
import { useT } from "@/lib/i18n/store";
import NotificationPanel, { NotificationBellButton } from "@/components/chat/NotificationPanel";
import type { ChatListItem } from "@/lib/types";
import EmptyState from "@/components/ui/EmptyState";
import { textMentionsUser } from "@/components/layout/HomeSidebar";
import { isChatLockUnlocked } from "@/lib/chatLock";
import ChatLockGate from "@/components/chat/ChatLockGate";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "dm", label: "Personal" },
  { id: "group", label: "Groups" },
  { id: "unread", label: "Unread" },
  { id: "mentions", label: "Mentions" },
  { id: "pinned", label: "Pinned" },
  { id: "muted", label: "Muted" },
  { id: "archived", label: "Archived" },
  { id: "locked", label: "Locked" },
] as const;

export default function MobileChats() {
  const t = useT();
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const unread = useApp((s) => s.unread);
  const presence = useApp((s) => s.presence);
  const pendingFriends = useApp((s) => s.friendships.filter((f) => f.status === "pending" && f.addressee_id === s.userId).length);
  const filter = useApp((s) => s.chatFilter);
  const chatFolderId = useApp((s) => s.chatFolderId);
  const nestFolders = useSpacePrefs((s) => s.nestFolders);
  const chatFolders = useMemo(() => nestFolders.filter((f) => f.kind === "chat"), [nestFolders]);
  const [editFolder, setEditFolder] = useState<string | null>(null);
  const me = useApp((s) => s.userId);
  const { pinned, muted, archived, locked } = usePrefs();
  const mutedSet = useMemo(() => new Set(muted ?? []), [muted]);
  // Chat Lock gate (1.94.0): the mobile list shipped without any lock
  // handling in 1.93.0 — locked chats stayed fully visible here. Mirror
  // the desktop sidebar: hidden everywhere except the Locked filter,
  // which is gated by the PIN pad until the session unlock.
  const [lockTick, setLockTick] = useState(0);
  const lockUnlocked = lockTick > -1 && isChatLockUnlocked();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<ChatListItem | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const top = () => scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.addEventListener("nexus:scrolltop", top);
    return () => window.removeEventListener("nexus:scrolltop", top);
  }, []);

  const titleOf = (c: ChatListItem) =>
    c.kind === "dm" ? profiles[c.other_user_id ?? ""]?.display_name ?? "Direct message" : c.name ?? "Group";

  const inCall = useMemo(() => {
    const s = new Set<string>();
    for (const p of Object.values(presence)) if (p.voice) s.add(p.voice);
    return s;
  }, [presence]);

  const query = q.trim().toLowerCase();
  const list = useMemo(() => {
    const filtered = chatList.filter((c) => {
      const isArchived = (archived ?? []).includes(c.id);
      const isLocked = (locked ?? []).includes(c.id);
      if (chatFolderId) {
        const folder = chatFolders.find((f) => f.id === chatFolderId);
        if (!folder?.itemIds.includes(c.id)) return false;
        if (isLocked) return false;
      } else if (filter === "archived") return isArchived;
      if (!chatFolderId && filter !== "archived" && isArchived) return false;
      if (chatFolderId) {
        if (query) {
          const p = c.other_user_id ? profiles[c.other_user_id] : undefined;
          return `${titleOf(c)} ${p?.username ?? ""} ${c.last_message ?? ""}`.toLowerCase().includes(query);
        }
        return true;
      }
      if (filter === "archived") return true;
      if (isArchived) return false;
      if (filter === "locked") return isLocked;
      if (isLocked) return false;
      if (filter === "pinned" && !pinned.includes(c.id)) return false;
      if (filter === "muted" && !muted.includes(c.id)) return false;
      if (filter === "dm" && c.kind !== "dm") return false;
      if (filter === "group" && c.kind !== "group") return false;
      if (filter === "unread" && !(unread[c.id] > 0)) return false;
      if (filter === "mentions" && !((unread[c.id] ?? 0) > 0 && textMentionsUser(c.last_message, me ? profiles[me]?.username : null))) return false;
      if (query) {
        const p = c.other_user_id ? profiles[c.other_user_id] : undefined;
        return `${titleOf(c)} ${p?.username ?? ""} ${c.last_message ?? ""}`.toLowerCase().includes(query);
      }
      return true;
    });
    const pin = (id: string) => {
      const i = pinned.indexOf(id);
      return i === -1 ? Infinity : i;
    };
    return filtered.sort((a, b) => pin(a.id) - pin(b.id));
  }, [chatList, filter, unread, query, profiles, pinned, muted, archived, locked, chatFolderId, chatFolders]); // eslint-disable-line react-hooks/exhaustive-deps

  const dmPartners = new Set(chatList.filter((c) => c.kind === "dm").map((c) => c.other_user_id));
  const newContacts = query
    ? friendIds()
        .filter((id) => !dmPartners.has(id))
        .map((id) => profiles[id])
        .filter((p) => p && `${p.display_name} ${p.username}`.toLowerCase().includes(query))
    : [];

  const unreadCount = (f: string) =>
    chatList.filter((c) => (f === "all" || c.kind === f) && (unread[c.id] ?? 0) > 0).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <LargeTitle
          title={t("Chats")}
          scroller={scroller}
          right={
            <div className="flex items-center">
              <NotificationBellButton />
              <button onClick={() => useApp.setState({ mobileTab: "friends" })} className="relative grid size-10 place-items-center rounded-full text-accent active:bg-white/10" aria-label="Friends">
                <Users className="size-[22px]" />
                {pendingFriends > 0 && <span className="absolute top-1 right-1 size-2.5 rounded-full bg-dnd ring-2 ring-rail" />}
              </button>
              <button onClick={() => openModal("newGroup")} className="grid size-10 place-items-center rounded-full text-accent active:bg-white/10" aria-label="New group">
                <SquarePen className="size-[22px]" />
              </button>
              <button onClick={() => openModal("settings")} className="grid size-10 place-items-center rounded-full text-accent active:bg-white/10" aria-label="Settings">
                <Settings className="size-[22px]" />
              </button>
            </div>
          }
        />
        <div className="relative">
          <NotificationPanel mobile />
        </div>

        {/* search */}
        <div className="flex items-center gap-2 px-4 pb-3">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-sub" />
            <input
              value={q}
              onFocus={() => setSearching(true)}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search chats and friends")}
              className="h-10 w-full rounded-xl bg-white/[.07] pr-9 pl-10 text-[16px] outline-none placeholder:text-sub/80"
            />
            {q && (
              <button onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-sub/40 p-0.5 text-rail" aria-label="Clear search">
                <X className="size-3.5" strokeWidth={3} />
              </button>
            )}
          </div>
          {searching && (
            <button
              onClick={() => {
                setQ("");
                setSearching(false);
                (document.activeElement as HTMLElement)?.blur();
              }}
              className="animate-fade text-[16px] text-accent"
            >
              {t("Cancel")}
            </button>
          )}
        </div>

        {!searching && <PushPrompt />}
        {!searching && <StoriesStrip />}
        {!searching && <StatusTray />}

        {/* folders */}
        {!searching && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-2">
            {FILTERS.map((f) => {
              const n = f.id === "unread" ? 0 : unreadCount(f.id);
              const on = filter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => useApp.setState({ chatFilter: f.id, chatFolderId: null })}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[14px] font-semibold transition active:scale-95",
                    on ? "bg-accent text-white" : "bg-white/[.07] text-sub",
                  )}
                >
                  {t(f.label)}
                  {n > 0 && <span className={cn("rounded-full px-1.5 text-[11px]", on ? "bg-white/25" : "bg-white/10 text-txt")}>{n}</span>}
                </button>
              );
            })}
            {chatFolders.map((folder) => {
              const n = folderUnread({ id: folder.id, conversationIds: folder.itemIds }, unread, mutedSet);
              return (
                <button
                  key={folder.id}
                  onClick={() => {
                    if (chatFolderId === folder.id) setEditFolder(folder.id);
                    else useApp.setState({ chatFolderId: folder.id });
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setEditFolder(folder.id);
                  }}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[14px] font-semibold text-white",
                    chatFolderId === folder.id ? "ring-2 ring-white" : "opacity-90",
                  )}
                  style={{ background: folder.color }}
                  aria-label={n > 0 ? `${folder.name}, ${n} unread` : folder.name}
                >
                  {folder.name}
                  {n > 0 && <span className="rounded-full bg-black/35 px-1.5 text-[11px] font-bold text-white">{badgeLabel(n)}</span>}
                </button>
              );
            })}
            <button
              onClick={() => setEditFolder(createNestFolder("chat"))}
              className="shrink-0 rounded-full bg-white/[.07] px-3 py-1.5 text-[14px] font-semibold text-sub"
            >
              + Folder
            </button>
          </div>
        )}

        <div className="pb-4">
          {filter === "locked" && !lockUnlocked ? (
            <ChatLockGate onUnlocked={() => setLockTick((t) => t + 1)} />
          ) : (
            <>
          {list.length === 0 && newContacts.length === 0 && (
            <EmptyState
              icon={query ? "🔎" : filter === "unread" ? "✨" : "💬"}
              title={query ? "Nothing found" : filter === "unread" ? "All caught up" : filter === "archived" ? "Nothing archived" : filter === "pinned" ? "No pinned chats" : filter === "muted" ? "No muted chats" : filter === "locked" ? "No locked chats" : "No chats yet"}
              body={query ? "Try another name." : filter === "locked" ? "Chats you lock from a chat's menu wait here, behind your PIN." : "Add a friend from the Friends tab and say hi."}
            />
          )}

          {list.map((c) => {
            const n = unread[c.id] ?? 0;
            const isPinned = pinned.includes(c.id);
            const isMuted = muted.includes(c.id);
            const lastAuthor = listPreviewAuthor(me, c.last_author_id, profiles[c.last_author_id ?? ""]?.display_name?.split(" ")[0], c.kind);
            const voice = c.last_message === "Voice message" || c.last_message?.startsWith("📎 voice-");
            return (
              <SwipeRow
                key={c.id}
                onTap={() => openConversation(c.id, null)}
                onLongPress={() => setMenu(c)}
                actions={[
                  {
                    label: n > 0 ? "Read" : "Unread",
                    icon: <CheckCheck className="size-5" />,
                    color: "#5865f2",
                    onClick: () => (n > 0 ? void markRead(c.id) : useApp.setState((s) => ({ unread: { ...s.unread, [c.id]: 1 } }))),
                  },
                  { label: isMuted ? "Unmute" : "Mute", icon: isMuted ? <Bell className="size-5" /> : <BellOff className="size-5" />, color: "#f0a020", onClick: () => toggleMute(c.id) },
                  { label: isPinned ? "Unpin" : "Pin", icon: isPinned ? <PinOff className="size-5" /> : <Pin className="size-5" />, color: "#23a55a", onClick: () => togglePin(c.id) },
                ]}
              >
                <div className={cn("flex items-center gap-3 px-4 py-2.5 active:bg-white/[.05]", isPinned && "bg-white/[.025]")}>
                  {c.kind === "dm" ? (
                    <Avatar userId={c.other_user_id} size={56} showStatus ringClass="ring-rail" />
                  ) : (
                    <Avatar name={c.name} color="#2aabee" size={56} />
                  )}
                  <div className="min-w-0 flex-1 border-b border-white/[.06] pb-2.5">
                    <div className="flex items-center gap-1.5">
                      {c.kind === "group" && <Users className="size-4 shrink-0 text-sub" />}
                      <span className="min-w-0 truncate text-[16.5px] font-semibold">{c.kind === "dm" && c.other_user_id ? <NameTag userId={c.other_user_id} maxBadges={3} /> : titleOf(c)}</span>
                      {isPinned && <Pin className="size-3.5 shrink-0 text-accent" />}
                      {isMuted && <BellOff className="size-3.5 shrink-0 text-sub" />}
                      {inCall.has(c.id) && <Phone className="size-3.5 shrink-0 animate-pulse text-ok" />}
                      <span className={cn("ml-auto shrink-0 text-[13px]", n > 0 && !isMuted ? "text-accent" : "text-sub")}>{formatListTime(c.last_message_at ?? c.created_at)}</span>
                    </div>
                    <div className="mt-0.5 flex items-start gap-2">
                      <span data-i18n-skip className="sensitive line-clamp-2 min-h-[2.5em] flex-1 text-[14.5px] leading-[1.25] text-sub">
                        {c.last_message ? (
                          <>
                            {lastAuthor && <span className="text-txt">{lastAuthor}: </span>}
                            {voice ? (
                              <span className="inline-flex items-center gap-1 text-accent">
                                <Mic className="size-3.5" /> Voice message
                              </span>
                            ) : (
                              emojiPlain(c.last_message)
                            )}
                          </>
                        ) : (
                          <i>No messages yet</i>
                        )}
                      </span>
                      {n > 0 ? (
                        <span className={cn("mt-1 min-w-[22px] rounded-full px-1.5 text-center text-[13px] leading-[22px] font-bold text-white", isMuted ? "bg-sub/60" : "bg-accent")}>
                          {n > 999 ? "999+" : n}
                        </span>
                      ) : isPinned ? (
                        <Pin className="mt-1 size-4 rotate-45 text-sub" />
                      ) : null}
                    </div>
                  </div>
                </div>
              </SwipeRow>
            );
          })}

          {filter !== "locked" && newContacts.length > 0 && (
            <>
              <p className="px-4 pt-4 pb-1 text-[13px] font-semibold text-sub uppercase">Friends</p>
              {newContacts.map((p) => (
                <button key={p!.id} onClick={() => void openDM(p!.id)} className="flex w-full items-center gap-3 px-4 py-2 text-left active:bg-white/5">
                  <Avatar userId={p!.id} size={44} showStatus ringClass="ring-rail" />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{p!.display_name}</div>
                    <div className="truncate text-sm text-sub">@{p!.username}</div>
                  </div>
                </button>
              ))}
            </>
          )}
            </>
          )}
        </div>
      </div>

      {editFolder && chatFolders.some((f) => f.id === editFolder) && (
        <NestFolderEditor
          folder={chatFolders.find((f) => f.id === editFolder)!}
          choices={chatList.map((c) => ({ id: c.id, name: titleOf(c) }))}
          onClose={() => setEditFolder(null)}
        />
      )}
      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu ? titleOf(menu) : undefined}>
        {menu && (
          <SheetGroup>
            <SheetItem icon={pinned.includes(menu.id) ? <PinOff className="size-5" /> : <Pin className="size-5" />} label={pinned.includes(menu.id) ? "Unpin" : "Pin to top"} onClick={() => (togglePin(menu.id), setMenu(null))} />
            <SheetItem icon={muted.includes(menu.id) ? <Bell className="size-5" /> : <BellOff className="size-5" />} label={muted.includes(menu.id) ? "Unmute" : "Mute notifications"} onClick={() => (toggleMute(menu.id), setMenu(null))} />
            <SheetItem icon={<CheckCheck className="size-5" />} label="Mark as read" onClick={() => (void markRead(menu.id), setMenu(null))} />
            <SheetItem icon={<Mail className="size-5" />} label="Mark as unread" onClick={() => (void import("@/lib/nightly198").then(({ markUnread }) => markUnread(menu.id)), useApp.setState((s) => ({ unread: { ...s.unread, [menu.id]: Math.max(1, s.unread[menu.id] ?? 0) } })), setMenu(null))} />
            <SheetItem icon={(archived ?? []).includes(menu.id) ? <ArchiveRestore className="size-5" /> : <Archive className="size-5" />} label={(archived ?? []).includes(menu.id) ? "Unarchive" : "Archive"} onClick={() => (toggleArchive(menu.id), setMenu(null))} />
            <SheetItem
              icon={(locked ?? []).includes(menu.id) ? <LockOpen className="size-5" /> : <Lock className="size-5" />}
              label={(locked ?? []).includes(menu.id) ? "Unlock chat" : "Lock chat"}
              onClick={() => {
                const wasLocked = (locked ?? []).includes(menu.id);
                toggleLock(menu.id);
                setMenu(null);
                toast(wasLocked ? "Chat unlocked" : "Chat locked — find it under Locked in your chat list", "success");
              }}
            />
          </SheetGroup>
        )}
      </Sheet>
    </div>
  );
}
