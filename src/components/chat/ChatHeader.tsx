"use client";

import { useChatFx } from "@/lib/chatFx";
import { TypingAnim } from "./TypingBubbles";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { LucideIcon } from "lucide-react";
import { Archive, ArchiveRestore, Bell, BellOff, Bookmark, Bot, CalendarDays, ChevronLeft, Clock, Download, EyeOff, Folder, Hash, Image as ImageIcon, Images, Languages, Lock, LockOpen, Mail, Maximize2, Megaphone, MessageSquare, MoonStar, MoreHorizontal, Music, Phone, Pin, PinOff, ScrollText, Search, StickyNote, Users, Video, Volume2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useApp, conversationTitle, findChannel, openProfileCard, toast } from "@/store/app";
import { haptic } from "@/lib/haptics";
import { useChat } from "@/store/chat";
import { useCall, startCall } from "@/lib/call";
import { clearSharedWallpaper, getChatWallpaper, saveSharedWallpaper, saveSharedWallpaperUrl, subscribeChatWallpapers } from "@/lib/chatWallpaper";
import { WALLPAPER_PRESETS, presetCss, presetStars, type WallpaperPreset } from "@/lib/wallpaperPresets";

/** Render a preset scene to a PNG and share it as this chat's wallpaper. */
async function applyWallpaperPreset(conversationId: string, p: WallpaperPreset): Promise<void> {
  const W = 900;
  const H = 1600;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.stops[0]);
  grad.addColorStop(0.55, p.stops[1]);
  grad.addColorStop(1, p.stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, color] of p.glows) {
    const g = ctx.createRadialGradient((x / 100) * W, (y / 100) * H, 0, (x / 100) * W, (y / 100) * H, (r / 100) * W);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (p.stars) {
    for (const s of presetStars(p.id)) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("render failed");
  await saveSharedWallpaper(conversationId, new File([blob], `wallpaper-${p.id}.png`, { type: "image/png" }));
}
import { usePrefs, toggleArchive, toggleLock, toggleMute, togglePin } from "@/store/prefs";
import { createNestFolder, fileInNestFolder, useSpacePrefs } from "@/lib/spacePrefs";
import { snoozeConversation } from "@/lib/chatReminders";
import { downloadChatExport } from "@/lib/chatExport";
import { MESSAGE_SOUNDS, sfx } from "@/lib/sounds";
import { setPref as setLibPref, usePrefs as useLibPrefs, type MessageSoundId } from "@/lib/prefs";
import { CHAT_NOTIFY_MODES, notifyModeFor } from "@/lib/notifyModes";
import { cn } from "@/lib/utils";
import Avatar, { statusLabel } from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import { useCompactNav } from "@/lib/useCarMode";
import { fitCount } from "@/lib/uiFit";
import E2eeBadge from "./E2eeBadge";
import { PinnedMessagesMenu, StarredMessagesMenu } from "./PinsBar";

import { typingNames } from "@/lib/megaChat";
import { JumpToDateModal, MemberSearchModal, QuietHoursModal } from "./MegaChatModals";
import { ThreadSummarySheet } from "./ThreadSummary";
import { setTranslateEnabledFor, translateEnabledFor, translateSupported } from "@/lib/chatTranslate";
import { isSeenHidden, setSeenHidden, subscribeChatPrivacy } from "@/lib/chatPrivacy";
import { isFollowing, setFollowing, subscribeFollows } from "@/lib/announceFollow";
import { cachedGroupPhoto, loadGroupPhoto, subscribeGroupPhotos } from "@/lib/groupPhoto";
import GroupInfoSheet from "./GroupInfoSheet";

const CallRooms = dynamic(() => import("../call/CallRooms"), { ssr: false });
const ChatScratch = dynamic(() => import("./ChatScratch"), { ssr: false });
const BotsPanel = dynamic(() => import("./BotsPanel"), { ssr: false });
const ChatSearch = dynamic(() => import("./ChatSearch"), { ssr: false });
const MediaGallery = dynamic(() => import("./MediaGallery"), { ssr: false });
const SavedMessages = dynamic(() => import("./SavedMessages"), { ssr: false });
const ChatWallpaperAi = dynamic(() => import("./ChatWallpaperAi"), { ssr: false });

const WALLPAPER_MAX_BYTES = 25 * 1024 * 1024; // any photo; compressed to 1600px before upload

type Action = { id: string; label: string; Icon: LucideIcon; run: () => void; active?: boolean };

export default function ChatHeader({
  conversationId,
  stageExpanded,
  onToggleStage,
}: {
  conversationId: string;
  stageExpanded: boolean;
  onToggleStage: () => void;
}) {
  const mobile = useCompactNav();
  const [rooms, setRooms] = useState(false);
  const [bots, setBots] = useState(false);
  const [jumpDate, setJumpDate] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [memberSearch, setMemberSearch] = useState(false);
  const [search, setSearch] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [groupInfo, setGroupInfo] = useState(false);
  const seenHidden = useSyncExternalStore(subscribeChatPrivacy, () => isSeenHidden(conversationId), () => false);
  const following = useSyncExternalStore(subscribeFollows, () => isFollowing(conversationId), () => false);
  const groupPhoto = useSyncExternalStore(subscribeGroupPhotos, () => cachedGroupPhoto(conversationId), () => null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [translateOn, setTranslateOn] = useState(() => translateEnabledFor(conversationId));
  const [saved, setSaved] = useState(false);
  const [scratch, setScratch] = useState(false);
  const [wallpaperMenu, setWallpaperMenu] = useState(false);
  const [wallpaperAi, setWallpaperAi] = useState(false);
  const [folderMenu, setFolderMenu] = useState(false);
  const [soundMenu, setSoundMenu] = useState(false);
  const chatSounds = useLibPrefs((s) => s.chatSounds);
  const chatNotifyModes = useLibPrefs((s) => s.chatNotifyModes);
  const fileRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const [moreMenu, setMoreMenu] = useState(false);
  const [fit, setFit] = useState(99); // how many toolbar buttons fit; the rest go into the ⋯ menu
  const [wide, setWide] = useState(false);
  const wallpaper = useSyncExternalStore(
    subscribeChatWallpapers,
    () => getChatWallpaper(conversationId),
    () => null,
  );
  const title = useApp((s) => conversationTitle(s, conversationId));
  const chat = useApp((s) => s.chatList.find((c) => c.id === conversationId));
  const channel = useApp((s) => findChannel(s, conversationId));
  const presence = useApp((s) => s.presence);
  const profiles = useApp((s) => s.profiles);
  const showMembers = useApp((s) => s.showMembers);
  const typing = useChat((s) => s.typing);
  const inThisCall = useCall((s) => s.status !== "idle" && s.conversationId === conversationId);
  const otherUnread = useApp((s) => Object.entries(s.unread).reduce((n, [id, c]) => n + (id !== conversationId && c > 0 ? 1 : 0), 0));
  const muted = usePrefs((s) => s.muted.includes(conversationId));
  const pinned = usePrefs((s) => s.pinned.includes(conversationId));
  const archived = usePrefs((s) => (s.archived ?? []).includes(conversationId));
  const chatLocked = usePrefs((s) => (s.locked ?? []).includes(conversationId));
  const nestFolders = useSpacePrefs((s) => s.nestFolders);
  const chatFolders = useMemo(() => nestFolders.filter((f) => f.kind === "chat"), [nestFolders]);

  const typers = useMemo(() => {
    const now = Date.now();
    return Object.entries(typing)
      .filter(([, exp]) => exp > now)
      .map(([id]) => profiles[id]?.display_name ?? "Someone");
  }, [typing, profiles]);

  const kind = chat?.kind ?? channel?.kind;
  let subtitle: React.ReactNode = null;
  if (typers.length) {
    subtitle = (
      <span className="flex items-center gap-1 text-accent">
        <TypingDots />
        {typingNames(typers)}
      </span>
    );
  } else if (channel?.topic) {
    subtitle = <span className="text-sub">{channel.topic}</span>;
  } else if (chat?.kind === "dm" && chat.other_user_id) {
    const st = presence[chat.other_user_id]?.status;
    subtitle = <span className={st ? "text-accent" : "text-sub"}>{statusLabel(st).toLowerCase()}</span>;
  } else if (chat?.kind === "group") {
    subtitle = <span className="text-sub">{chat.member_count} members</span>;
  } else if (muted) {
    subtitle = <span className="text-sub">notifications muted</span>;
  }

  const canCall = kind === "dm" || kind === "group";

  useEffect(() => {
    if (kind === "group") void loadGroupPhoto(conversationId);
  }, [kind, conversationId]);

  useEffect(() => {
    setWallpaperMenu(false);
    setSoundMenu(false);
  }, [conversationId]);

  useEffect(() => {
    if (kind === "voice") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && !e.shiftKey) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kind]);

  const actions: Action[] = [];
  if (canCall && !inThisCall) {
    actions.push({ id: "voice", label: "Start voice call", Icon: Phone, run: () => void startCall(conversationId) });
    actions.push({ id: "video", label: "Start video call", Icon: Video, run: () => void startCall(conversationId, { video: true }) });
  }
  actions.push({ id: "call-rooms", label: "Call rooms", Icon: Users, run: () => setRooms(true) });
  if (inThisCall) actions.push({ id: "stage", label: stageExpanded ? "Show chat" : "Expand call", Icon: stageExpanded ? MessageSquare : Maximize2, active: !stageExpanded, run: onToggleStage });
  if (kind !== "voice") {
    actions.push({
      id: "mute",
      label: muted ? "Unmute notifications" : "Mute notifications",
      Icon: muted ? BellOff : Bell,
      active: muted,
      run: () => {
        haptic.light();
        toggleMute(conversationId);
      },
    });
    actions.push({
      id: "pin",
      label: pinned ? "Unpin chat" : "Pin chat",
      Icon: pinned ? PinOff : Pin,
      active: pinned,
      run: () => {
        haptic.light();
        togglePin(conversationId);
        toast(pinned ? "Unpinned" : "Pinned to the top", "success");
      },
    });
    actions.push({
      id: "unread",
      label: "Mark as unread",
      Icon: Mail,
      run: () => {
        haptic.light();
        useApp.setState((s) => ({ unread: { ...s.unread, [conversationId]: Math.max(1, s.unread[conversationId] ?? 0) } }));
        toast("Marked unread", "success");
      },
    });
    actions.push({
      id: "archive",
      label: archived ? "Unarchive chat" : "Archive chat",
      Icon: archived ? ArchiveRestore : Archive,
      active: archived,
      run: () => {
        haptic.light();
        toggleArchive(conversationId);
        toast(archived ? "Back in your chats" : "Archived", "success");
      },
    });
    actions.push({
      id: "lock",
      label: chatLocked ? "Unlock chat" : "Lock chat",
      Icon: chatLocked ? LockOpen : Lock,
      active: chatLocked,
      run: () => {
        haptic.light();
        toggleLock(conversationId);
        toast(chatLocked ? "Chat unlocked" : "Chat locked — find it under Locked in your chat list", "success");
      },
    });
    actions.push({
      id: "folder",
      label: "Chat folder",
      Icon: Folder,
      run: () => {
        haptic.light();
        setMoreMenu(false);
        setFolderMenu((v) => !v);
      },
    });
    const exportNameOf = (id: string) => {
      const p = useApp.getState().profiles[id];
      return p?.display_name ?? p?.username ?? "Someone";
    };
    const runExport = (format: "txt" | "html") => {
      toast("Preparing export…", "info");
      void downloadChatExport(conversationId, typeof title === "string" ? title : "Chat", exportNameOf, format).then(
        (n) => toast(`Exported ${n} messages`, "success"),
        () => toast("Export failed", "error"),
      );
    };
    actions.push({ id: "export", label: "Export chat", Icon: Download, run: () => runExport("txt") });
    actions.push({ id: "exportHtml", label: "Export chat (HTML)", Icon: Download, run: () => runExport("html") });
    actions.push({
      id: "sound",
      label: "Notification sound",
      Icon: Music,
      active: !!chatSounds?.[conversationId],
      run: () => {
        haptic.light();
        setMoreMenu(false);
        setSoundMenu((v) => !v);
      },
    });
    actions.push({ id: "search", label: "Find in chat", Icon: Search, run: () => setSearch(true) });
    actions.push({ id: "gallery", label: "Media, files & links", Icon: Images, run: () => setGallery(true) });
    actions.push({
      id: "translate",
      label: translateOn ? "Translation on (this chat)" : "Translate this chat",
      Icon: Languages,
      active: translateOn,
      run: () => {
        const next = !translateOn;
        setTranslateEnabledFor(conversationId, next);
        setTranslateOn(next);
        toast(
          next
            ? translateSupported()
              ? "Translation on — other languages in this chat are translated on this device"
              : "Translation on — this browser has no on-device translator, so messages stay as written"
            : "Translation off for this chat",
          "success",
        );
      },
    });
    actions.push({ id: "summary", label: "Summarize thread", Icon: ScrollText, run: () => setSummaryOpen(true) });
    actions.push({ id: "jumpdate", label: "Jump to date", Icon: CalendarDays, run: () => setJumpDate(true) });
    actions.push({ id: "quiet", label: "Quiet hours (this device)", Icon: MoonStar, run: () => setQuiet(true) });
    actions.push({ id: "membersearch", label: "Search members", Icon: Users, run: () => setMemberSearch(true) });
    actions.push({ id: "saved", label: "Saved messages", Icon: Bookmark, run: () => setSaved(true) });
    actions.push({ id: "scratch", label: "Scratch note", Icon: StickyNote, run: () => setScratch(true) });
    actions.push({
      id: "snooze",
      label: "Snooze 1 hour",
      Icon: Clock,
      run: () => {
        haptic.light();
        void snoozeConversation(conversationId, 60).then(() => toast("Snoozed for 1 hour", "success"), (error: Error) => toast(error.message, "error"));
      },
    });
    actions.push({
      id: "snooze-morning",
      label: "Snooze until tomorrow morning",
      Icon: Clock,
      run: () => {
        haptic.light();
        const t = new Date();
        t.setDate(t.getDate() + 1);
        t.setHours(9, 0, 0, 0);
        const minutes = Math.max(1, Math.round((t.getTime() - Date.now()) / 60000));
        void snoozeConversation(conversationId, minutes).then(() => toast("Snoozed until tomorrow morning", "success"), (error: Error) => toast(error.message, "error"));
      },
    });
    actions.push({
      id: "snooze-week",
      label: "Snooze 1 week",
      Icon: Clock,
      run: () => {
        haptic.light();
        void snoozeConversation(conversationId, 10080).then(() => toast("Snoozed for 1 week", "success"), (error: Error) => toast(error.message, "error"));
      },
    });
    actions.push({
      id: "unsnooze",
      label: "End snooze / manage snoozes",
      Icon: Clock,
      run: () => {
        haptic.light();
        void snoozeConversation(conversationId, 0).then(() => toast("Snooze ended", "success"), (error: Error) => toast(error.message, "error"));
      },
    });
    actions.push({
      id: "hide-seen",
      label: seenHidden ? "My seen is hidden here" : "Hide my seen here",
      Icon: EyeOff,
      active: seenHidden,
      run: () => {
        haptic.light();
        setSeenHidden(conversationId, !seenHidden);
        toast(seenHidden ? "Read receipts back on in this chat" : "Your seen won't be sent in this chat anymore (this device)", "success");
      },
    });
    if (kind === "group") {
      actions.push({
        id: "group-info",
        label: "Group info & photo",
        Icon: Users,
        run: () => {
          haptic.light();
          setMoreMenu(false);
          setGroupInfo(true);
        },
      });
    }
    if (channel?.is_announcement) {
      actions.push({
        id: "follow-announce",
        label: following ? "Following announcements" : "Follow announcements",
        Icon: Megaphone,
        active: following,
        run: () => {
          haptic.light();
          setFollowing(conversationId, !following);
          toast(following ? "Unfollowed — posts stay in this server" : "Following — new posts surface on your Home sidebar", "success");
        },
      });
    }
    actions.push({ id: "bots", label: "Bots & webhooks", Icon: Bot, run: () => setBots(true) });
    actions.push({
      id: "wallpaper",
      label: "Chat wallpaper",
      Icon: ImageIcon,
      active: !!wallpaper || wallpaperMenu,
      run: () => {
        haptic.light();
        setMoreMenu(false);
        setWallpaperMenu((v) => !v);
      },
    });
    if (wide) actions.push({ id: "members", label: showMembers ? "Hide member list" : "Show member list", Icon: Users, active: showMembers, run: () => useApp.setState({ showMembers: !showMembers }) });
  }
  const count = Math.min(fit, actions.length);
  const shown = count >= actions.length ? actions : actions.slice(0, count);
  const hidden = count >= actions.length ? [] : actions.slice(count);
  const nActions = actions.length;

  // Fit the toolbar to the real header width (any phone, rotation, split view, interface size) — never overflows
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () => {
      const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const cs = getComputedStyle(header);
      const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const gap = parseFloat(cs.columnGap) || 0;
      const left = leftRef.current?.getBoundingClientRect().width ?? 0;
      const avail = header.clientWidth - pad - left - gap * 2 - root * 7; // keep ~7rem for the name
      setFit(fitCount(avail, root * 2.25, root * 0.25, nActions));
      setWide(window.innerWidth >= 1024);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    if (leftRef.current) ro.observe(leftRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [nActions, otherUnread]);

  useEffect(() => {
    setMoreMenu(false);
  }, [conversationId]);

  // tap anywhere outside the toolbar / menus closes them
  useEffect(() => {
    if (!moreMenu && !wallpaperMenu && !folderMenu && !soundMenu) return;
    const close = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("[data-htool]")) return;
      setMoreMenu(false);
      setWallpaperMenu(false);
      setFolderMenu(false);
      setSoundMenu(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [moreMenu, wallpaperMenu, folderMenu, soundMenu]);

  return (
    <header ref={headerRef} className="chat-header relative flex h-14 shrink-0 items-center gap-3 border-b border-black/25 bg-chat/90 px-3 shadow-sm backdrop-blur-xl max-md:h-[3.75rem] max-md:gap-2 max-md:border-white/[.06] max-md:pl-0.5">
      <div ref={leftRef} className="flex shrink-0 items-center gap-3 max-md:gap-2">
        <button
          onClick={() => {
            haptic.light();
            useApp.setState({ mobileSidebar: true });
          }}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-accent active:opacity-50 md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="size-8" strokeWidth={2.2} />
          {otherUnread > 0 && <span className="-ml-1 min-w-[22px] rounded-full bg-accent px-1.5 text-center text-[13px] leading-[22px] font-bold text-white">{otherUnread}</span>}
        </button>

        {kind === "dm" && chat?.other_user_id ? (
          <button onClick={(e) => openProfileCard(chat.other_user_id!, e)} className="shrink-0 rounded-full active:scale-95" aria-label="View profile">
            <Avatar userId={chat.other_user_id} size={38} showStatus ringClass="ring-chat" />
          </button>
        ) : kind === "group" ? (
          <button onClick={() => setGroupInfo(true)} className="shrink-0 rounded-full active:scale-95" aria-label="Group info">
            {groupPhoto ? (
              <img src={groupPhoto} alt="" className="size-9 rounded-full object-cover" />
            ) : (
              <Avatar name={title} color="#2aabee" size={36} />
            )}
          </button>
        ) : kind === "voice" ? (
          <Volume2 className="size-6 text-sub" />
        ) : (
          <Hash className="size-6 text-sub" />
        )}
      </div>

      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="truncate font-semibold">
            {kind === "dm" && chat?.other_user_id ? <NameTag userId={chat.other_user_id} maxBadges={mobile ? 3 : 6} /> : title}
          </div>
          {kind === "dm" && chat?.other_user_id && <E2eeBadge peerId={chat.other_user_id} />}
          {muted && <BellOff className="size-3.5 shrink-0 text-sub" aria-hidden />}
        </div>
        {subtitle && <div className="truncate text-xs">{subtitle}</div>}
      </div>

      <div data-htool className="flex shrink-0 items-center gap-1">
        {shown.map((a) => (
          <HeaderBtn key={a.id} label={a.label} active={a.active} onClick={a.run}>
            <a.Icon className="size-5" />
          </HeaderBtn>
        ))}
        {hidden.length > 0 && (
          <HeaderBtn label="More" active={moreMenu} onClick={() => setMoreMenu((v) => !v)}>
            <MoreHorizontal className="size-5" />
          </HeaderBtn>
        )}
      </div>
      {moreMenu && (
        <div data-htool className="absolute top-[calc(100%-0.25rem)] right-2 z-50 max-h-[70dvh] w-60 animate-pop overflow-y-auto rounded-2xl bg-menu p-1.5 shadow-2xl ring-1 ring-white/10">
          <PinnedMessagesMenu conversationId={conversationId} onJump={() => setMoreMenu(false)} />
          <StarredMessagesMenu conversationId={conversationId} onJump={() => setMoreMenu(false)} />
          {hidden.map((a) => (
            <button
              key={a.id}
              type="button"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
              onClick={() => {
                setMoreMenu(false);
                a.run();
              }}
            >
              <a.Icon className={cn("size-5 shrink-0", a.active ? "text-accent" : "text-sub")} />
              <span className="truncate">{a.label}</span>
            </button>
          ))}
        </div>
      )}
      {folderMenu && (
        <div data-htool className="absolute top-[calc(100%-0.25rem)] right-2 z-50 w-56 animate-pop rounded-2xl bg-menu p-1.5 shadow-2xl ring-1 ring-white/10">
          <button
            type="button"
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
            onClick={() => {
              const id = createNestFolder("chat");
              fileInNestFolder("chat", conversationId, id);
              setFolderMenu(false);
              toast("Folder created", "success");
            }}
          >
            New folder
          </button>
          {chatFolders.map((folder) => {
            const on = folder.itemIds.includes(conversationId);
            return (
              <button
                key={folder.id}
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
                onClick={() => {
                  fileInNestFolder("chat", conversationId, on ? null : folder.id);
                  setFolderMenu(false);
                  toast(on ? "Removed from folder" : `Filed in ${folder.name}`, "success");
                }}
              >
                <span className="size-3 rounded-full" style={{ background: folder.color }} />
                {on ? `Remove from ${folder.name}` : folder.name}
              </button>
            );
          })}
        </div>
      )}
      {soundMenu && (
        <div data-htool className="absolute top-[calc(100%-0.25rem)] right-2 z-50 max-h-[70dvh] w-60 animate-pop overflow-y-auto rounded-2xl bg-menu p-1.5 shadow-2xl ring-1 ring-white/10">
          <div className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-wide text-sub uppercase">Notification sound for this chat</div>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
            onClick={() => {
              const next = { ...(chatSounds ?? {}) };
              delete next[conversationId];
              setLibPref("chatSounds", next);
              setSoundMenu(false);
              toast("Using the default sound", "success");
            }}
          >
            <span className="flex-1">Default</span>
            {!chatSounds?.[conversationId] && <span className="text-accent">✓</span>}
          </button>
          {MESSAGE_SOUNDS.map((s) => {
            const on = chatSounds?.[conversationId] === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
                onClick={() => {
                  setLibPref("chatSounds", { ...(chatSounds ?? {}), [conversationId]: s.id as MessageSoundId });
                  sfx.previewMessage(s.id);
                  setSoundMenu(false);
                  toast(`${s.label} set for this chat`, "success");
                }}
              >
                <span className="flex-1">
                  {s.label}
                  <span className="block text-xs font-normal text-sub">{s.hint}</span>
                </span>
                {on && <span className="text-accent">✓</span>}
              </button>
            );
          })}
          <div className="px-3 pt-3 pb-1 text-[11px] font-bold tracking-wide text-sub uppercase">Notify me</div>
          {CHAT_NOTIFY_MODES.map((mode) => {
            const on = notifyModeFor(chatNotifyModes, conversationId) === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
                onClick={() => {
                  const next = { ...(chatNotifyModes ?? {}) };
                  if (mode.id === "all") delete next[conversationId];
                  else next[conversationId] = mode.id;
                  setLibPref("chatNotifyModes", next);
                  setSoundMenu(false);
                  toast(`${mode.label} for this chat`, "success");
                }}
              >
                <span className="flex-1">
                  {mode.label}
                  <span className="block text-xs font-normal text-sub">{mode.hint}</span>
                </span>
                {on && <span className="text-accent">✓</span>}
              </button>
            );
          })}
        </div>
      )}
      {wallpaperMenu && (
        <div data-htool className="absolute top-[calc(100%-0.25rem)] right-2 z-50 w-56 animate-pop rounded-2xl bg-menu p-1.5 shadow-2xl ring-1 ring-white/10">
          <button
            type="button"
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
            onClick={() => {
              setWallpaperMenu(false);
              const url = window.prompt("Wallpaper image URL", wallpaper?.startsWith("data:") ? "" : wallpaper ?? "");
              if (url === null) return;
              void saveSharedWallpaperUrl(conversationId, url);
            }}
          >
            Set from URL
          </button>
          <button
            type="button"
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
            onClick={() => {
              setWallpaperMenu(false);
              fileRef.current?.click();
            }}
          >
            Upload any image
          </button>
          <button
            type="button"
            className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-hover"
            onClick={() => {
              setWallpaperMenu(false);
              setWallpaperAi(true);
            }}
          >
            Generate with AI ✨
          </button>
          <div className="px-3 pt-2 pb-1 text-[11px] font-bold tracking-wide text-sub uppercase">Presets</div>
          <div className="grid grid-cols-3 gap-1.5 px-1.5 pb-1.5">
            {WALLPAPER_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.name}
                className="h-12 rounded-xl ring-1 ring-white/15 transition hover:scale-[1.04]"
                style={{ background: presetCss(p) }}
                onClick={() => {
                  setWallpaperMenu(false);
                  void applyWallpaperPreset(conversationId, p).then(
                    () => toast(`${p.name} wallpaper set for everyone here`, "success"),
                    () => toast("Couldn't set that wallpaper", "error"),
                  );
                }}
              >
                <span className="text-base">{p.emoji}</span>
              </button>
            ))}
          </div>
          {wallpaper && (
            <button
              type="button"
              className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-dnd hover:bg-hover"
              onClick={() => {
                setWallpaperMenu(false);
                void clearSharedWallpaper(conversationId);
              }}
            >
              Clear wallpaper
            </button>
          )}
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!f.type.startsWith("image/")) return toast("Pick an image file", "error");
          if (f.size > WALLPAPER_MAX_BYTES) return toast("Max 25 MB for chat wallpapers", "error");
          void saveSharedWallpaper(conversationId, f);
        }}
      />
      {wallpaperAi && <ChatWallpaperAi conversationId={conversationId} onClose={() => setWallpaperAi(false)} />}
      {rooms && <CallRooms key={conversationId} source={conversationId} onClose={() => setRooms(false)} />}
      {bots && <BotsPanel conversationId={conversationId} spaceId={channel?.space_id} open onClose={() => setBots(false)} />}
      {search && <ChatSearch conversationId={conversationId} open={search} onClose={() => setSearch(false)} />}
      {gallery && <MediaGallery conversationId={conversationId} open={gallery} onClose={() => setGallery(false)} />}
      {saved && <SavedMessages open={saved} onClose={() => setSaved(false)} />}
      {scratch && <ChatScratch conversationId={conversationId} open={scratch} onClose={() => setScratch(false)} />}
      {jumpDate && <JumpToDateModal open={jumpDate} onClose={() => setJumpDate(false)} />}
      {quiet && <QuietHoursModal conversationId={conversationId} open={quiet} onClose={() => setQuiet(false)} />}
      {memberSearch && <MemberSearchModal conversationId={conversationId} open={memberSearch} onClose={() => setMemberSearch(false)} />}
      {summaryOpen && <ThreadSummarySheet conversationId={conversationId} title={title} onClose={() => setSummaryOpen(false)} />}
      {groupInfo && <GroupInfoSheet conversationId={conversationId} title={typeof title === "string" ? title : "Group"} onClose={() => setGroupInfo(false)} />}
    </header>
  );
}

function HeaderBtn({
  children,
  label,
  onClick,
  active,
  disabled,
  className,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        "grid size-9 place-items-center rounded-full transition hover:bg-hover disabled:opacity-40",
        active ? "text-txt" : "text-sub hover:text-txt",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TypingDots() {
  const style = useChatFx((s) => s.style);
  return <TypingAnim style={style} className="origin-left scale-[.6]" />;
}
export function TypingDotsClassic() {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[0, 150, 300].map((d) => (
        <span key={d} className="size-1 animate-bounce rounded-full bg-current" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}
