"use client";

import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Bold, Bookmark, Check, CheckCheck, Clock, Code, Copy, Download, FileText, Flag, Forward, HardDrive, Italic, Languages, Link2, ListMusic, Lock, MessagesSquare, Pencil, Pin, Reply, SmilePlus, Sparkles, SquareCode, Star, Strikethrough, TextQuote, Trash2, Underline, Volume2 } from "lucide-react";
import { copyFailedMessage } from "@/lib/hundred";
import { openReport } from "@/lib/adminTools";
import { usePrefs } from "@/lib/prefs";
import { useApp, openProfileCard, toast } from "@/store/app";
import { roleRank } from "@/lib/theme";
import { canPurgeDeletedMessage, canSeeDeletedTombstone, removedBy } from "@/lib/deletedBy";
import NameTag from "@/components/ui/NameTag";
import { useChat } from "@/store/chat";
import { deleteMessage, editMessage, parseForwarded, purgeDeletedMessage, runBotCommand, toggleReaction } from "@/lib/data";
import { parseMusicLink } from "@/lib/musicBot";
import { queueMusicLink } from "@/lib/musicBotActions";
import { discardQueued, retryQueued } from "@/lib/outbox";
import { pinMessage, toggleSaveMessage } from "@/lib/chatDelight";
import { remindAboutMessage } from "@/lib/chatReminders";
import { minutesUntilTomorrowMorning } from "@/lib/remindTomorrow";
import { bumpEmojiUsage, frequentEmojis, loadEmojiUsage, minutesUntilWeekday, quoteCardText } from "@/lib/megaChat";
import { openEditHistory, openReactionsPanel } from "./MegaChatModals";
import { applyMessageActionOrder, type MessageActionId } from "@/lib/messageActions";
import { refreshPins } from "./PinsBar";
import { EFFECTS, isEffect, playEffect } from "@/lib/effects";
import { haptic } from "@/lib/haptics";
import { cn, formatTime, QUICK_REACTIONS } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { EmojiText } from "@/components/ui/CustomEmoji";
import Sheet, { SheetGroup, SheetItem } from "@/components/ui/Sheet";
import VoicePlayer from "./VoicePlayer";
import { TRANSLATE_CHANGED_EVENT, detectLanguage, myLanguage, translateEnabledFor, translateSupported, translateText } from "@/lib/chatTranslate";
import { readAloud, translateForReading, useCanTranslate, useTranslateOffer } from "./MessageLanguage";
import { hasWords } from "@/lib/messagePlain";
import { AttachDownloadButton } from "./AttachViewer";
import MessageVeil from "./MessageVeil";
import { POLL_RE } from "@/lib/polls";
import { BUMP_PIN_RE, CAPSULE_RE, JAM_RE } from "@/lib/chatExtras";
import { WUMP_CARD_RE } from "@/lib/wumpCard";
import { BumpPinCard, CapsuleCard, JamCard } from "./Extras";
import { parseGifContent } from "@/lib/gifs";
import { parseCreationToken } from "@/lib/creations";
import { GifMessageCard } from "./Gif";
import CreationCard from "./CreationCard";
import { useSignedUrl } from "@/lib/storage";
import { downloadAttachment } from "@/lib/downloadAttachment";
import { saveResultMessage } from "@/lib/saveFile";
import { FormattedText, wrapSelection } from "@/lib/chatFormat";
import { applyLinePrefix, insertLinkMarkup, wrapCodeBlock, type EditResult } from "@/lib/chatMarkup";
import { shortenUrlForDisplay } from "@/lib/linkDisplay";
import { buildThreads, threadRootOf, type ThreadInfo } from "@/lib/threads";
import RoleIconBadge from "@/components/ui/RoleIconBadge";
import type { Message, Reaction } from "@/lib/types";

// Thread map shared across all bubbles, rebuilt only when the loaded
// message array identity changes (one O(n) pass per change, not per bubble).
let threadCacheFor: Message[] | null = null;
let threadCache: Map<string, ThreadInfo> = new Map();
function threadMapFor(messages: Message[]): Map<string, ThreadInfo> {
  if (threadCacheFor !== messages) {
    threadCacheFor = messages;
    threadCache = buildThreads(messages);
  }
  return threadCache;
}

const EmojiPicker = dynamic(() => import("@/components/ui/EmojiPicker"), { ssr: false });
const AttachViewer = dynamic(() => import("./AttachViewer"), { ssr: false });
const SaveToDriveSheet = dynamic(() => import("./SaveToDriveSheet"), { ssr: false });
const VideoEmbed = dynamic(() => import("@/components/videos/VideoEmbed"), { ssr: false });
const GameInvite = dynamic(() => import("@/components/games/GameInvite"), { ssr: false });
const ScoreChallengeCard = dynamic(() => import("@/components/games/ScoreChallenge").then((m) => ({ default: m.ScoreChallengeCard })), { ssr: false });
const ServerInvite = dynamic(() => import("@/components/space/ServerInvite"), { ssr: false });
const TeamInviteCard = dynamic(() => import("./TeamInviteCard"), { ssr: false });
const LinkEmbed = dynamic(() => import("./LinkEmbed"), { ssr: false });
const AcetateEmbed = dynamic(() => import("@/components/acetate/AcetateEmbed"), { ssr: false });
const PollCard = dynamic(() => import("./Poll").then((m) => ({ default: m.PollCard })), { ssr: false });
const ThreadPanel = dynamic(() => import("./ThreadPanel"), { ssr: false });
const WumpPlaceCard = dynamic(() => import("@/components/maps/WumpPlaceCard"), { ssr: false });
const ForwardPicker = dynamic(() => import("./ForwardPicker"), { ssr: false });
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u;
const EMPTY_REACTIONS: Reaction[] = [];
const SWIPE = 64;

/** Reply previews show a bare long URL shortened, never raw (it would push the bubble off-screen). */
function replyPreviewText(content: string): string {
  if (parseGifContent(content)) return "🎞️ GIF";
  if (parseCreationToken(content)) return "🧩 Creation";
  const t = content.trim();
  return /^https?:\/\/\S+$/i.test(t) ? shortenUrlForDisplay(t) : content;
}

export function isVoice(m: Pick<Message, "attachment_type" | "attachment_name">) {
  return !!m.attachment_type?.startsWith("audio/") && !!m.attachment_name?.startsWith("voice-");
}

/** Discord-style markup, colors, spoilers, timed vanish spans */
function Linkified({ text, createdAt }: { text: string; createdAt?: string }) {
  return <FormattedText text={text} createdAt={createdAt} />;
}

