"use client";

import { emojiPlain } from "@/lib/customEmoji";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, CheckCheck, ChevronDown, ChevronUp, Clock, Disc3, Film, Gamepad2, Link2, Phone, Pin, Radio, Search, ShieldCheck, SquarePen, Users, Zap } from "lucide-react";
import { openDistributionHub } from "@/components/distribution/DistributionPanelHub";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useDistributionPanelEnabled } from "@/lib/distributionPanel";
import { useApp, openModal, toast } from "@/store/app";
import { usePrefs } from "@/store/prefs";
import { friendIds, markRead, openConversation, openDM } from "@/lib/data";
import { cn, formatListTime } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { createNestFolder, moveChatInList, sortChats, useSpacePrefs } from "@/lib/spacePrefs";
import NestFolderEditor from "./NestFolderEditor";
import { deleteChatFolder, loadChatFolders, upsertChatFolder } from "@/lib/chatFolders";
import { badgeLabel, folderUnread } from "@/lib/folderBadges";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import NotificationPanel, { NotificationBellButton } from "@/components/chat/NotificationPanel";
import StatusTray from "@/components/chat/StatusTray";
import DeviceBar from "@/components/phone/DeviceBar";
import HomeWidgets from "@/components/phone/HomeWidgets";
import GuideLauncher from "@/components/guide/GuideSheet";
import type { ChatListItem } from "@/lib/types";
import { emptySearchCopy, listPreviewAuthor } from "@/lib/hundred";
import { CatchUpCard } from "@/components/round/DeskCards";
import { ChecklistCard, FollowingCard, SpotlightCard, WelcomeServerCard } from "./HomeCards";
import EmptyState from "@/components/ui/EmptyState";
import LobbyGiftCard from "./LobbyGiftCard";
import DraftVaultCard from "@/components/chat/DraftVaultCard";
import NightlyChatTools from "@/components/chat/NightlyChatTools";
import GlobalSearch from "@/components/chat/GlobalSearch";
import { useStored } from "@/components/apps/pro/kit";
import ChatLockGate from "@/components/chat/ChatLockGate";
import { isChatLockUnlocked } from "@/lib/chatLock";
import { filterMenuItems, groupMenuItems, pinnedFirst, pushRecent, recentItems, togglePin, type MenuItemDef } from "@/lib/menuClean";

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