/**
 * Per-chat translation (slate 2026-12-23): when translation is on for this
 * conversation, a message in another language is translated on-device
 * (Chrome's Translator API) with a one-tap show-original. Unsupported
 * browsers and same-language messages render exactly as before.
 */
function TranslatedText({ conversationId, text, mine, createdAt }: { conversationId: string; text: string; mine: boolean; createdAt: string }) {
  const [enabled, setEnabled] = useState(() => translateEnabledFor(conversationId));
  const [translated, setTranslated] = useState<string | null>(null);
  const [sourceLang, setSourceLang] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; on: boolean }>).detail;
      if (d?.conversationId === conversationId) setEnabled(d.on);
    };
    window.addEventListener(TRANSLATE_CHANGED_EVENT, on);
    return () => window.removeEventListener(TRANSLATE_CHANGED_EVENT, on);
  }, [conversationId]);
  useEffect(() => {
    let alive = true;
    setTranslated(null);
    setShowOriginal(false);
    if (!enabled || !translateSupported() || text.trim().length < 2) return;
    void (async () => {
      const target = myLanguage();
      const detected = await detectLanguage(text);
      if (!alive || !detected || detected === target) return;
      const out = await translateText(text, target, detected);
      if (!alive || !out || out === text) return;
      setSourceLang(detected);
      setTranslated(out);
    })();
    return () => {
      alive = false;
    };
  }, [enabled, text]);
  const toggleCls = cn("mt-0.5 flex items-center gap-1 text-[11px] font-semibold", mine ? "text-white/70 hover:text-white" : "text-accent hover:underline");
  if (!translated || showOriginal) {
    return (
      <>
        <Linkified text={text} createdAt={createdAt} />
        {translated && (
          <button onClick={() => setShowOriginal(false)} className={toggleCls}>
            <Languages className="size-3" /> Show translation
          </button>
        )}
      </>
    );
  }
  return (
    <>
      <Linkified text={translated} createdAt={createdAt} />
      <button onClick={() => setShowOriginal(true)} className={toggleCls}>
        <Languages className="size-3" /> Translated from {sourceLang ?? "another language"} · Original
      </button>
    </>
  );
}

function Attachment({ m, mine }: { m: Message; mine: boolean }) {
  const { url, loading, failed } = useSignedUrl(m.attachment_url);
  const [viewer, setViewer] = useState(false);
  const sealPhotos = usePrefs((s) => s.sealPhotos);
  const [sealed, setSealed] = useState(true);
  // Blur-up (v1.66.0): images fade from a soft blur to sharp once decoded.
  const [imgLoaded, setImgLoaded] = useState(false);
  if (!m.attachment_url) return null;
  const type = m.attachment_type ?? "";
  const media = type.startsWith("image/") || type.startsWith("video/");
  const name = m.attachment_name ?? "attachment";
  if (loading) {
    return media ? (
      <div className="grid h-36 w-[min(16rem,72vw)] max-w-full animate-pulse place-items-center rounded-xl bg-black/25 text-xs opacity-60 min-[400px]:h-48 min-[400px]:w-64">Loading…</div>
    ) : (
      <div className="h-12 w-[min(14rem,70vw)] max-w-full animate-pulse rounded-lg bg-black/20" />
    );
  }
  if (failed || !url) {
    return (
      <div className="flex max-w-[min(100%,18rem)] items-center gap-2 rounded-lg bg-black/20 px-2.5 py-2 text-[11px] opacity-80 min-[400px]:max-w-none min-[400px]:px-3 min-[400px]:text-xs">
        <Lock className="size-4 shrink-0" /> Private file — only members of this chat can open it
      </div>
    );
  }
  if (isVoice(m)) {
    return (
      <div className="flex min-w-0 max-w-full items-center gap-1">
        <VoicePlayer url={url} mine={mine} seed={m.id} name={m.attachment_name} />
        <AttachDownloadButton
          url={url}
          name={name.endsWith(".webm") || name.endsWith(".m4a") || name.endsWith(".ogg") ? name : `${name}.webm`}
          className={cn("grid size-8 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100", mine ? "text-white/80 hover:bg-white/15" : "text-sub hover:bg-black/10")}
        />
      </div>
    );
  }
  if (type.startsWith("image/")) {
    return (
      <>
        <div className="group relative min-w-0 max-w-full">
          <button
            type="button"
            className="block max-w-full overflow-hidden rounded-xl text-left"
            onClick={(e) => {
              e.stopPropagation();
              if (sealPhotos && sealed) {
                setSealed(false);
                return;
              }
              setViewer(true);
            }}
            aria-label={sealPhotos && sealed ? `Show ${name}` : `View ${name}`}
          >
            <img
              src={url}
              alt={name}
              onLoad={() => setImgLoaded(true)}
              className={cn(
                "h-auto max-h-[min(52vh,280px)] w-auto max-w-full object-cover transition duration-500 min-[400px]:max-h-[min(60vh,360px)]",
                sealPhotos && sealed ? "scale-105 blur-xl" : imgLoaded ? "blur-0" : "scale-[1.02] blur-md",
              )}
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          </button>
          <AttachDownloadButton
            url={url}
            name={name}
            className="absolute right-1.5 bottom-1.5 grid size-8 place-items-center rounded-full bg-black/55 text-white opacity-95 shadow-sm hover:bg-black/70 min-[400px]:opacity-0 min-[400px]:group-hover:opacity-100"
          />
        </div>
        {viewer && <AttachViewer open={viewer} url={url} name={name} onClose={() => setViewer(false)} />}
      </>
    );
  }
  if (type.startsWith("video/")) {
    return (
      <div className="relative min-w-0 max-w-full">
        <video src={url} controls playsInline preload="metadata" className="h-auto max-h-[min(52vh,280px)] w-full max-w-full rounded-xl min-[400px]:max-h-[min(60vh,360px)]" />
        <AttachDownloadButton
          url={url}
          name={name}
          className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70"
        />
      </div>
    );
  }
  if (type.startsWith("audio/")) {
    return (
      <div className="w-full min-w-0 max-w-[min(100%,18rem)] min-[400px]:min-w-[220px] min-[400px]:max-w-full">
        <div className="mb-1 flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate text-[11px] opacity-70 min-[400px]:text-xs">{name}</div>
          <AttachDownloadButton
            url={url}
            name={name}
            className={cn("grid size-7 shrink-0 place-items-center rounded-full opacity-80 hover:opacity-100", mine ? "text-white/80 hover:bg-white/15" : "text-sub hover:bg-black/10")}
          />
        </div>
        <audio src={url} controls className="w-full max-w-full" />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void downloadAttachment(url, name).then((ok) => toast(saveResultMessage(ok), ok === "saved" ? "success" : "info"));
      }}
      className="flex w-full min-w-0 max-w-[min(100%,18rem)] items-center gap-2 rounded-lg bg-black/20 p-2 text-left hover:bg-black/30 min-[400px]:min-w-[200px] min-[400px]:max-w-full min-[400px]:gap-3 min-[400px]:p-2.5"
    >
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white min-[400px]:size-10">
        <FileText className="size-4 min-[400px]:size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium min-[400px]:text-sm">{name}</div>
        <div className="text-[10px] opacity-60 min-[400px]:text-xs">Tap to download</div>
      </div>
      <Download className="size-4 shrink-0 opacity-60" />
    </button>
  );
}