/** Does this text @-mention the given username (or @everyone)? Word-boundary match. */
export function textMentionsUser(text: string | null | undefined, username: string | null | undefined): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  if (/(^|\s)@everyone\b/.test(lower)) return true;
  if (!username) return false;
  const u = username.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)@${u}\\b`).test(lower);
}

export default function HomeSidebar() {
  const chatList = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const unread = useApp((s) => s.unread);
  const presence = useApp((s) => s.presence);
  const filter = useApp((s) => s.chatFilter);
  const chatFolderId = useApp((s) => s.chatFolderId);
  const nestFolders = useSpacePrefs((s) => s.nestFolders);
  const chatFolders = useMemo(() => nestFolders.filter((f) => f.kind === "chat"), [nestFolders]);
  const [editFolder, setEditFolder] = useState<string | null>(null);
  const search = useApp((s) => s.search);
  const conversationId = useApp((s) => s.conversationId);
  const friendships = useApp((s) => s.friendships);
  const me = useApp((s) => s.userId);
  const pinned = usePrefs((s) => s.pinned);
  const muted = usePrefs((s) => s.muted);
  const mutedSet = useMemo(() => new Set(muted ?? []), [muted]);
  const archived = usePrefs((s) => s.archived);
  const lockedChats = usePrefs((s) => s.locked);
  // Chat Lock gate (1.93.0): session unlock state, re-read on lockTick.
  const [lockTick, setLockTick] = useState(0);
  const lockUnlocked = lockTick > -1 && isChatLockUnlocked();

  const pending = friendships.filter((f) => f.status === "pending" && f.addressee_id === me).length;
  const chatOrder = useSpacePrefs((s) => s.chatOrder);
  const [reorderChats, setReorderChats] = useState(false);
  const [globalSearch, setGlobalSearch] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  // Nexus AI (and anything else) can open message search with a query
  useEffect(() => {
    const on = (e: Event) => {
      setGlobalQuery((e as CustomEvent<{ query?: string }>).detail?.query ?? "");
      setGlobalSearch(true);
    };
    window.addEventListener("nexus:global-search", on);
    return () => window.removeEventListener("nexus:global-search", on);
  }, []);
  // Mark all chats as read (1.61.0): button above + the quick switcher /
  // command palette dispatch "nexus:mark-all-read".
  const markAllRead = async () => {
    const ids = Object.entries(useApp.getState().unread).filter(([, n]) => n > 0).map(([id]) => id);
    if (!ids.length) return;
    await Promise.all(ids.map((id) => markRead(id).catch(() => undefined)));
    useApp.setState((s) => ({ unread: Object.fromEntries(Object.keys(s.unread).map((k) => [k, 0])) }));
    toast(`Marked ${ids.length} chat${ids.length === 1 ? "" : "s"} as read`, "success");
  };
  useEffect(() => {
    const on = () => void markAllRead();
    window.addEventListener("nexus:mark-all-read", on);
    return () => window.removeEventListener("nexus:mark-all-read", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const panelOn = useDistributionPanelEnabled();
  const [menuQuery, setMenuQuery] = useState("");
  const [menuPins, setMenuPins] = useStored<string[]>("menu.pins", []);
  const [openGroups, setOpenGroups] = useStored<Record<string, boolean>>("menu.groups", { people: true, create: true, tools: true, play: false });
  const [menuRecents, setMenuRecents] = useStored<string[]>("menu.recents", []);
  const [menuDensity, setMenuDensity] = useStored<"comfortable" | "compact">("menu.density", "comfortable");
  // 1.49.0: the in-app widgets live in their own collapsible section inside
  // the scroll area (they used to stack in the fixed block above the folder
  // tabs, where they crowded — and visually overlapped — the bottom profile
  // bar). Collapsed state persists per device.
  const [widgetsOpen, setWidgetsOpen] = useStored<boolean>("home.widgetsOpen", true);

  const titleOf = (c: ChatListItem) =>
    c.kind === "dm" ? profiles[c.other_user_id ?? ""]?.display_name ?? "Direct message" : c.name ?? "Group";

  // Chat-folder cloud sync (slate 2026-12-23): folders used to live only in
  // this device's space prefs. Now they also sync through the chat_folders
  // table — pull on sign-in, debounced push on change, deletes propagate.
  // Fully fail-soft: pre-migration the server calls no-op and folders stay
  // local exactly as before.
  const folderSync = useRef<{ known: Set<string>; busy: boolean; server: boolean }>({ known: new Set(), busy: false, server: false });
  useEffect(() => {
    if (!me) return;
    let live = true;
    void loadChatFolders(me).then(({ folders, server }) => {
      if (!live) return;
      // Only a real server read is authoritative; the local fallback mirrors
      // this device and must not duplicate what's already in the sidebar.
      if (!server) return;
      folderSync.current.server = true;
      folderSync.current.known = new Set(folders.map((f) => f.id));
      folderSync.current.busy = true;
      useSpacePrefs.setState((s) => {
        const merged = [...s.nestFolders];
        folders.forEach((sf, i) => {
          const ix = merged.findIndex((f) => f.id === sf.id);
          if (ix >= 0) merged[ix] = { ...merged[ix], name: sf.name, itemIds: sf.conversationIds };
          else if (!merged.some((f) => f.kind === "chat" && f.name === sf.name))
            merged.push({ id: sf.id, name: sf.name, color: ["#5865f2", "#eb459e", "#23a55a", "#f0b232"][i % 4], kind: "chat" as const, itemIds: sf.conversationIds });
        });
        return { nestFolders: merged };
      });
      folderSync.current.busy = false;
    });
    return () => {
      live = false;
    };
  }, [me]);
  useEffect(() => {
    if (!me) return;
    let timer: number | undefined;
    const push = async () => {
      if (folderSync.current.busy) return;
      folderSync.current.busy = true;
      try {
        const local = useSpacePrefs.getState().nestFolders.filter((f) => f.kind === "chat");
        const remaps = new Map<string, string>();
        for (const [i, f] of local.entries()) {
          const saved = await upsertChatFolder(me, { id: f.id, name: f.name, emoji: "📁", position: i, conversationIds: f.itemIds }, folderSync.current.server);
          if (saved.id !== f.id) remaps.set(f.id, saved.id);
          folderSync.current.known.add(saved.id);
        }
        for (const id of [...folderSync.current.known]) {
          if (!local.some((f) => f.id === id || remaps.get(f.id) === id)) {
            await deleteChatFolder(me, { id, name: "", emoji: "", position: 0, conversationIds: [] }, folderSync.current.server);
            folderSync.current.known.delete(id);
          }
        }
        if (remaps.size) {
          useSpacePrefs.setState((s) => ({
            nestFolders: s.nestFolders.map((f) => (remaps.has(f.id) ? { ...f, id: remaps.get(f.id)! } : f)),
          }));
          if (chatFolderId && remaps.has(chatFolderId)) useApp.setState({ chatFolderId: remaps.get(chatFolderId)! });
        }
      } finally {
        folderSync.current.busy = false;
      }
    };
    const unsub = useSpacePrefs.subscribe((s, prev) => {
      if (s.nestFolders === prev.nestFolders || folderSync.current.busy) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void push(), 900);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const activeCalls = useMemo(() => {
    const set = new Set<string>();
    for (const p of Object.values(presence)) if (p.voice) set.add(p.voice);
    return set;
  }, [presence]);

  // Smart Mentions filter (v1.66.0): unread chats whose latest message
  // @-mentions me (or @everyone). The chat list only carries the latest
  // message, so this is a "latest message mentions you" view — honest scope.
  const myUsername = me ? profiles[me]?.username : null;
  const mentionsMe = (c: (typeof chatList)[number]) => (unread[c.id] ?? 0) > 0 && textMentionsUser(c.last_message, myUsername);

  const counts = useMemo(
    () => {
      const live = chatList.filter((c) => !archived.includes(c.id) && !lockedChats.includes(c.id));
      const sum = (rows: typeof live) => rows.reduce((n, c) => n + (unread[c.id] ?? 0), 0);
      return {
        all: sum(live),
        dm: sum(live.filter((c) => c.kind === "dm")),
        group: sum(live.filter((c) => c.kind === "group")),
        unread: sum(live),
        mentions: sum(live.filter((c) => (unread[c.id] ?? 0) > 0 && textMentionsUser(c.last_message, myUsername))),
        pinned: sum(live.filter((c) => pinned.includes(c.id))),
        muted: sum(live.filter((c) => muted.includes(c.id))),
        archived: chatList.filter((c) => archived.includes(c.id)).reduce((n, c) => n + (unread[c.id] ?? 0), 0),
        locked: chatList.filter((c) => lockedChats.includes(c.id)).reduce((n, c) => n + (unread[c.id] ?? 0), 0),
      } as Record<string, number>;
    },
    [chatList, unread, archived, pinned, muted, myUsername, lockedChats],
  );

  const q = search.trim().toLowerCase();
  const visible = useMemo(() => {
    const filtered = chatList.filter((c) => {
      const isArchived = archived.includes(c.id);
      if (chatFolderId) {
        const folder = chatFolders.find((f) => f.id === chatFolderId);
        if (!folder?.itemIds.includes(c.id)) return false;
        // Chat Lock (1.94.0 fix): the folder branch used to skip the lock
        // check entirely, so a locked chat sitting in a custom folder
        // stayed fully visible — title and last message — with no PIN.
        // Locked chats hide in folders too; the Locked filter is the
        // only way in, exactly like the main list.
        if (lockedChats.includes(c.id)) return false;
        if (q) {
          const p = c.other_user_id ? profiles[c.other_user_id] : undefined;
          return `${titleOf(c)} ${p?.username ?? ""} ${c.last_message ?? ""}`.toLowerCase().includes(q);
        }
        return true;
      }
      if (filter === "archived") return isArchived;
      if (isArchived) return false;
      const isLocked = lockedChats.includes(c.id);
      if (filter === "locked") return isLocked;
      if (isLocked) return false;
      if (filter === "pinned" && !pinned.includes(c.id)) return false;
      if (filter === "muted" && !muted.includes(c.id)) return false;
      if (filter === "dm" && c.kind !== "dm") return false;
      if (filter === "group" && c.kind !== "group") return false;
      if (filter === "unread" && !(unread[c.id] > 0)) return false;
      if (filter === "mentions" && !mentionsMe(c)) return false;
      if (q) {
        const p = c.other_user_id ? profiles[c.other_user_id] : undefined;
        const hay = `${titleOf(c)} ${p?.username ?? ""} ${c.last_message ?? ""}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
    return sortChats(filtered);
    // titleOf uses profiles — include them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatList, filter, unread, q, profiles, chatOrder, me, archived, pinned, muted, lockedChats, chatFolderId, chatFolders]);
  const visibleIds = useMemo(() => visible.map((c) => c.id), [visible]);

  // Friends without a chat yet that match the search → start a new DM
  const dmPartners = new Set(chatList.filter((c) => c.kind === "dm").map((c) => c.other_user_id));
  const newContacts = q
    ? friendIds()
        .filter((id) => !dmPartners.has(id))
        .map((id) => profiles[id])
        .filter((p) => p && `${p.display_name} ${p.username}`.toLowerCase().includes(q))
    : [];

  return (
    <div className="relative flex h-full flex-col">
      <NotificationPanel />
      <GlobalSearch open={globalSearch} onClose={() => setGlobalSearch(false)} initialQuery={globalQuery} />
      {/* search header */}
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sub" />
          <input
            value={search}
            onChange={(e) => useApp.setState({ search: e.target.value })}
            placeholder="Search"
            className="w-full rounded-full bg-rail py-2 pr-3 pl-9 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
        </div>
        <button
          type="button"
          onClick={() => setGlobalSearch(true)}
          title="Search messages"
          aria-label="Search messages"
          className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
        >
          <Search className="size-[18px]" />
        </button>
        <NotificationBellButton className="size-9 text-sub hover:text-txt" />
        {Object.values(unread).some((n) => n > 0) && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            title="Mark all chats as read"
            aria-label="Mark all chats as read"
            className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
          >
            <CheckCheck className="size-[18px]" />
          </button>
        )}
        {visible.length > 1 && (
          <button
            type="button"
            onClick={() => {
              haptic.select();
              setReorderChats((v) => !v);
            }}
            aria-pressed={reorderChats}
            title={reorderChats ? "Done reordering" : "Reorder chats & groups (left-click ↑↓)"}
            className={cn(
              "grid size-9 place-items-center rounded-full text-sm font-bold transition",
              reorderChats ? "bg-accent text-white" : "text-sub hover:bg-hover hover:text-txt",
            )}
          >
            ↕
          </button>
        )}
        <button
          onClick={() => openModal("newGroup")}
          className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
          title="New group"
        >
          <SquarePen className="size-[18px]" />
        </button>
      </div>
      <div className="car-extra">
        <DeviceBar />
        <GuideLauncher />
        <button
          type="button"
          onClick={() => useApp.setState({ hub: "apps", appsTool: "nexusai", mobileTab: "apps" })}
          title="Nexus AI — on-device assistant"
          className="mx-2 mt-1.5 flex w-[calc(100%-1rem)] items-center gap-2 rounded-2xl bg-rail px-3 py-2 text-left text-sm text-sub transition hover:bg-hover hover:text-txt"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-white">
            <Bot className="size-4" />
          </span>
          <span className="min-w-0 flex-1 truncate">Ask Nexus AI — commands & answers</span>
        </button>
      </div>

      {/* Telegram folder tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-black/20 px-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => useApp.setState({ chatFilter: f.id, chatFolderId: null })}
            className={cn(
              "relative flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm font-medium whitespace-nowrap transition",
              (f.id === "pinned" || f.id === "muted" || f.id === "archived") && "car-extra",
              filter === f.id ? "text-accent" : "text-sub hover:text-txt",
            )}
          >
            {f.label}
            {counts[f.id] > 0 && (
              <span className="rounded-full bg-sub/30 px-1.5 text-[11px] font-bold text-txt">{counts[f.id]}</span>
            )}
            {filter === f.id && <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t bg-accent" />}
          </button>
        ))}
        {chatFolders.map((folder) => {
          const n = folderUnread({ id: folder.id, conversationIds: folder.itemIds }, unread, mutedSet);
          return (
            <button
              key={folder.id}
              onClick={() => {
                if (chatFolderId === folder.id) setEditFolder(folder.id);
                else useApp.setState({ chatFolderId: folder.id });
              }}
              className={cn("relative flex items-center gap-1.5 px-3 py-2 text-sm font-medium whitespace-nowrap text-white", chatFolderId === folder.id && "rounded-t-lg")}
              style={{ color: folder.color }}
              aria-label={n > 0 ? `${folder.name}, ${n} unread` : folder.name}
            >
              {folder.name}
              {n > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{badgeLabel(n)}</span>}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setEditFolder(createNestFolder("chat"))}
          className="px-3 py-2 text-sm font-medium whitespace-nowrap text-sub hover:text-txt"
        >
          + Folder
        </button>
      </div>

      {editFolder && chatFolders.some((f) => f.id === editFolder) && (
        <NestFolderEditor
          folder={chatFolders.find((f) => f.id === editFolder)!}
          choices={chatList.map((c) => ({ id: c.id, name: titleOf(c) }))}
          onClose={() => setEditFolder(null)}
        />
      )}
      <StatusTray />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {/* Cleaner menu: grouped, searchable, pinnable — every route preserved */}
        {(() => {
          type Item = MenuItemDef & { icon: React.ReactNode; href?: string; onClick?: () => void; badge?: number; active?: boolean };
          const items: Item[] = [
            { id: "friends", label: "Friends", group: "people", keywords: "people dm requests", icon: <Users className="size-5" />, onClick: () => openConversation(null, null), badge: pending, active: conversationId === null },
            { id: "share", label: "Share & Drop", group: "create", keywords: "file drop send share", icon: <Radio className="size-5 text-[#c6b8ff]" />, href: "/share" },
            { id: "presave", label: "Pre-save links", group: "create", keywords: "music presave release link", icon: <Link2 className="size-5 text-[#c6b8ff]" />, href: "/presave/index.html" },
            ...(panelOn ? [{ id: "panel", label: "Panel", group: "create" as const, keywords: "distribution music panel", icon: <Disc3 className="size-5 text-[#e4a15a]" />, onClick: () => openDistributionHub() }] : []),
            { id: "power", label: "Power Desk", group: "tools", keywords: "kanban meeting event packing flashcards plan", icon: <Zap className="size-5 text-[#ffd400]" />, href: "/power" },
            { id: "guard", label: "Nexus Guard", group: "tools", keywords: "safety security guard", icon: <ShieldCheck className="size-5 text-[#34d399]" />, href: "/guard" },
            { id: "convert", label: "Video converter", group: "tools", keywords: "mov hevc mp4 video convert", icon: <Film className="size-5 text-[#fb7185]" />, href: "/convert" },
            { id: "phone", label: "Phone Link", group: "tools", keywords: "phone ring device link", icon: <Phone className="size-5 text-[#c6b8ff]" />, href: "/phone" },
            { id: "playgta", label: "PlayGTA", group: "play", keywords: "game city gta play", icon: <Gamepad2 className="size-5 text-[#f59e0b]" />, href: "/playgta" },
          ];
          const visibleItems = filterMenuItems(items, menuQuery);
          const { pinned, rest } = pinnedFirst(visibleItems, menuPins);
          const searching = menuQuery.trim().length > 0;
          const recents = searching ? [] : recentItems(visibleItems, menuRecents, menuPins);
          const groupedRest = rest.filter((i) => !recents.some((r) => r.id === i.id));
          const renderItem = (item: Item) => {
            const isPinned = menuPins.includes(item.id);
            const inner = (
              <>
                {item.icon}
                <span className="flex-1 truncate font-medium">{item.label}</span>
                {!!item.badge && item.badge > 0 && <span className="rounded-full bg-dnd px-1.5 text-xs font-bold text-white">{item.badge}</span>}
              </>
            );
            const cls = cn("flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 text-left transition", menuDensity === "compact" ? "py-1.5 text-sm" : "py-2.5", item.active ? "bg-active text-white" : "text-sub hover:bg-hover hover:text-txt");
            return (
              <div key={item.id} className="group/menu mb-1 flex items-stretch">
                {item.href ? <a href={item.href} onClick={() => setMenuRecents(pushRecent(menuRecents, item.id))} className={cls}>{inner}</a> : <button type="button" onClick={() => { setMenuRecents(pushRecent(menuRecents, item.id)); item.onClick?.(); }} className={cls}>{inner}</button>}
                <button
                  type="button"
                  title={isPinned ? `Unpin ${item.label}` : `Pin ${item.label} to top`}
                  aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label} to top`}
                  aria-pressed={isPinned}
                  onClick={() => setMenuPins(togglePin(menuPins, item.id))}
                  className={cn("grid w-8 shrink-0 place-items-center rounded-lg transition", isPinned ? "text-[#ffd400]" : "text-sub opacity-0 hover:bg-hover hover:text-txt focus:opacity-100 group-hover/menu:opacity-100")}
                >
                  <Pin className="size-3.5" />
                </button>
              </div>
            );
          };
          return (
            <div className="car-extra mb-2">
              <div className="relative mb-1 px-1">
                <Search className="absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-sub" />
                <input
                  value={menuQuery}
                  onChange={(e) => setMenuQuery(e.target.value)}
                  placeholder="Find a tool…"
                  aria-label="Search menu tools"
                  className="w-full rounded-full bg-rail py-1.5 pr-3 pl-8 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
                />
              </div>
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="text-[11px] font-bold tracking-wide text-sub uppercase">Menu</span>
                <button type="button" aria-pressed={menuDensity === "compact"} title="Toggle compact menu" onClick={() => setMenuDensity(menuDensity === "compact" ? "comfortable" : "compact")} className="rounded-full bg-rail px-2.5 py-1 text-[11px] font-semibold text-sub hover:text-txt">
                  {menuDensity === "compact" ? "Compact ✓" : "Compact"}
                </button>
              </div>
              {recents.length > 0 && (
                <div className="mb-1">
                  <p className="flex items-center gap-1.5 px-3 pt-1 pb-0.5 text-[11px] font-bold tracking-wide text-sub uppercase"><Clock className="size-3" /> Recent</p>
                  {recents.map(renderItem)}
                </div>
              )}
              {pinned.length > 0 && (
                <div className="mb-1">
                  <p className="flex items-center gap-1.5 px-3 pt-1 pb-0.5 text-[11px] font-bold tracking-wide text-sub uppercase"><Pin className="size-3" /> Pinned</p>
                  {pinned.map(renderItem)}
                </div>
              )}
              {groupMenuItems(groupedRest).map((group) => {
                const open = searching || openGroups[group.id] !== false;
                return (
                  <div key={group.id} className="mb-1">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenGroups({ ...openGroups, [group.id]: !open })}
                      className="flex w-full items-center gap-1 px-3 pt-1.5 pb-0.5 text-left text-[11px] font-bold tracking-wide text-sub uppercase hover:text-txt"
                    >
                      <span className="flex-1">{group.label}</span>
                      <span className="rounded-full bg-sub/20 px-1.5 text-[10px]">{group.items.length}</span>
                      {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    </button>
                    {open && group.items.map(renderItem)}
                  </div>
                );
              })}
              {visibleItems.length === 0 && <p className="px-3 py-3 text-center text-sm text-sub">No tools match “{menuQuery}”.</p>}
            </div>
          );
        })()}

        {/* Widgets (1.49.0): collapsible section inside the scroll area —
            New Chats + the founder widget scroll with the list and can never
            overlap the bottom profile bar. */}
        <div className="car-extra mb-2">
          <button
            type="button"
            aria-expanded={widgetsOpen}
            onClick={() => setWidgetsOpen(!widgetsOpen)}
            className="flex w-full items-center gap-1 px-3 pt-1.5 pb-1 text-left text-[11px] font-bold tracking-wide text-sub uppercase hover:text-txt"
          >
            <span className="flex-1">Widgets</span>
            {widgetsOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
          {widgetsOpen && (
            <div className="px-1 pb-1">
              {/* 1.58.0: a widget crash must not take the whole sidebar down */}
              <ErrorBoundary label="Widgets" resetKey={widgetsOpen ? "open" : "closed"}>
                <HomeWidgets />
              </ErrorBoundary>
            </div>
          )}
        </div>

        <div className="car-extra">
          <LobbyGiftCard />
          <ChecklistCard />
          <WelcomeServerCard />
          <SpotlightCard />
          <FollowingCard />
          <DraftVaultCard />
          <NightlyChatTools />
          <CatchUpCard
            chats={chatList.filter((chat) => !lockedChats.includes(chat.id)).map((chat) => ({ id: chat.id, kind: chat.kind, name: chat.name, lastAt: chat.last_message_at }))}
            unread={unread}
          />
        </div>

        {filter === "locked" && !lockUnlocked ? (
          <ChatLockGate onUnlocked={() => setLockTick((t) => t + 1)} />
        ) : (
          <>
        {visible.length === 0 && newContacts.length === 0 && (
          <EmptyState
            className="py-8"
            icon={filter === "locked" ? "🔒" : "💬"}
            title={q ? "No matches" : filter === "unread" ? "All caught up" : filter === "locked" ? "No locked chats" : "No chats yet"}
            body={q ? emptySearchCopy(true, false) : filter === "unread" ? `${emptySearchCopy(false, true)} ✨` : filter === "locked" ? "Open a chat's menu and choose Lock chat to keep it behind your PIN." : `${emptySearchCopy(false, false)} — add a friend and say hi!`}
            action={
              !q && filter === "all" ? (
                <button type="button" onClick={() => useApp.setState({ mobileTab: "friends", hub: null })} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white transition hover:brightness-110">
                  Find friends
                </button>
              ) : undefined
            }
          />
        )}

        {visible.map((c, idx) => {
          const n = unread[c.id] ?? 0;
          const active = conversationId === c.id;
          const lastAuthor = listPreviewAuthor(me, c.last_author_id, profiles[c.last_author_id ?? ""]?.display_name, c.kind);
          return (
            <div key={c.id} className="flex items-stretch gap-0.5">
              {reorderChats && (
                <div className="flex flex-col justify-center gap-0.5 py-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    title="Move up"
                    aria-label={`Move ${titleOf(c)} up`}
                    onClick={() => {
                      if (moveChatInList(visibleIds, c.id, -1)) haptic.light();
                    }}
                    className="grid size-6 place-items-center rounded-md bg-white/5 text-sub hover:bg-hover hover:text-txt disabled:opacity-25"
                  >
                    <ChevronUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === visible.length - 1}
                    title="Move down"
                    aria-label={`Move ${titleOf(c)} down`}
                    onClick={() => {
                      if (moveChatInList(visibleIds, c.id, 1)) haptic.light();
                    }}
                    className="grid size-6 place-items-center rounded-md bg-white/5 text-sub hover:bg-hover hover:text-txt disabled:opacity-25"
                  >
                    <ChevronDown className="size-3.5" />
                  </button>
                </div>
              )}
              <button
                title="Right-click to mark as unread"
                onContextMenu={(e) => {
                  // 1.98.0: mark as unread (device-local, survives refresh;
                  // opening the chat clears it).
                  e.preventDefault();
                  void import("@/lib/nightly198").then(({ markUnread }) => {
                    markUnread(c.id);
                    useApp.setState((s) => ({ unread: { ...s.unread, [c.id]: Math.max(1, s.unread[c.id] ?? 0) } }));
                    toast("Marked as unread", "success");
                  });
                }}
                onClick={() => {
                  if (reorderChats) return;
                  openConversation(c.id, null);
                }}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition",
                  active ? "bg-accent/90 text-white" : "hover:bg-hover",
                  reorderChats && "cursor-default opacity-90",
                )}
              >
                {c.kind === "dm" ? (
                  <Avatar userId={c.other_user_id} size={50} showStatus ringClass={active ? "ring-accent" : "ring-side"} />
                ) : (
                  <Avatar name={c.name} color="#2aabee" size={50} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {c.kind === "group" && <Users className={cn("size-3.5 shrink-0", active ? "text-white" : "text-sub")} />}
                    <span className="min-w-0 truncate font-semibold">
                      {c.kind === "dm" && c.other_user_id && !active ? <NameTag userId={c.other_user_id} /> : titleOf(c)}
                    </span>
                    {activeCalls.has(c.id) && <Phone className="size-3.5 shrink-0 text-ok" />}
                    <span className={cn("ml-auto shrink-0 text-xs", active ? "text-white/80" : "text-sub")}>
                      {formatListTime(c.last_message_at ?? c.created_at)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn("sensitive min-w-0 truncate text-sm", active ? "text-white/85" : "text-sub")}>
                      {c.last_message ? (
                        <>
                          {lastAuthor && <span className={active ? "text-white" : "text-txt"}>{lastAuthor}: </span>}
                          {emojiPlain(c.last_message)}
                        </>
                      ) : (
                        <i>No messages yet</i>
                      )}
                    </span>
                    {n > 0 && (
                      <span
                        className={cn(
                          "ml-auto min-w-[22px] shrink-0 rounded-full px-1.5 text-center text-xs leading-[22px] font-bold",
                          active ? "bg-white text-accent" : "bg-accent text-white",
                        )}
                      >
                        {n > 999 ? "999+" : n}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </div>
          );
        })}
          </>
        )}

        {newContacts.length > 0 && !(filter === "locked" && !lockUnlocked) && (
          <>
            <p className="px-3 pt-4 pb-1 text-xs font-bold tracking-wide text-sub uppercase">Friends</p>
            {newContacts.map((p) => (
              <button
                key={p!.id}
                onClick={() => void openDM(p!.id)}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-hover"
              >
                <Avatar userId={p!.id} size={40} showStatus />
                <div className="min-w-0">
                  <div className="truncate font-semibold">{p!.display_name}</div>
                  <div className="truncate text-xs text-sub">@{p!.username}</div>
                </div>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