function MessageBubbleImpl({
  message: m,
  mine,
  first,
  last,
  showNames,
  replied,
  linkEmbeds = false,
  seen = 0,
  seenText = null,
  seenTitle,
}: {
  message: Message;
  mine: boolean;
  first: boolean;
  last: boolean;
  showNames: boolean;
  replied: Message | null;
  /** rich OG/SEO link cards — enabled for private DMs & groups */
  linkEmbeds?: boolean;
  /** how many other people have read up to this message */
  seen?: number;
  seenText?: string | null;
  seenTitle?: string;
}) {
  const author = useApp((s) => s.profiles[m.author_id]);
  const repliedAuthor = useApp((s) => (replied ? s.profiles[replied.author_id] : undefined));
  const reactions = useChat((s) => s.reactions[m.id] ?? EMPTY_REACTIONS);
  const editing = useChat((s) => s.editingId === m.id);
  const me = useApp((s) => s.userId);
  const [picker, setPicker] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [threadOpen, setThreadOpen] = useState(false);
  const [forcedTr, setForcedTr] = useState<string | null>(null);
  const [trBusy, setTrBusy] = useState(false);
  // thread reply count for this message when it starts a thread ("" = none)
  const threadKey = useChat((s) => {
    const info = threadMapFor(s.messages).get(m.id);
    return info ? `${info.count}` : "";
  });
  const [forwardOpen, setForwardOpen] = useState(false);
  const [saveDriveOpen, setSaveDriveOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const [dx, setDx] = useState(0);
  // Music Bot paste-to-play: a YouTube/SoundCloud link in a server channel
  // whose space has Listen Together on gets a "Play in Listen Together"
  // action below. Selectors return primitives only (snapshot-safe).
  const musicLink = m.content ? parseMusicLink(m.content) : null;
  const musicSpaceId = useApp((s) => {
    for (const [sid, list] of Object.entries(s.channels)) {
      if (list.some((c) => c.id === m.conversation_id)) return sid;
    }
    return null;
  });
  const musicEnabled = useApp((s) => (musicSpaceId ? s.spaces.find((x) => x.id === musicSpaceId)?.music_enabled !== false : false));
  const authorRole = useApp((s) => s.profiles[m.author_id]?.site_role);
  const myRole = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : undefined));
  const canModerate = !mine && roleRank(myRole) >= 2 && roleRank(authorRole) < roleRank(myRole);
  const touch = useRef<{ x: number; y: number; mode: "?" | "h" | "v"; moved: boolean; fired: boolean; ctl: boolean } | null>(null);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef(0);

  const deleted = !!m.deleted_at;
  const seeDeleted = canSeeDeletedTombstone(myRole);
  const canPurge = canPurgeDeletedMessage({ myRole, authorRole, mine, deleted });
  const purge = () => {
    if (confirm("Permanently delete this deleted message? The placeholder will disappear for everyone.")) {
      void purgeDeletedMessage(m.id);
    }
  };
  const removed = removedBy(m);
  const interactive = !deleted && !m.pending && !editing;
  const voice = isVoice(m);
  const jumbo = usePrefs((s) => s.jumboEmoji);
  const bigEmoji = jumbo && !deleted && !m.attachment_url && m.content.length <= 12 && EMOJI_ONLY.test(m.content) && m.content.trim().length > 0;
  const showAvatar = showNames && !mine;
  const onlyMedia = !!m.attachment_url && !m.content && (m.attachment_type?.startsWith("image/") || m.attachment_type?.startsWith("video/"));
  const effect = isEffect(m.effect) ? EFFECTS.find((e) => e.id === m.effect) : undefined;

  const grouped: Record<string, { count: number; mine: boolean }> = {};
  for (const r of reactions) {
    const g = (grouped[r.emoji] ??= { count: 0, mine: false });
    g.count++;
    if (r.user_id === me) g.mine = true;
  }

  // your most-used emojis (this device) lead the quick-reaction bars
  const [emojiUsage] = useState(() => loadEmojiUsage());
  const quickReactions = [...frequentEmojis(emojiUsage, 3), ...QUICK_REACTIONS.filter((e) => !frequentEmojis(emojiUsage, 3).includes(e))].slice(0, Math.max(3, QUICK_REACTIONS.length));
  const react = (e: string) => {
    bumpEmojiUsage(e);
    void toggleReaction(m, e);
  };

  const reply = () => {
    haptic.light();
    useChat.setState({ replyTo: m, editingId: null });
  };
  const openForward = () => {
    haptic.light();
    setSheet(false);
    setForwardOpen(true);
  };
  const heart = () => {
    if (!grouped["❤️"]?.mine) void toggleReaction(m, "❤️");
    setBurst((b) => b + 1);
    haptic.medium();
  };
  const forwarded = !deleted ? parseForwarded(m.content) : null;
  const displayContent = forwarded ? forwarded.body : m.content;
  // 1.101.0: Translate works on every device (the server stands in where the
  // browser has no translator), and is offered under messages that are
  // clearly in a language that is not one of the reader's.
  // The link is for ordinary text only: not under a card (poll, jam, place…), and never
  // under a message that is covered (spoiler, hidden), where it would give the cover away.
  const offerable =
    !deleted &&
    !m.hidden &&
    !m.spoiler &&
    !!displayContent &&
    !POLL_RE.test(displayContent) &&
    !JAM_RE.test(displayContent) &&
    !CAPSULE_RE.test(displayContent) &&
    !WUMP_CARD_RE.test(displayContent) &&
    !BUMP_PIN_RE.test(displayContent) &&
    !parseGifContent(displayContent) &&
    !parseCreationToken(displayContent);
  const offerTr = useTranslateOffer(m.conversation_id, offerable ? displayContent : "", mine);
  // Translate is only there where it can work: on a device with a translator, or with one on the Nexus server.
  const canTr = useCanTranslate();
  const runTranslate = async () => {
    if (trBusy || !displayContent) return;
    setTrBusy(true);
    const r = await translateForReading(displayContent);
    setTrBusy(false);
    if (r.ok) setForcedTr(r.text);
    else toast(r.message, r.same ? "success" : r.empty ? "info" : "error");
  };
  const runReadAloud = () => {
    const r = readAloud(displayContent);
    if (r === "unsupported") toast("This device can't read text aloud.", "error");
    else if (r === "empty") toast("There is no text in this message to read.", "info");
  };
  // With a mouse there is no long-press menu, so the two language tools sit on the hover toolbar of messages that have words.
  const wordy = useMemo(() => !deleted && hasWords(displayContent), [deleted, displayContent]);

  // Long-press action sheet: the main group's entries, rendered in the
  // user's chosen order (Settings → Chat → Message actions). The six
  // "Remind me…" entries move as one block; Report and Delete keep their
  // own trailing groups below and are not reorderable.
  const actionOrder = usePrefs((s) => s.messageActionOrder);
  const mainActionEntries: { id: MessageActionId; node: React.ReactNode }[] = [
    { id: "reply", node: <SheetItem icon={<Reply className="size-5" />} label="Reply" onClick={() => (setSheet(false), reply())} /> },
    {
      id: "thread",
      node: (
        <SheetItem
          icon={<MessagesSquare className="size-5" />}
          label="Reply in thread"
          onClick={() => {
            setSheet(false);
            setThreadOpen(true);
          }}
        />
      ),
    },
    {
      id: "translate",
      node: m.content && canTr ? (
        <SheetItem
          icon={<Languages className="size-5" />}
          label="Translate"
          onClick={() => {
            setSheet(false);
            void runTranslate();
          }}
        />
      ) : null,
    },
    {
      id: "readAloud",
      node: m.content ? (
        <SheetItem
          icon={<Volume2 className="size-5" />}
          label="Read aloud"
          onClick={() => {
            setSheet(false);
            runReadAloud();
          }}
        />
      ) : null,
    },
    { id: "forward", node: <SheetItem icon={<Forward className="size-5" />} label="Forward" onClick={openForward} /> },
    {
      id: "save",
      node: (
        <SheetItem
          icon={<Bookmark className="size-5" />}
          label="Save message"
          onClick={() => {
            setSheet(false);
            void toggleSaveMessage(m.id);
          }}
        />
      ),
    },
    {
      id: "star",
      node: (
        <SheetItem
          icon={<Star className="size-5" />}
          label="Star message"
          onClick={() => {
            setSheet(false);
            void import("@/lib/nightly198").then(({ loadStarred, saveStarred, toggleStar, isStarred }) => {
              const list = loadStarred();
              const was = isStarred(list, m.id);
              saveStarred(
                toggleStar(list, {
                  messageId: m.id,
                  conversationId: m.conversation_id,
                  author: author?.display_name ?? author?.username ?? "Someone",
                  preview: (displayContent || "Attachment").slice(0, 140),
                  at: Date.now(),
                }),
              );
              toast(was ? "Star removed" : "Starred — find it in the chat header", "success");
            });
          }}
        />
      ),
    },
    {
      id: "saveDrive",
      node:
        m.attachment_url && m.attachment_type?.startsWith("image/") ? (
          <SheetItem
            icon={<HardDrive className="size-5" />}
            label="Save to Drive"
            onClick={() => {
              setSheet(false);
              setSaveDriveOpen(true);
            }}
          />
        ) : null,
    },
    {
      id: "remind",
      node: (
        <>
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me in 1 hour"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, 60).then(() => toast("Reminder set", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me tomorrow"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, minutesUntilTomorrowMorning()).then(() => toast("Reminder set for tomorrow morning", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me in 3 hours"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, 180).then(() => toast("Reminder set for 3 hours from now", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me next week"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, 10080).then(() => toast("Reminder set for next week", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me in 2 days"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, 2880).then(() => toast("Reminder set for in 2 days", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
          <SheetItem
            icon={<Clock className="size-5" />}
            label="Remind me Monday 9:00"
            onClick={() => {
              setSheet(false);
              void remindAboutMessage(m.id, m.conversation_id, minutesUntilWeekday(new Date(), 1, 9)).then(() => toast("Reminder set for Monday 9:00", "success"), (error: Error) => toast(error.message, "error"));
            }}
          />
        </>
      ),
    },
    {
      id: "whoReacted",
      node:
        Object.keys(grouped).length > 0 ? (
          <SheetItem
            icon={<SmilePlus className="size-5" />}
            label="Who reacted"
            onClick={() => {
              setSheet(false);
              openReactionsPanel(m.id);
            }}
          />
        ) : null,
    },
    {
      id: "editHistory",
      node: m.edited_at ? (
        <SheetItem
          icon={<Pencil className="size-5" />}
          label="Edit history"
          onClick={() => {
            setSheet(false);
            openEditHistory(m.id);
          }}
        />
      ) : null,
    },
    {
      id: "pin",
      node: (
        <SheetItem
          icon={<Pin className="size-5" />}
          label="Pin to chat"
          onClick={() => {
            setSheet(false);
            void pinMessage(m.id).then((ok) => ok && refreshPins());
          }}
        />
      ),
    },
    {
      id: "quoteCard",
      node: m.content ? (
        <SheetItem
          icon={<FileText className="size-5" />}
          label="Copy as quote card"
          onClick={() => {
            const author = useApp.getState().profiles[m.author_id]?.display_name ?? "Someone";
            void navigator.clipboard?.writeText(quoteCardText({ author, content: displayContent, when: formatTime(m.created_at) })).then(
              () => {
                haptic.success();
                toast("Quote card copied", "success");
              },
              () => toast(copyFailedMessage(), "error"),
            );
            setSheet(false);
          }}
        />
      ) : null,
    },
    {
      id: "copyText",
      node: m.content ? (
        <SheetItem
          icon={<Copy className="size-5" />}
          label="Copy text"
          onClick={() => {
            void navigator.clipboard?.writeText(m.content).then(
              () => {
                haptic.success();
                toast("Copied", "success");
              },
              () => toast(copyFailedMessage(), "error"),
            );
            setSheet(false);
          }}
        />
      ) : null,
    },
    {
      id: "copyLink",
      node: (
        <SheetItem
          icon={<Link2 className="size-5" />}
          label="Copy link to message"
          onClick={() => {
            setSheet(false);
            void import("@/lib/messageLink").then(({ messageLink }) =>
              navigator.clipboard?.writeText(messageLink(window.location.origin, m.conversation_id, m.id)).then(
                () => { haptic.success(); toast("Link copied — anyone in this chat can open it", "success"); },
                () => toast(copyFailedMessage(), "error"),
              ),
            );
          }}
        />
      ),
    },
    {
      id: "replayEffect",
      node: effect ? <SheetItem icon={<Sparkles className="size-5" />} label={`Replay ${effect.label}`} onClick={() => (setSheet(false), playEffect(effect.id))} /> : null,
    },
    {
      id: "playTogether",
      node:
        musicLink && musicSpaceId && musicEnabled ? (
          <SheetItem
            icon={<ListMusic className="size-5" />}
            label="Play in Listen Together"
            onClick={() => {
              setSheet(false);
              void queueMusicLink(musicSpaceId, musicLink.url)
                .then(({ track }) => runBotCommand(m.conversation_id, "", "music-say", { track_id: track.id }))
                .catch((e) => toast(e instanceof Error ? e.message : "Music Bot couldn't queue that link.", "error"));
            }}
          />
        ) : null,
    },
    {
      id: "edit",
      node:
        mine && !m.attachment_url ? (
          <SheetItem icon={<Pencil className="size-5" />} label="Edit" onClick={() => (setSheet(false), useChat.setState({ editingId: m.id, replyTo: null }))} />
        ) : null,
    },
  ];
  const visibleActionEntries = applyMessageActionOrder(
    mainActionEntries.filter((e) => e.node !== null).map((e) => e.id),
    actionOrder,
  ).map((id) => mainActionEntries.find((e) => e.id === id)!);

  if (deleted && !seeDeleted) return null;

  return (
    <div
      data-mid={m.id}
      className={cn("group relative flex items-end gap-2 rounded-lg px-1 select-none md:select-text", first ? "msg-gap-first mt-2" : "mt-0.5", mine ? "justify-end" : "justify-start")}
      onPointerDown={(e) => {
        if ((!interactive && !canPurge) || e.pointerType === "mouse") return;
        const ctl = !!(e.target as HTMLElement).closest("button,a,audio,video,textarea,input");
        touch.current = { x: e.clientX, y: e.clientY, mode: "?", moved: false, fired: false, ctl };
        if (!ctl) press.current = setTimeout(() => {
          if (touch.current && !touch.current.moved) {
            touch.current.fired = true;
            haptic.medium();
            setSheet(true);
          }
        }, 420);
      }}
      onPointerMove={(e) => {
        const t = touch.current;
        if (!t) return;
        const mx = e.clientX - t.x;
        const my = e.clientY - t.y;
        if (t.mode === "?") {
          if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
          t.moved = true;
          if (press.current) clearTimeout(press.current);
          t.mode = Math.abs(mx) > Math.abs(my) && mx < 0 ? "h" : "v";
          if (t.mode === "h") (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
        if (t.mode !== "h") return;
        const nx = Math.max(-SWIPE * 1.4, Math.min(0, mx));
        if (dx > -SWIPE && nx <= -SWIPE) haptic.select();
        setDx(nx);
      }}
      onPointerUp={() => {
        if (press.current) clearTimeout(press.current);
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        if (t.mode === "h") {
          if (!deleted && dx <= -SWIPE) reply();
          setDx(0);
          return;
        }
        if (!deleted && !t.moved && !t.fired && !t.ctl) {
          const now = Date.now();
          if (now - lastTap.current < 300) {
            lastTap.current = 0;
            heart();
          } else lastTap.current = now;
        }
      }}
      onPointerCancel={() => {
        if (press.current) clearTimeout(press.current);
        touch.current = null;
        setDx(0);
      }}
      onContextMenu={(e) => {
        if ((interactive || canPurge) && window.matchMedia("(hover: none)").matches) e.preventDefault();
      }}
      onDoubleClick={(e) => interactive && !(e.target as HTMLElement).closest("button,a,audio,video,textarea") && heart()}
    >
      {/* swipe-to-reply indicator */}
      {dx < 0 && (
        <span
          className="pointer-events-none absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-txt"
          style={{ opacity: Math.min(1, -dx / SWIPE), transform: `translateY(-50%) scale(${dx <= -SWIPE ? 1.1 : 0.7 + (-dx / SWIPE) * 0.3})` }}
        >
          <Reply className="size-4" />
        </span>
      )}

      {showAvatar && (
        <div className="w-9 shrink-0" style={{ transform: dx ? `translateX(${dx}px)` : undefined }}>
          {last && (
            <button onClick={(e) => openProfileCard(m.author_id, e)} className="block rounded-full" aria-label="Open profile">
              <Avatar userId={m.author_id} size={36} />
            </button>
          )}
        </div>
      )}

      <div
        className={cn("flex min-w-0 max-w-[min(560px,80%)] flex-col", mine ? "items-end" : "items-start")}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? "none" : "transform .25s cubic-bezier(.2,.9,.3,1)" }}
      >
        <div
          className={cn(
            "msg-bubble relative min-w-0 max-w-full text-[15px] leading-snug shadow-sm msg-text [overflow-wrap:anywhere]",
            bigEmoji ? "bg-transparent px-1 shadow-none" : onlyMedia ? "overflow-hidden rounded-2xl p-0.5" : "px-3 py-1.5",
            !bigEmoji && (mine ? "bg-bubble-me text-white" : "bg-bubble text-txt"),
            !bigEmoji && !onlyMedia && "rounded-[20px]",
            !bigEmoji && last && !onlyMedia && (mine ? "rounded-br-md bubble-tail-me" : "rounded-bl-md bubble-tail"),
            effect && !bigEmoji && "effect-glow",
            m.pending && "opacity-70",
            sheet && "scale-[1.03] transition-transform",
          )}
        >
          {showNames && !mine && first && !bigEmoji && (
            <button
              onClick={(e) => openProfileCard(m.author_id, e)}
              className={cn("mb-0.5 block max-w-full text-left text-sm font-semibold hover:underline", onlyMedia && "px-2.5 pt-1.5")}
            >
              {m.bot_name ? (
                <span className="inline-flex items-center gap-1">
                  <span style={{ color: author?.avatar_color ?? "#5865f2" }}>{m.bot_name}</span>
                  <span className="rounded bg-[#5865f2] px-1 text-[9px] leading-4 font-black text-white">WEBHOOK</span>
                </span>
              ) : (
                <>
                  <NameTag userId={m.author_id} fallbackColor={author?.avatar_color ?? "#2aabee"} />
                  <RoleIconBadge conversationId={m.conversation_id} userId={m.author_id} />
                </>
              )}
            </button>
          )}

          {m.reply_to_id && !deleted && (
            <button
              onClick={() => m.reply_to_id && useChat.setState({ jumpTo: m.reply_to_id })}
              className={cn("mb-1 block w-full min-w-0 max-w-full rounded-lg border-l-[3px] px-2 py-0.5 text-left text-sm", mine ? "border-white/80 bg-white/10" : "border-accent bg-accent/10", onlyMedia && "mx-1 mt-1 w-auto")}
            >
              <div className={cn("truncate text-xs font-semibold", mine ? "text-white" : "text-accent")}>{repliedAuthor?.display_name ?? "Message"}</div>
              <div className="min-w-0 truncate text-xs opacity-80">
                {replied ? (replied.deleted_at ? (seeDeleted ? "Deleted message" : "Original message") : (replied.content ? replyPreviewText(replied.content) : "") || (isVoice(replied) ? "🎤 Voice message" : replied.attachment_name) || "Attachment") : "Original message"}
              </div>
            </button>
          )}

          {deleted ? (
            removed ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-dnd/15 px-2 py-1 text-sm font-medium text-dnd" data-testid="removed-by">
                <span aria-hidden>{removed.icon}</span>Message deleted · {removed.text.replace("Removed by ", "by ")}
              </span>
            ) : (
              <span className="text-sm italic opacity-60">Message deleted</span>
            )
          ) : editing ? (
            <InlineEditor message={m} />
          ) : (
            <>
              {forwarded && (
                <div
                  className={cn(
                    "mb-0.5 flex items-center gap-1 text-[11px] font-medium opacity-75",
                    mine ? "text-white/75" : "text-sub",
                    onlyMedia && "px-2.5 pt-1.5",
                  )}
                >
                  <Forward className="size-3 shrink-0" />
                  <span className="truncate">Forwarded from {forwarded.from}</span>
                </div>
              )}
              <VeilIf m={m} mine={mine}>
              <Attachment m={m} mine={mine} />
              {POLL_RE.test(displayContent) ? (
                <PollCard id={displayContent.match(POLL_RE)![1]} mine={mine} />
              ) : JAM_RE.test(displayContent) ? (
                <JamCard id={displayContent.match(JAM_RE)![1]} />
              ) : CAPSULE_RE.test(displayContent) ? (
                <CapsuleCard id={displayContent.match(CAPSULE_RE)![1]} mine={mine} />
              ) : WUMP_CARD_RE.test(displayContent) ? (
                <WumpPlaceCard text={displayContent} mine={mine} />
              ) : BUMP_PIN_RE.test(displayContent) ? (
                <BumpPinCard text={displayContent} mine={mine} />
              ) : parseGifContent(displayContent) ? (
                <GifMessageCard url={parseGifContent(displayContent)!} />
              ) : parseCreationToken(displayContent) ? (
                <CreationCard encoded={parseCreationToken(displayContent)!} conversationId={m.conversation_id} />
              ) : displayContent ? (
                <span data-i18n-skip className={cn("wrap-anywhere whitespace-pre-wrap", bigEmoji ? "text-5xl leading-tight" : "msg-text", m.attachment_url && "mt-1 block")}>
                  <TranslatedText conversationId={m.conversation_id} text={displayContent} mine={mine} createdAt={m.created_at} />
                </span>
              ) : null}
              {linkEmbeds &&
                displayContent &&
                /https?:\/\//i.test(displayContent) &&
                !POLL_RE.test(displayContent) &&
                !JAM_RE.test(displayContent) &&
                !parseGifContent(displayContent) &&
                !parseCreationToken(displayContent) &&
                !CAPSULE_RE.test(displayContent) &&
                !WUMP_CARD_RE.test(displayContent) &&
                !BUMP_PIN_RE.test(displayContent) &&
                !/\/team\/\d{4}\b/.test(displayContent) &&
                !displayContent.includes("/acetate/s/") && <LinkEmbed text={displayContent} mine={mine} message={m} />}
              {displayContent.includes("/v/") && !deleted && <VideoEmbed text={displayContent} />}
              {displayContent.includes("/acetate/s/") && !deleted && <AcetateEmbed text={displayContent} />}
              {displayContent.includes("play=") && !deleted && <GameInvite text={displayContent} />}
              {m.content.includes("🎯") && /Beat my score/i.test(m.content) && !deleted && <ScoreChallengeCard text={m.content} fromId={m.author_id} />}
              {(displayContent.includes("/i/") || /[?&]join=/.test(displayContent)) && !deleted && <ServerInvite text={displayContent} />}
              {/\/team\/\d{4}\b|\[\[team:/.test(displayContent) && !deleted && <TeamInviteCard text={displayContent} />}
              </VeilIf>
            </>
          )}

          {!bigEmoji && (
            <span
              className={cn(
                "float-right mt-1.5 ml-2 flex translate-y-0.5 items-center gap-1 text-[11px] select-none",
                mine ? "text-white/60" : "text-sub",
                onlyMedia && "absolute right-2 bottom-2 rounded-full bg-black/50 px-1.5 text-white",
                voice && "-mt-4",
              )}
            >
              {m.edited_at && !deleted && (
                <button
                  type="button"
                  className="underline-offset-2 hover:underline"
                  title="See edit history (versions this device has seen)"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditHistory(m.id);
                  }}
                >
                  edited
                </button>
              )}
              {formatTime(m.created_at)}
              {mine && (m.pending ? <Clock className="size-3" /> : seen > 0 ? <CheckCheck className="size-3.5" aria-label={seenTitle || "Seen"} /> : <Check className="size-3.5" aria-label="Sent" />)}
            </span>
          )}
          {last && seenText && (
            <div className={cn("mt-0.5 px-1 text-[10px] font-semibold", mine ? "text-right text-white/70" : "text-sub")} title={seenTitle}>
              {seenText}
            </div>
          )}

          {burst > 0 && (
            <span key={burst} className="heart-burst pointer-events-none absolute inset-0 grid place-items-center text-5xl" aria-hidden>
              ❤️
            </span>
          )}
        </div>

        {effect && !deleted && (
          <button onClick={() => playEffect(effect.id)} className="mt-0.5 flex items-center gap-1 px-1 text-[11px] font-semibold text-accent active:scale-95">
            <Sparkles className="size-3" /> Sent with {effect.label} · replay
          </button>
        )}

        {threadKey && !deleted && (
          <button
            onClick={() => setThreadOpen(true)}
            className="mt-1 flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-[11px] font-bold text-accent transition active:scale-95"
          >
            <MessagesSquare className="size-3.5" /> {threadKey} {threadKey === "1" ? "reply" : "replies"} in thread
          </button>
        )}

        {!forcedTr && (offerTr || trBusy) && (
          <button
            type="button"
            onClick={() => void runTranslate()}
            disabled={trBusy}
            className="mt-1 inline-flex min-h-6 items-center gap-1 rounded-full px-1.5 text-[11px] font-semibold text-sub transition hover:text-txt disabled:opacity-60"
            data-translate-offer=""
          >
            <Languages className="size-3" /> {trBusy ? "Translating…" : "Translate"}
          </button>
        )}
        {forcedTr && (
          <div className={cn("mt-1 max-w-full rounded-xl bg-black/25 px-2.5 py-1.5 text-[13px] whitespace-pre-wrap", mine && "text-white/90")}>
            <span className="mr-1 inline-flex items-center gap-1 align-[-2px] text-[10px] font-black tracking-wide text-accent uppercase">
              <Languages className="size-3" /> Translation
            </span>
            {forcedTr}
            <button onClick={() => setForcedTr(null)} className="ml-2 text-[11px] font-semibold text-sub hover:underline">
              Hide
            </button>
          </div>
        )}

        {mine && m.queued && !deleted && (
          <div className={cn("mt-0.5 flex items-center gap-2 px-1 text-[11px] font-semibold", mine && "justify-end")}>
            <span className={m.sendFailed ? "text-dnd" : "text-idle"}>{m.sendFailed ? "Couldn't send — saved on this device" : "Queued — sends when you're back online"}</span>
            <button onClick={() => retryQueued(m.id)} className="text-accent active:scale-95">
              Retry
            </button>
            <button onClick={() => discardQueued(m.id)} className="text-sub active:scale-95">
              Discard
            </button>
          </div>
        )}

        {Object.keys(grouped).length > 0 && (
          <div className={cn("mt-1 flex flex-wrap gap-1", mine && "justify-end")}>
            {Object.entries(grouped).map(([emoji, g]) => (
              <button
                key={emoji}
                onClick={() => {
                  haptic.light();
                  void toggleReaction(m, emoji);
                }}
                className={cn(
                  "flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm transition active:scale-90",
                  g.mine ? "border-accent bg-accent/25 text-white" : "border-transparent bg-black/30 text-txt hover:border-white/20",
                )}
              >
                <EmojiText value={emoji} />
                <span className="text-xs font-semibold">{g.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tombstone toolbar: admins can permanently remove the placeholder */}
      {deleted && canPurge && (
        <div className="hover-only absolute -top-4 right-2 z-20 hidden items-center rounded-lg border border-black/30 bg-side shadow-lg group-hover:flex">
          <ToolBtn label="Delete deleted message" danger onClick={purge}>
            <Trash2 className="size-[18px]" />
          </ToolBtn>
        </div>
      )}

      {/* Discord-style hover toolbar (mouse only) */}
      {interactive && (
        <div
          className={cn(
            "hover-only absolute -top-4 z-20 hidden items-center rounded-lg border border-black/30 bg-side shadow-lg group-hover:flex",
            picker && "flex",
            mine ? "right-2" : "right-2 sm:left-auto",
          )}
        >
          {quickReactions.slice(0, 3).map((e) => (
            <button key={e} onClick={() => react(e)} className="grid size-8 place-items-center rounded-md text-lg hover:bg-hover">
              {e}
            </button>
          ))}
          <ToolBtn label="Add reaction" onClick={() => setPicker((v) => !v)}>
            <SmilePlus className="size-[18px]" />
          </ToolBtn>
          <ToolBtn label="Reply" onClick={reply}>
            <Reply className="size-[18px]" />
          </ToolBtn>
          <ToolBtn label="Forward" onClick={openForward}>
            <Forward className="size-[18px]" />
          </ToolBtn>
          {wordy && (
            <>
              {canTr && (
                <ToolBtn label={trBusy ? "Translating…" : "Translate"} onClick={() => void runTranslate()}>
                  <Languages className="size-[18px]" />
                </ToolBtn>
              )}
              <ToolBtn label="Read aloud" onClick={runReadAloud}>
                <Volume2 className="size-[18px]" />
              </ToolBtn>
            </>
          )}
          <ToolBtn
            label="Save"
            onClick={() => void toggleSaveMessage(m.id)}
          >
            <Bookmark className="size-[18px]" />
          </ToolBtn>
          <ToolBtn
            label="Pin"
            onClick={() => void pinMessage(m.id).then((ok) => ok && refreshPins())}
          >
            <Pin className="size-[18px]" />
          </ToolBtn>
          {mine && !m.attachment_url && (
            <ToolBtn label="Edit" onClick={() => useChat.setState({ editingId: m.id, replyTo: null })}>
              <Pencil className="size-[18px]" />
            </ToolBtn>
          )}
          {!mine && (
            <ToolBtn label="Report" danger onClick={() => openReport({ messageId: m.id, userId: m.author_id, excerpt: m.content?.slice(0, 200), contentKind: "message", contentRef: m.id })}>
              <Flag className="size-[18px]" />
            </ToolBtn>
          )}
          {(mine || canModerate) && (
            <ToolBtn label={mine ? "Delete" : "Delete (moderator)"} danger onClick={() => (!usePrefs.getState().confirmDelete || confirm("Delete this message?")) && void deleteMessage(m.id)}>
              <Trash2 className="size-[18px]" />
            </ToolBtn>
          )}
          {picker && (
            <EmojiPicker
              className="absolute top-10 right-0"
              onClose={() => setPicker(false)}
              onPick={(e) => {
                setPicker(false);
                react(e);
              }}
            />
          )}
        </div>
      )}

      {/* long-press action sheet (touch) */}
      <Sheet open={sheet} onClose={() => setSheet(false)}>
        {deleted && canPurge && (
          <SheetGroup>
            <SheetItem
              icon={<Trash2 className="size-5" />}
              label="Delete deleted message"
              danger
              onClick={() => {
                setSheet(false);
                purge();
              }}
            />
          </SheetGroup>
        )}
        {!deleted && (<>
        <div className="mb-3 flex justify-between rounded-full bg-white/[.07] p-1.5">
          {quickReactions.map((e) => (
            <button
              key={e}
              onClick={() => {
                haptic.light();
                react(e);
                setSheet(false);
              }}
              className={cn("grid size-10 place-items-center rounded-full text-[26px] transition active:scale-125", grouped[e]?.mine && "bg-accent/30")}
            >
              {e}
            </button>
          ))}
        </div>
        <SheetGroup>
          {visibleActionEntries.map((e) => (
            <Fragment key={e.id}>{e.node}</Fragment>
          ))}
        </SheetGroup>
        {!mine && (
          <SheetGroup>
            <SheetItem
              icon={<Flag className="size-5" />}
              label="Report message"
              danger
              onClick={() => {
                setSheet(false);
                openReport({ messageId: m.id, userId: m.author_id, excerpt: m.content?.slice(0, 200), contentKind: "message", contentRef: m.id });
              }}
            />
          </SheetGroup>
        )}
        {(mine || canModerate) && (
          <SheetGroup>
            <SheetItem
              icon={<Trash2 className="size-5" />}
              label={mine ? "Delete message" : "Delete (moderator)"}
              danger
              onClick={() => {
                setSheet(false);
                if ((!usePrefs.getState().confirmDelete || confirm("Delete this message?"))) void deleteMessage(m.id);
              }}
            />
          </SheetGroup>
        )}
        </>)}
      </Sheet>

      {forwardOpen && <ForwardPicker message={m} open={forwardOpen} onClose={() => setForwardOpen(false)} />}
      {threadOpen && (
        <ThreadPanel
          conversationId={m.conversation_id}
          rootId={threadRootOf(useChat.getState().messages, m.id)}
          onClose={() => setThreadOpen(false)}
        />
      )}
      {saveDriveOpen && (
        <SaveToDriveSheet open={saveDriveOpen} onClose={() => setSaveDriveOpen(false)} source={{ ref: m.attachment_url, name: m.attachment_name }} />
      )}
    </div>
  );
}

function ToolBtn({ children, label, onClick, danger }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn("grid size-8 place-items-center rounded-md text-sub transition hover:bg-hover", danger ? "hover:text-dnd" : "hover:text-txt")}
    >
      {children}
    </button>
  );
}

function EditFmtBtn({ title, onApply, children }: { title: string; onApply: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onApply}
      className="grid size-7 place-items-center rounded-md text-sub transition hover:bg-white/10 hover:text-txt active:scale-90"
    >
      {children}
    </button>
  );
}

function InlineEditor({ message }: { message: Message }) {
  const [value, setValue] = useState(message.content);
  const [preview, setPreview] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // auto-grow with the content (capped — the box scrolls past that)
  useEffect(() => {
    const el = ref.current;
    if (!el || preview) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value, preview]);
  const applyEdit = (next: EditResult) => {
    setValue(next.text);
    requestAnimationFrame(() => {
      const el = ref.current;
      el?.focus();
      el?.setSelectionRange(next.selStart, next.selEnd);
    });
  };
  const selection = () => {
    const el = ref.current;
    return { s: el?.selectionStart ?? value.length, e: el?.selectionEnd ?? value.length };
  };
  const wrap = (open: string, close: string) => {
    const { s, e } = selection();
    const next = wrapSelection(value, s, e, open, close);
    applyEdit({ text: next.text, selStart: next.cursor, selEnd: next.cursor });
  };
  const save = () => {
    if (value.trim() && value !== message.content) void editMessage(message.id, value);
    else useChat.setState({ editingId: null });
  };
  return (
    <div className="min-w-[220px]">
      <div className="mb-1 flex flex-wrap items-center gap-0.5">
        <EditFmtBtn title="Bold ** **" onApply={() => wrap("**", "**")}><Bold className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Italic * *" onApply={() => wrap("*", "*")}><Italic className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Underline __ __" onApply={() => wrap("__", "__")}><Underline className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Strike ~~ ~~" onApply={() => wrap("~~", "~~")}><Strikethrough className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Code ` `" onApply={() => wrap("`", "`")}><Code className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Code block ``` ```" onApply={() => { const { s, e } = selection(); applyEdit(wrapCodeBlock(value, s, e)); }}><SquareCode className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Quote >" onApply={() => { const { s, e } = selection(); applyEdit(applyLinePrefix(value, s, e, "> ")); }}><TextQuote className="size-3.5" /></EditFmtBtn>
        <EditFmtBtn title="Spoiler || ||" onApply={() => wrap("||", "||")}><span className="text-[11px] font-black">||</span></EditFmtBtn>
        <EditFmtBtn title="Link [text](url)" onApply={() => { const { s, e } = selection(); applyEdit(insertLinkMarkup(value, s, e)); }}><Link2 className="size-3.5" /></EditFmtBtn>
      </div>
      {preview ? (
        <div className="msg-text max-h-[240px] overflow-y-auto rounded-md bg-black/25 px-2 py-1.5 whitespace-pre-wrap">
          {value.trim() ? <FormattedText text={value} createdAt={message.created_at} /> : <span className="opacity-50">Nothing to preview</span>}
        </div>
      ) : (
        <textarea
          ref={ref}
          value={value}
          rows={2}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            const mod = e.metaKey || e.ctrlKey;
            if (mod && e.key.toLowerCase() === "b") {
              e.preventDefault();
              wrap("**", "**");
              return;
            }
            if (mod && e.key.toLowerCase() === "i") {
              e.preventDefault();
              wrap("*", "*");
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              save();
            }
            if (e.key === "Escape") useChat.setState({ editingId: null });
          }}
          className="max-h-[240px] w-full resize-none overflow-y-auto rounded-md bg-black/25 px-2 py-1 text-[16px] outline-none md:text-[15px]"
        />
      )}
      <div className="mt-1 flex items-center gap-3 text-[12px]">
        <span className="mr-auto tabular-nums opacity-60">{value.length.toLocaleString()} characters</span>
        <button onClick={() => setPreview((v) => !v)} className="opacity-70 hover:opacity-100">
          {preview ? "Edit" : "Preview"}
        </button>
        <button onClick={() => useChat.setState({ editingId: null })} className="opacity-70">
          Cancel
        </button>
        <button onClick={save} className="rounded-full bg-white/20 px-2.5 py-0.5 font-semibold">
          Save
        </button>
      </div>
      <div className="mt-0.5 text-[11px] opacity-50">Enter to save · Shift+Enter for a new line · Esc to cancel</div>
    </div>
  );
}

export default memo(MessageBubbleImpl);

/** wraps the message body in a spoiler / invisible-ink cover when the sender chose one */
function VeilIf({ m, mine, children }: { m: Message; mine: boolean; children: React.ReactNode }) {
  if (m.hidden) return <MessageVeil kind="hidden" mine={mine}>{children}</MessageVeil>;
  if (m.spoiler) return <MessageVeil kind="spoiler" mine={mine}>{children}</MessageVeil>;
  return <>{children}</>;
}
