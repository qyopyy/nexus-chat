"use client";

import { primeSignedUrl, storageRef, warmSignedUrls } from "./storage";
import { supabase, errorText } from "./supabase";
import { previewLine, readsFromRows, reactionSame, restoreContent } from "./hundred";
import { canSeeDeletedTombstone } from "./deletedBy";
import { mergeProfileRow, profileNeedsReload } from "./profileMerge";
import { findChannel, useApp, toast } from "@/store/app";
import { useChat } from "@/store/chat";
import { effectForText, playEffect, type EffectKind } from "./effects";
import { MSG_LIMIT_FREE, NEED, gate, msgLimit, myTier } from "./premium";
import { chatAttachmentBlock, useResumableUpload } from "./attachmentLimit";
import { formatStorageSize, friendlyUploadError, overLiveStorageCap } from "./storageLimit";
import { roleRank } from "./theme";
import { normalizeHandle, rankFriendMatches, type FriendCandidate, type FriendMatch } from "./friendFind";
import { userIdFor } from "./usernames";
import { isScreenCaptureName } from "./contentId";
import { cacheEvictions } from "./messageCache";
import { prefs } from "./prefs";
import type { ChatListItem, Conversation, Friendship, Message, Profile, Reaction, Space, SpaceMember } from "./types";

const PAGE = 50;

/** Last page of each chat, so opening it again paints before the network answers. */
const messageCache = new Map<string, { messages: Message[]; hasMore: boolean }>();
function rememberMessages(convId: string, messages: Message[], hasMore: boolean) {
  // Refresh recency (delete + set moves the key to the newest end),
  // then trim to the newest conversations (1.110.0) — the cache used
  // to grow without bound across a long session. The conversation
  // being remembered is never evicted; an evicted chat refetches its
  // newest page on open, the same query a cold open makes.
  messageCache.delete(convId);
  messageCache.set(convId, { messages: messages.filter((m) => !m.pending), hasMore });
  for (const key of cacheEvictions([...messageCache.keys()], convId)) messageCache.delete(key);
}
const set = useApp.setState;
const get = useApp.getState;


// Explicit column lists for the hottest queries — select("*") shipped every
// column of every row (profiles carry appearance/name_style/vavatar JSON on
// each presence sync). Keep these in sync with the types in types.ts.
const PROFILE_COLUMNS = "id,username,display_name,avatar_color,avatar_url,custom_status,status_until,created_at,site_role,avatar_decoration,banner_color,bio,banned_until,ban_reason,links,banner_url,vavatar,profile_song,now_playing,view_count,premium_tier,premium_until,is_bot,like_count,profile_effect,profile_border,profile_theme,forum_name,member_no,muted_until,mute_reason,channel_description,appearance,name_style";
const FRIENDSHIP_COLUMNS = "id,requester_id,addressee_id,status,created_at";
const SPACE_COLUMNS = "id,name,icon_color,owner_id,invite_code,created_at,music_enabled,welcome,rules,icon_url,banner_url,background_url,vanity_code,description,verified,verified_at,discoverable,discover_tags";
const CONVERSATION_COLUMNS = "id,kind,name,space_id,position,created_at,last_message_at,slowmode,is_private,password_hash,topic,nsfw,is_announcement,stage";
const SPACE_MEMBER_COLUMNS = "space_id,user_id,role,joined_at";
const MESSAGE_COLUMNS = "id,conversation_id,author_id,content,reply_to_id,attachment_url,attachment_name,attachment_type,edited_at,deleted_at,deleted_by,deleted_by_role,created_at,effect,bot_name,hidden,spoiler,embed";
const REACTION_COLUMNS = "message_id,user_id,emoji,conversation_id";

// ------------------------------------------------------------------ profiles

export async function loadProfiles(ids: (string | null | undefined)[]) {
  const known = get().profiles;
  const missing = [...new Set(ids.filter((x): x is string => !!x && profileNeedsReload(known[x])))];
  if (missing.length === 0) return;
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).in("id", missing);
  if (data) mergeProfiles(data as Profile[]);
}

export function mergeProfiles(list: Array<Partial<Profile> & { id?: string }>) {
  if (!list.length) return;
  set((s) => {
    const profiles = { ...s.profiles };
    for (const p of list) {
      const next = mergeProfileRow(p.id ? profiles[p.id] : undefined, p);
      if (next) profiles[next.id] = next;
    }
    return { profiles };
  });
}

export async function updateMyProfile(
  patch: Partial<
    Pick<
      Profile,
      | "display_name"
      | "avatar_color"
      | "custom_status"
      | "status_until"
      | "avatar_url"
      | "avatar_decoration"
      | "banner_color"
      | "bio"
      | "links"
      | "banner_url"
      | "profile_song"
      | "forum_name"
      | "now_playing"
      | "channel_description"
      | "profile_effect"
      | "profile_border"
      | "profile_theme"
      | "vavatar"
      | "appearance"
      | "name_style"
    >
  >,
  quiet = false,
) {
  const id = get().userId;
  if (id) await saveProfilePatch(id, patch, quiet);
}

async function saveProfilePatch(id: string, patch: Parameters<typeof updateMyProfile>[0], quiet = false): Promise<boolean> {
  if (get().userId !== id) return false;
  const { data, error } = await supabase.from("profiles").update(patch).eq("id", id).select().single();
  if (get().userId !== id) return false;
  if (error || !data) {
    toast(error ? errorText(error) : "The profile could not be saved.", "error");
    return false;
  }
  mergeProfiles([data as Profile]);
  if (!quiet) toast("Profile updated", "success");
  return true;
}

/** Shared by banner + avatar: keeps animated GIF/WebP animated, shrinks the rest, refuses what browsers can't show. */
async function uploadProfileImage(kind: "banner" | "avatar", file: File): Promise<boolean> {
  const id = get().userId;
  if (!id) return false;
  try {
    const { planProfileImage, profileImageType, isAnimatedWebp, uploadable } = await import("./profileLook");
    const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
    const type = profileImageType(file.type, head);
    const plan = planProfileImage({ type, size: file.size }, isAnimatedWebp(head));
    if (!plan.ok) {
      toast(plan.error, "error");
      return false;
    }
    let blob: Blob = file;
    let ext = plan.ext;
    if (!plan.keepOriginal) {
      const { compressImage } = await import("./compressMedia");
      const image = await compressImage(file, kind === "banner" ? 1920 : 720, kind === "banner" ? 0.86 : 0.88);
      if (!image.w || !image.h) throw new Error("This picture could not be opened. Try a JPG, PNG or WebP.");
      blob = image.blob;
      const e = uploadable(blob.type);
      if (!e) {
        toast("This picture format isn't supported here. Use JPG, PNG or WebP.", "error");
        return false;
      }
      ext = e;
    }
    const path = `${id}/${kind}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, blob, { contentType: `image/${ext === "jpg" ? "jpeg" : ext}`, cacheControl: "31536000" });
    if (error) {
      toast(errorText(error), "error");
      return false;
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    return await saveProfilePatch(id, kind === "banner" ? { banner_url: data.publicUrl } : { avatar_url: data.publicUrl });
  } catch (error) {
    toast(`Couldn't upload that picture: ${errorText(error)}`, "error");
    return false;
  }
}

/** Banner image (public avatars bucket, under your own folder) */
export const uploadBanner = (file: File) => uploadProfileImage("banner", file);

/**
 * Profile background: image / animated GIF (existing banner path) or
 * MP4/WebM video up to 15 seconds. Duration is read from the file's
 * metadata and validated before upload; the video lands in the same
 * public avatars bucket under your own folder and its URL is saved to
 * banner_url, where ProfileBackground renders it muted + looping.
 */
export async function uploadProfileBackground(file: File): Promise<boolean> {
  const id = get().userId;
  if (!id) return false;
  try {
    const { planProfileBackground } = await import("./soundFx");
    const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
    const { profileImageType } = await import("./profileLook");
    const type = profileImageType(file.type, head);
    const isVideo = type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    let duration: number | null = null;
    if (isVideo) {
      duration = await new Promise<number | null>((resolve) => {
        const url = URL.createObjectURL(file);
        const v = document.createElement("video");
        const done = (d: number | null) => {
          URL.revokeObjectURL(url);
          resolve(d);
        };
        v.preload = "metadata";
        v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
        v.onerror = () => done(null);
        setTimeout(() => done(null), 8000);
        v.src = url;
      });
    }
    const plan = planProfileBackground({ type, size: file.size, name: file.name }, duration);
    if (!plan.ok) {
      toast(plan.error, "error");
      return false;
    }
    if (plan.kind !== "video") return uploadProfileImage("banner", file);
    const { malwareGate } = await import("./malwareGuard");
    if (await malwareGate(file, { fileName: file.name, context: "media" })) return false;
    const path = `${id}/banner-${crypto.randomUUID()}.${plan.ext}`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(path, file, { contentType: plan.ext === "webm" ? "video/webm" : "video/mp4", cacheControl: "31536000" });
    if (error) {
      toast(errorText(error), "error");
      return false;
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    return await saveProfilePatch(id, { banner_url: data.publicUrl });
  } catch (error) {
    toast(`Couldn't upload that background: ${errorText(error)}`, "error");
    return false;
  }
}

export const uploadAvatar = (file: File) => uploadProfileImage("avatar", file);

// ------------------------------------------------------------------ friends

export async function refreshFriends() {
  const { data } = await supabase.from("friendships").select(FRIENDSHIP_COLUMNS);
  const list = (data ?? []) as Friendship[];
  set({ friendships: list });
  await loadProfiles(list.flatMap((f) => [f.requester_id, f.addressee_id]));
}

/**
 * Resolve a typed/pasted name to the real account behind it. Works for the
 * main username AND any alias the account owns (user_by_username checks
 * profiles + username_aliases), so friend requests land on the right person
 * even when they were found by a non-main name.
 */
export async function resolvePersonByName(raw: string): Promise<FriendMatch | null> {
  const handle = normalizeHandle(raw);
  if (!handle) return null;
  const ownerId = await userIdFor(handle).catch(() => null);
  if (!ownerId) return null;
  await loadProfiles([ownerId]);
  const p = get().profiles[ownerId];
  if (!p) return null;
  const viaAlias = p.username.toLowerCase() !== handle;
  return {
    userId: ownerId,
    username: p.username,
    displayName: p.display_name,
    aliases: [],
    matchedName: handle,
    viaAlias,
    rank: viaAlias ? 1 : 0,
  };
}

export async function sendFriendRequest(username: string): Promise<string | null> {
  // Resolve first: whatever name was typed (main or alias), the request is
  // sent against the account's MAIN username, so it works with every build
  // of the send_friend_request RPC and the confirmation names the real
  // account ("via @alias" when an alias was used).
  const resolved = await resolvePersonByName(username);
  if (resolved && resolved.userId === get().userId) return "You cannot add yourself";
  const target = resolved?.username ?? normalizeHandle(username);
  const { data, error } = await supabase.rpc("send_friend_request", { p_username: target });
  if (error) return errorText(error);
  await refreshFriends();
  const who = resolved ? `@${resolved.username}` : target;
  const via = resolved?.viaAlias ? ` (via @${resolved.matchedName})` : "";
  const msg: Record<string, string> = {
    sent: `Friend request sent to ${who}${via}!`,
    accepted: `You and ${who} are now friends!`,
    already_friends: `You're already friends with ${who}.`,
    already_pending: "Request already pending.",
  };
  toast(msg[data as string] ?? "Done", "success");
  return null;
}

/**
 * People search for the Add Friend tab: matches main usernames, ANY alias,
 * and display names, ranked by friendFind. Returns real accounts only —
 * an alias hit is the same account, never a duplicate.
 */
export async function searchPeopleByName(rawQuery: string): Promise<FriendMatch[]> {
  const q = normalizeHandle(rawQuery);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[%\\]/g, "")}%`;
  const me = get().userId;
  const [{ data: profs }, { data: aliasRows }] = await Promise.all([
    supabase.from("profiles").select("id,username,display_name").or(`username.ilike.${like},display_name.ilike.${like}`).limit(20),
    supabase.from("username_aliases").select("username,user_id").ilike("username", like).limit(20),
  ]);
  const byId = new Map<string, FriendCandidate>();
  for (const p of (profs ?? []) as { id: string; username: string; display_name: string }[]) {
    if (p.id === me) continue;
    byId.set(p.id, { userId: p.id, username: p.username, displayName: p.display_name, aliases: [] });
  }
  const aliasOwnerIds = [...new Set(((aliasRows ?? []) as { user_id: string }[]).map((r) => r.user_id))].filter((id) => id !== me);
  if (aliasOwnerIds.length) await loadProfiles(aliasOwnerIds);
  for (const r of (aliasRows ?? []) as { username: string; user_id: string }[]) {
    if (r.user_id === me) continue;
    const existing = byId.get(r.user_id);
    if (existing) {
      existing.aliases.push(r.username);
    } else {
      const p = get().profiles[r.user_id];
      if (p) byId.set(r.user_id, { userId: r.user_id, username: p.username, displayName: p.display_name, aliases: [r.username] });
    }
  }
  return rankFriendMatches([...byId.values()], q);
}

export async function respondFriendRequest(id: string, accept: boolean) {
  const { error } = await supabase.rpc("respond_friend_request", { p_id: id, p_accept: accept });
  if (error) toast(errorText(error), "error");
  await refreshFriends();
}

export async function removeFriend(userId: string) {
  const { error } = await supabase.rpc("remove_friend", { p_user: userId });
  if (error) toast(errorText(error), "error");
  await refreshFriends();
}

export function friendIds(): string[] {
  const me = get().userId;
  return get()
    .friendships.filter((f) => f.status === "accepted")
    .map((f) => (f.requester_id === me ? f.addressee_id : f.requester_id));
}

// ------------------------------------------------------------------ chats (DMs + groups)

export async function refreshChatList() {
  const { data, error } = await supabase.rpc("get_conversation_list");
  if (error) return;
  const list = await (await import("./e2ee")).decryptChatPreviews((data ?? []) as ChatListItem[]);
  set((s) => {
    const convKinds = { ...s.convKinds };
    for (const c of list) convKinds[c.id] = c.kind;
    return { chatList: list, convKinds };
  });
  await loadProfiles(list.flatMap((c) => [c.other_user_id, c.last_author_id]));
}

export async function refreshUnread() {
  const { data } = await supabase.rpc("get_unread_counts");
  const raw: Record<string, number> = {};
  for (const row of (data ?? []) as { conversation_id: string; unread: number }[]) raw[row.conversation_id] = row.unread;
  // 1.48.0: the conversation on screen right now never carries a counter,
  // even if the server's last-read row lags a beat behind markRead.
  const { suppressViewedUnread, liveViewingState } = await import("./focusedChat");
  const openId = useChat.getState().conversationId;
  const viewed = openId ? suppressViewedUnread(raw, liveViewingState(openId, openId)) : raw;
  // 1.98.0: chats the user marked as unread on this device keep a badge
  // of 1 until the chat is opened (markRead clears the mark).
  const { applyUnreadMarks, loadUnreadMarks } = await import("./nightly198");
  const unread = applyUnreadMarks(viewed, loadUnreadMarks());
  set({ unread });
  void import("./badge").then(({ syncAppBadge }) => syncAppBadge());
}

export async function loadConvMembers(convId: string) {
  const { data } = await supabase.from("conversation_members").select("user_id").eq("conversation_id", convId);
  const ids = (data ?? []).map((r: { user_id: string }) => r.user_id);
  set((s) => ({ convMembers: { ...s.convMembers, [convId]: ids } }));
  await loadProfiles(ids);
}

export async function openDM(userId: string) {
  const { data, error } = await supabase.rpc("get_or_create_dm", { p_user: userId });
  if (error) return toast(errorText(error), "error");
  await refreshChatList();
  openConversation(data as string, null);
}

export async function createGroup(name: string, members: string[]) {
  const { data, error } = await supabase.rpc("create_group", { p_name: name, p_members: members });
  if (error) return toast(errorText(error), "error");
  await refreshChatList();
  openConversation(data as string, null);
}

export async function leaveGroup(convId: string) {
  const { error } = await supabase.rpc("leave_conversation", { p_conv: convId });
  if (error) return toast(errorText(error), "error");
  set({ conversationId: null });
  await refreshChatList();
}

export async function renameGroup(convId: string, name: string): Promise<boolean> {
  const { error } = await supabase.from("conversations").update({ name }).eq("id", convId);
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  await refreshChatList();
  return true;
}

// ------------------------------------------------------------------ spaces (servers)

export async function refreshSpaces() {
  const { data } = await supabase.from("spaces").select(SPACE_COLUMNS).order("created_at");
  set({ spaces: (data ?? []) as Space[] });
}

export async function loadSpace(spaceId: string) {
  const [{ data: ch }, { data: mem }] = await Promise.all([
    supabase.from("conversations").select(CONVERSATION_COLUMNS).eq("space_id", spaceId).order("position"),
    supabase.from("space_members").select(SPACE_MEMBER_COLUMNS).eq("space_id", spaceId),
  ]);
  const channels = ((ch ?? []) as Conversation[]).map((c) => ({
    ...c,
    // keep a boolean signal without shipping the raw hash to every client store consumer
    password_hash: c.password_hash ? "1" : null,
  }));
  const members = (mem ?? []) as SpaceMember[];
  set((s) => {
    const convKinds = { ...s.convKinds };
    for (const c of channels) convKinds[c.id] = c.kind;
    return {
      channels: { ...s.channels, [spaceId]: channels },
      spaceMembers: { ...s.spaceMembers, [spaceId]: members },
      convKinds,
    };
  });
  await loadProfiles(members.map((m) => m.user_id));
  return channels;
}

export async function createSpace(name: string) {
  const { data, error } = await supabase.rpc("create_space", { p_name: name });
  if (error) return toast(errorText(error), "error");
  await refreshSpaces();
  await selectSpace(data as string);
}

export async function joinSpace(code: string): Promise<string | null> {
  const clean = code.trim().split("/").pop() ?? "";
  const { data, error } = await supabase.rpc("join_space", { p_code: clean });
  if (error) return errorText(error);
  await refreshSpaces();
  await selectSpace(data as string);
  return null;
}

export async function leaveSpace(spaceId: string) {
  const me = get().userId;
  const { error } = await supabase.from("space_members").delete().eq("space_id", spaceId).eq("user_id", me);
  if (error) return toast(errorText(error), "error");
  await refreshSpaces();
  selectHome();
}

export async function deleteSpace(spaceId: string) {
  const { error } = await supabase.from("spaces").delete().eq("id", spaceId);
  if (error) return toast(errorText(error), "error");
  await refreshSpaces();
  selectHome();
}

export async function createChannel(
  spaceId: string,
  name: string,
  kind: "text" | "voice",
  opts: { isPrivate?: boolean; password?: string; topic?: string; nsfw?: boolean; stage?: boolean } = {},
) {
  const { data, error } = await supabase.rpc("create_channel", {
    p_space: spaceId,
    p_name: name,
    p_kind: kind,
    p_private: !!opts.isPrivate || !!opts.password,
    p_password: opts.password || null,
    p_topic: opts.topic || null,
    p_nsfw: !!opts.nsfw,
  });
  if (error) return toast(errorText(error), "error");
  if (opts.stage && kind === "voice" && data) {
    const stage = await supabase.rpc("set_channel_stage", { p_conv: data, p_on: true });
    if (stage.error) toast(errorText(stage.error), "error");
  }
  await loadSpace(spaceId);
  if (kind === "text") openConversation(data as string, spaceId);
}

export async function setChannelStage(convId: string, on: boolean) {
  if (on) {
    const { loadFeatureFlags } = await import("./featureFlags");
    const flags = await loadFeatureFlags();
    if (!flags.live_stage) return toast("Live Stage is turned off", "error");
  }
  const { error } = await supabase.rpc("set_channel_stage", { p_conv: convId, p_on: on });
  if (error) return toast(errorText(error), "error");
  const channel = findChannel(get(), convId);
  if (channel?.space_id) await loadSpace(channel.space_id);
  toast(on ? "Live Stage is on" : "Live Stage is off", "success");
}

export function selectHome() {
  set({ spaceId: null, conversationId: null, mobileSidebar: true });
}

export async function selectSpace(spaceId: string) {
  const s = get();
  // Seed stable empty arrays immediately so sidebar selectors never return a fresh `[]` each render (React #185).
  set({
    spaceId,
    conversationId: null,
    mobileSidebar: true,
    hub: null,
    channels: { ...s.channels, [spaceId]: s.channels[spaceId] ?? [] },
    spaceMembers: { ...s.spaceMembers, [spaceId]: s.spaceMembers[spaceId] ?? [] },
  });
  try {
    const channels = s.channels[spaceId] ?? (await loadSpace(spaceId));
    const remembered = get().lastChannel[spaceId];
    const target = channels.find((c) => c.id === remembered) ?? channels.find((c) => c.kind === "text");
    // only set if we're still on this server (user may have clicked away)
    if (get().spaceId === spaceId) set({ conversationId: target?.id ?? null });
    if (!s.channels[spaceId]) return;
    void loadSpace(spaceId); // refresh in background
  } catch (e) {
    console.error("[selectSpace]", e);
    toast("Couldn't open that server — try again", "error");
  }
}

export function openConversation(convId: string | null, spaceId: string | null) {
  set((s) => ({
    spaceId,
    conversationId: convId,
    mobileSidebar: false,
    // clicking a chat/channel (even the one already selected, e.g. #general) leaves Music/Videos
    hub: s.hub === "studio" ? s.hub : null,
    lastChannel: spaceId && convId ? { ...s.lastChannel, [spaceId]: convId } : s.lastChannel,
  }));
}

// ------------------------------------------------------------------ messages

// ------------------------------------------------------------------ bots
/** slash commands (/help, /roll, /isrc …) — the matching bot replies in the chat */
export async function runBotCommand(convId: string, text: string, action: "cmd" | "music-say" = "cmd", extra?: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("bots", { body: { action, conversation_id: convId, text, ...extra } });
  if (error) toast("The bot couldn't answer right now", "error");
  return data as { ok: boolean } | null;
}

// ------------------------------------------------------------------ disappearing messages
export const TTL_OPTIONS: { secs: number | null; label: string; short: string }[] = [
  { secs: null, label: "Off", short: "" },
  { secs: 30, label: "30 seconds", short: "30s" },
  { secs: 60, label: "1 minute", short: "1m" },
  { secs: 300, label: "5 minutes", short: "5m" },
  { secs: 3600, label: "1 hour", short: "1h" },
  { secs: 21600, label: "6 hours", short: "6h" },
  { secs: 86400, label: "1 day", short: "1d" },
  { secs: 604800, label: "1 week", short: "1w" },
  { secs: 2592000, label: "1 month", short: "1mo" },
  { secs: 31536000, label: "1 year", short: "1y" },
];
export function purgeExpired(convId: string) {
  void supabase.rpc("purge_expired_messages", { p_conv: convId });
}
export async function loadTtl(convId: string) {
  const { data } = await supabase.from("conversations").select("message_ttl").eq("id", convId).maybeSingle();
  set((s) => ({ convTtl: { ...s.convTtl, [convId]: (data?.message_ttl as number | null | undefined) ?? null } }));
}
export async function setTtl(convId: string, secs: number | null) {
  const { error } = await supabase.rpc("set_message_ttl", { p_conv: convId, p_seconds: secs });
  if (error) return toast(errorText(error), "error");
  set((s) => ({ convTtl: { ...s.convTtl, [convId]: secs } }));
}
/** a message is gone once it's older than the chat's timer (the server removes it within ~15 min) */
export const expired = (m: { created_at: string }, ttl: number | null | undefined, now = Date.now()) => !!ttl && now - new Date(m.created_at).getTime() > ttl * 1000;
export const isTimerNotice = (m: { content: string | null; attachment_url?: string | null }) => !!m.content?.startsWith("⏱ ") && !m.attachment_url;

export async function loadMessages(convId: string) {
  const cached = messageCache.get(convId);
  useChat.setState({
    conversationId: convId,
    messages: cached?.messages ?? [],
    reactions: {},
    reads: {},
    loading: !cached,
    hasMore: cached?.hasMore ?? true,
    replyTo: null,
    editingId: null,
    typing: {},
  });
  const { data } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", convId)
    .order("created_at", { ascending: false })
    .limit(PAGE);
  if (useChat.getState().conversationId !== convId) return;
  const raw = ((data ?? []) as Message[]).reverse();
  const msgs = raw.some((m) => m.content?.startsWith("nx1:")) ? await (await import("./e2ee")).decryptMessages(raw) : raw;
  if (useChat.getState().conversationId !== convId) return;
  const pending = useChat.getState().messages.filter((m) => m.pending);
  const next = [...msgs, ...pending.filter((m) => !msgs.some((x) => x.id === m.id))];
  useChat.setState({ messages: next, loading: false, hasMore: msgs.length === PAGE });
  rememberMessages(convId, msgs, msgs.length === PAGE);
  void warmSignedUrls(msgs.map((m) => m.attachment_url));
  void loadTtl(convId);
  purgeExpired(convId);
  await Promise.all([loadReactions(msgs.map((m) => m.id)), loadProfiles(msgs.map((m) => m.author_id)), markRead(convId), loadReadStates(convId)]);
}

export async function loadReadStates(convId: string) {
  const { data } = await supabase.from("read_states").select("user_id,last_read_at").eq("conversation_id", convId);
  if (useChat.getState().conversationId !== convId) return;
  useChat.setState({ reads: readsFromRows((data ?? []) as { user_id: string; last_read_at: string }[]) });
}

export async function loadOlder() {
  const st = useChat.getState();
  if (!st.conversationId || st.loading || !st.hasMore || st.messages.length === 0) return;
  const convId = st.conversationId;
  useChat.setState({ loading: true });
    const { data } = await supabase
    .from("messages")
    .select(MESSAGE_COLUMNS)
    .eq("conversation_id", convId)
    .lt("created_at", st.messages[0].created_at)
    .order("created_at", { ascending: false })
    .limit(PAGE);
  if (useChat.getState().conversationId !== convId) return;
  const rawOlder = ((data ?? []) as Message[]).reverse();
  const older = rawOlder.some((m) => m.content?.startsWith("nx1:")) ? await (await import("./e2ee")).decryptMessages(rawOlder) : rawOlder;
  if (useChat.getState().conversationId !== convId) return;
  useChat.setState((s) => {
    const messages = [...older, ...s.messages];
    rememberMessages(convId, messages, older.length === PAGE);
    return { messages, loading: false, hasMore: older.length === PAGE };
  });
  void warmSignedUrls(older.map((m) => m.attachment_url));
  await Promise.all([loadReactions(older.map((m) => m.id)), loadProfiles(older.map((m) => m.author_id))]);
}

/** Keep loading older pages until a jump target is on screen, or history runs out. */
export async function loadUntilMessage(messageId: string, maxPages = 16) {
  for (let i = 0; i < maxPages; i++) {
    const st = useChat.getState();
    if (st.messages.some((m) => m.id === messageId)) return true;
    if (!st.hasMore || st.loading) {
      if (st.loading) await new Promise((r) => setTimeout(r, 80));
      else return false;
      continue;
    }
    await loadOlder();
  }
  return useChat.getState().messages.some((m) => m.id === messageId);
}

async function loadReactions(messageIds: string[]) {
  if (!messageIds.length) return;
  const { data } = await supabase.from("message_reactions").select(REACTION_COLUMNS).in("message_id", messageIds);
  const map: Record<string, Reaction[]> = {};
  for (const r of (data ?? []) as Reaction[]) (map[r.message_id] ??= []).push(r);
  useChat.setState((s) => ({ reactions: { ...s.reactions, ...map } }));
}

export async function markRead(convId: string) {
  // 1.98.0: opening a chat clears a device-local "mark as unread" mark.
  try {
    const { clearUnreadMark } = await import("./nightly198");
    clearUnreadMark(convId);
  } catch {
    /* ignore */
  }
  set((s) => ({ unread: { ...s.unread, [convId]: 0 } }));
  // Per-chat privacy (v1.70.0): "Hide my seen here" — my unread still
  // clears locally above, but the read state is never sent to the server,
  // so nobody sees my Seen move in this chat.
  const { isSeenHidden } = await import("./chatPrivacy");
  if (isSeenHidden(convId)) return;
  await supabase.rpc("mark_read", { p_conv: convId });
  try {
    const { useMessageBanner } = await import("./messageBanner");
    const b = useMessageBanner.getState().banner;
    if (b?.conversationId === convId) useMessageBanner.getState().dismiss();
  } catch {
    /* ignore */
  }
  void import("./badge").then(({ syncAppBadge }) => syncAppBadge());
}

/** Clear unread on every channel in a server. */
export async function markSpaceRead(spaceId: string) {
  const channels = get().channels[spaceId] ?? [];
  await Promise.all(channels.map((c) => markRead(c.id)));
}

export type SendMode = "hidden" | "spoiler" | null;

export async function sendMessage(convId: string, content: string, file?: File | null, chosenEffect?: EffectKind | null, mode: SendMode = null) {
  const me = get().userId;
  if (!me) return;
  const { loadNetPrefs, stripTrackingFromText } = await import("./netPrefs");
  const text = loadNetPrefs().stripTrackers ? stripTrackingFromText(content.trim()) : content.trim();
  if (!text && !file) return;
  // Client mirror of the server word filter (enforce_site_rules): same list,
  // same whole-word rule, same staff exemption (rank ≥ 2) — the composer
  // refuses instantly instead of the send failing at the database trigger.
  if (text && roleRank(get().profiles[me]?.site_role) < 2) {
    const { loadBlockedWords, findBlockedWord, BLOCKED_WORD_MESSAGE } = await import("./contentFilter");
    if (findBlockedWord(text, await loadBlockedWords())) return toast(BLOCKED_WORD_MESSAGE, "error");
  }
  const tier = myTier();
  if (text.length > msgLimit(tier)) {
    if (text.length <= msgLimit(NEED.longMessages) && tier < NEED.longMessages) gate(NEED.longMessages, `Messages over ${MSG_LIMIT_FREE.toLocaleString()} characters`);
    else toast(`Messages can be up to ${msgLimit(tier).toLocaleString()} characters — this one is ${text.length.toLocaleString()}.`, "error");
    return;
  }
  // Lighting+: photos, videos & voice go out in original quality (Settings → Chat → Premium quality)
  const hd = tier >= NEED.hdMedia && prefs().hdUploads !== false;
  if (file) {
    const rank = roleRank(get().profiles[me]?.site_role);
    const block = chatAttachmentBlock(file.size, rank);
    if (block) return toast(`${block} This one is ${formatStorageSize(file.size)}.`, "error");
  }
  const effect = chosenEffect ?? (text ? effectForText(text) : null);
  if (effect) playEffect(effect);
  const replyTo = useChat.getState().replyTo;
  const tempId = `temp-${crypto.randomUUID()}`;

  let attachment: Pick<Message, "attachment_url" | "attachment_name" | "attachment_type"> = {
    attachment_url: null,
    attachment_name: null,
    attachment_type: null,
  };
  if (file) {
    attachment = { attachment_url: URL.createObjectURL(file), attachment_name: file.name, attachment_type: file.type };
  }

  const optimistic: Message = {
    id: tempId,
    conversation_id: convId,
    author_id: me,
    content: text,
    reply_to_id: replyTo?.id ?? null,
    ...attachment,
    edited_at: null,
    deleted_at: null,
    created_at: new Date().toISOString(),
    effect,
    hidden: mode === "hidden",
    spoiler: mode === "spoiler",
    pending: true,
  };
  useChat.setState((s) => (s.conversationId === convId ? { messages: [...s.messages, optimistic], replyTo: null } : { replyTo: null }));
  void import("./sounds").then(({ sfx }) => sfx.send());

  // Offline outbox (1.31.0): a text-only message composed offline stays
  // as a queued bubble on this device and sends itself on reconnect.
  // Attachments can't queue — a File can't be persisted safely.
  if (!file && typeof navigator !== "undefined" && !navigator.onLine) {
    const { adoptQueuedBubble } = await import("./outbox");
    adoptQueuedBubble({ id: tempId, convId, content: text, replyToId: replyTo?.id ?? null, effect, mode });
    return;
  }
  if (file && typeof navigator !== "undefined" && !navigator.onLine) {
    dropTemp(tempId);
    return toast("You're offline — attachments need a connection. Text messages queue automatically.", "error");
  }

  if (file) {
    const scan = import("./malwareGuard")
      .then(({ malwareGate }) => malwareGate(file, { fileName: file.name, context: "chat" }))
      .catch(() => false);
    let upload: Blob = file;
    let contentType = file.type || "application/octet-stream";
    let name = file.name.replace(/[^\w.\-]+/g, "_") || "file";
    try {
      // Compress every chat attachment type before upload (images, video, audio/voice, PDF).
      // HD (Lighting+) keeps originals whenever every browser can show them as-is.
      const webImage = /^image\/(jpeg|png|webp|avif|gif)$/i.test(file.type) || (!file.type && /\.(jpe?g|png|webp|avif|gif)$/i.test(file.name));
      const webVideo = /^video\/(mp4|webm)$/i.test(file.type) && /\.(mp4|webm)$/i.test(file.name);
      const largeReadyImage = webImage && file.size > 20 * 1024 * 1024;
      const alreadySmall = webImage && file.size > 0 && file.size <= 900_000 && /jpeg|jpg|webp/i.test(`${file.type} ${file.name}`);
      if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|avif|gif)$/i.test(file.name)) {
        if (((hd && webImage) || alreadySmall) && !overLiveStorageCap(file.size)) {
          /* small or original-quality photos upload as they are — recompressing them is slower than sending.
             HD is an explicit user setting and always wins: originals stay originals. */
        } else if (largeReadyImage && !overLiveStorageCap(file.size)) {
          // 1.110.0: a >20 MB web image used to skip compression entirely
          // ("slower than sending") — but at 2048px it becomes a few
          // hundred KB, which is faster to send AND far cheaper to
          // store under the org's quota pressure. Only-if-smaller, and
          // a failed shrink falls through to the original bytes.
          const { shrinkImageFile } = await import("./imageShrink");
          const shrunkImg = await shrinkImageFile(file);
          if (shrunkImg) {
            upload = shrunkImg;
            contentType = shrunkImg.type || "image/webp";
            name = shrunkImg.name.replace(/[^\w.\-]+/g, "_");
          }
        } else if (!/^image\/gif$/i.test(file.type) && !/\.gif$/i.test(file.name)) {
          const { compressImage } = await import("./compressMedia");
          // HD: HEIC/other formats still become JPEG (so everyone can see them) but at near-full resolution
          const { blob } = await compressImage(file, hd ? 4096 : 1600, hd ? 0.95 : 0.85);
          upload = blob;
          contentType = blob.type || "image/jpeg";
          if (!/\.jpe?g$/i.test(name) && contentType.includes("jpeg")) name = name.replace(/\.[^.]+$/, "") + ".jpg";
        }
      } else if (hd && webVideo && !overLiveStorageCap(file.size)) {
        /* original quality — already plays everywhere */
      } else if (/^video\//.test(file.type) || /\.(mp4|mov|m4v|qt|webm|mkv|hevc)$/i.test(file.name)) {
        const { compressVideo, ensureMp4, FULL_HD_60 } = await import("./compressMedia");
        const { videoNeedsMp4 } = await import("./videoKind");
        // MOV and HEVC always upload as MP4. Other videos stay compressed only when the file does not grow.
        const mustMp4 = videoNeedsMp4(file.name, file.type);
        if (!mustMp4 && file.size > 80 * 1024 * 1024 && !overLiveStorageCap(file.size)) {
          /* already a large file the browser can send; recompressing it first is slower than the upload */
        } else if (mustMp4) {
          const mp4 = await ensureMp4(file);
          if (mp4 !== file) {
            upload = mp4;
            contentType = "video/mp4";
            name = mp4.name.replace(/[^\w.\-]+/g, "_");
          }
        } else {
          const out = await compressVideo(file, hd ? { maxEdge: 2560, maxFps: 60 } : { ...FULL_HD_60 });
          if (!out.skipped && out.blob.size > 0 && out.blob.size <= file.size * 1.08) {
            upload = out.blob;
            contentType = out.mime || "video/mp4";
            name = name.replace(/\.[^.]+$/, "") + "." + out.ext;
          }
        }
      } else if (
        !isScreenCaptureName(file.name) &&
        (/^audio\//.test(file.type) || /\.(wav|mp3|aac|m4a|ogg|opus|flac)$/i.test(file.name) || /^voice[-_.]/i.test(file.name) || /^recording[-_.]/i.test(file.name))
      ) {
        const { processChatAudio, isEditableAudio } = await import("./attachAudio");
        if ((hd || /^voice-/i.test(file.name)) && !overLiveStorageCap(file.size)) {
          // Voice messages and HD music: keep the original recording bit-for-bit (a voice message is recorded at 510 kbps)
          contentType = file.type || contentType;
        } else if (isEditableAudio(file) || /^audio\//.test(file.type)) {
          const out = await processChatAudio(file, { compress: true, bitrate: hd ? 320_000 : 96_000 });
          upload = out;
          contentType = out.type || "audio/mp4";
          name = out.name.replace(/[^\w.\-]+/g, "_");
        }
      } else if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        // PDFs aren't re-encoded client-side; strip empty name / ensure MIME
        contentType = "application/pdf";
        if (!/\.pdf$/i.test(name)) name = `${name}.pdf`;
      } else if (/\.(txt|md|csv|json)$/i.test(file.name) || /^text\//.test(file.type) || file.type === "application/json") {
        contentType = file.type || "text/plain";
      }
      // zip / other allowed types: upload as-is after malware scan
    } catch {
      /* fall back to original bytes */
      upload = file;
      contentType = file.type || contentType;
    }

    // Always send a typed File so storage MIME is never empty
    let body = upload instanceof File ? upload : new File([upload], name, { type: contentType });
    contentType = body.type || contentType;
    if (overLiveStorageCap(body.size)) {
      try {
        const { shrinkChatAttachment } = await import("./chatUploadFit");
        const shrunk = await shrinkChatAttachment(body, { hd, name, contentType });
        if (shrunk) {
          body = shrunk.file;
          name = shrunk.name;
          contentType = shrunk.contentType;
        }
      } catch (e) {
        dropTemp(tempId);
        return toast(friendlyUploadError(e, body.size), "error");
      }
    }

    if (await scan) {
      dropTemp(tempId);
      return;
    }
    // Shield / YouTube CID on the (possibly compressed) payload — cheaper on phones
    if (/^(audio|video)\//.test(contentType) || /\.(mp3|wav|m4a|aac|ogg|mp4|mov|webm|mkv)$/i.test(name)) {
      const { shieldGate } = await import("./shield");
      if (await shieldGate(body, "chat")) {
        dropTemp(tempId);
        return;
      }
      const { youtubeCidGate } = await import("./audio");
      if (await youtubeCidGate(body, "chat")) {
        dropTemp(tempId);
        return;
      }
    }

    const path = `${convId}/${crypto.randomUUID()}-${name}`;
    try {
      const { xhrStorageUpload, resumableStorageUpload } = await import("./storageUpload");
      const resumable = useResumableUpload(body.size);
      const send = resumable ? resumableStorageUpload : xhrStorageUpload;
      const attempt = () =>
        send({
          bucket: "attachments",
          path,
          blob: body,
          contentType,
          timeoutMs: resumable ? 30 * 60 * 1000 : 5 * 60 * 1000,
        });
      // Smart retry (1.31.0): transient network/5xx upload failures get
      // two backoff retries; permanent refusals fail straight away.
      // Resumable uploads manage their own resume, so they run once.
      if (resumable) await attempt();
      else {
        const { withRetry } = await import("./netCore");
        await withRetry(attempt, { retries: 2 });
      }
    } catch (e) {
      dropTemp(tempId);
      return toast(friendlyUploadError(e, body.size), "error");
    }
    attachment.attachment_name = name;
    attachment.attachment_type = contentType;
    const localUrl = attachment.attachment_url;
    attachment.attachment_url = storageRef("attachments", path);
    if (localUrl) primeSignedUrl(attachment.attachment_url, localUrl);
  }

  const out = await (await import("./e2ee")).prepareOutgoing(convId, me, text);
  if (!out) {
    dropTemp(tempId);
    return;
  }
  if (out.encrypted && out.content.length > msgLimit(tier)) {
    dropTemp(tempId);
    return toast("Encrypted messages take extra space — this one is too long, please split it.", "error");
  }
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: convId,
      author_id: me,
      content: out.content,
      reply_to_id: replyTo?.id ?? null,
      ...attachment,
      ...(effect ? { effect } : {}),
      ...(mode === "hidden" ? { hidden: true } : mode === "spoiler" ? { spoiler: true } : {}),
    })
    .select()
    .single();
  if (error) {
    dropTemp(tempId);
    return toast(errorText(error), "error");
  }
  const real = (out.encrypted ? { ...(data as Message), content: text, e2ee: "ok" as const } : (data as Message));
  useChat.setState((s) => {
    const already = s.messages.some((m) => m.id === real.id);
    return {
      messages: already ? s.messages.filter((m) => m.id !== tempId) : s.messages.map((m) => (m.id === tempId ? real : m)),
    };
  });
  bumpChatList(real);
  const shown = useChat.getState();
  if (shown.conversationId === convId) rememberMessages(convId, shown.messages, shown.hasMore);
  return real;
}

function dropTemp(tempId: string) {
  useChat.setState((s) => ({ messages: s.messages.filter((m) => m.id !== tempId) }));
}

/** Content prefix used for Telegram-style forwards (schema-free). */
export const FORWARDED_PREFIX = "↪ Forwarded from ";

export function isForwardedContent(content: string) {
  return content.startsWith(FORWARDED_PREFIX);
}

/** Parse attribution line from a forwarded message body. */
export function parseForwarded(content: string): { from: string; body: string } | null {
  if (!isForwardedContent(content)) return null;
  const nl = content.indexOf("\n");
  const header = (nl === -1 ? content : content.slice(0, nl)).slice(FORWARDED_PREFIX.length).replace(/:$/, "").trim();
  const body = nl === -1 ? "" : content.slice(nl + 1);
  return { from: header || "Unknown", body };
}

/**
 * Forward a message into another DM/group chat.
 * Uses a content attribution prefix (no schema change). Attachments stay private to their
 * original conversation folder, so media is summarized in text rather than re-linked.
 */
export async function forwardMessage(targetConvId: string, message: Message) {
  const me = get().userId;
  if (!me || message.deleted_at || message.pending) return false;

  const author = get().profiles[message.author_id];
  const handle = message.bot_name
    ? message.bot_name
    : author?.username
      ? `@${author.username}`
      : author?.display_name || "Unknown";

  let body = (message.content ?? "").trim();
  // Avoid nesting multiple forward headers when re-forwarding
  const parsed = parseForwarded(body);
  if (parsed) body = parsed.body.trim();

  if (message.attachment_url) {
    const media =
      message.attachment_type?.startsWith("image/")
        ? "photo"
        : message.attachment_type?.startsWith("video/")
          ? "video"
          : message.attachment_type?.startsWith("audio/") && message.attachment_name?.startsWith("voice-")
            ? "voice message"
            : message.attachment_name || "attachment";
    const note = `📎 Original had media: ${media}`;
    body = body ? `${body}\n\n${note}` : note;
  }

  if (!body) return false;

  const content = `${FORWARDED_PREFIX}${handle}:\n${body}`;
  const tempId = `temp-${crypto.randomUUID()}`;
  const optimistic: Message = {
    id: tempId,
    conversation_id: targetConvId,
    author_id: me,
    content,
    reply_to_id: null,
    attachment_url: null,
    attachment_name: null,
    attachment_type: null,
    edited_at: null,
    deleted_at: null,
    created_at: new Date().toISOString(),
    effect: null,
    pending: true,
  };
  useChat.setState((s) => (s.conversationId === targetConvId ? { messages: [...s.messages, optimistic] } : s));
  void import("./sounds").then(({ sfx }) => sfx.send());

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: targetConvId,
      author_id: me,
      content,
      reply_to_id: null,
    })
    .select()
    .single();
  if (error) {
    dropTemp(tempId);
    toast(errorText(error), "error");
    return false;
  }
  const real = data as Message;
  useChat.setState((s) => {
    if (s.conversationId !== targetConvId) return s;
    const already = s.messages.some((m) => m.id === real.id);
    return {
      messages: already ? s.messages.filter((m) => m.id !== tempId) : s.messages.map((m) => (m.id === tempId ? real : m)),
    };
  });
  bumpChatList(real);
  toast("Message forwarded", "success");
  return true;
}

export async function editMessage(id: string, content: string) {
  const text = content.trim();
  if (!text) return;
  const tier = myTier();
  if (text.length > msgLimit(tier)) {
    if (tier < NEED.longMessages && text.length <= msgLimit(NEED.longMessages)) gate(NEED.longMessages, `Messages over ${MSG_LIMIT_FREE.toLocaleString()} characters`);
    else toast(`Messages can be up to ${msgLimit(tier).toLocaleString()} characters.`, "error");
    return;
  }
  const prev = useChat.getState().messages.find((m) => m.id === id);
  if (prev?.e2ee === "locked") return toast("Unlock encryption on this device before editing this message.", "error");
  let wire = text;
  if (prev?.e2ee === "ok") {
    const { encryptText } = await import("./e2ee");
    const w = await encryptText(prev.conversation_id, prev.author_id, text).catch(() => null);
    if (!w) return toast("Couldn't encrypt the edit — not saved.", "error");
    if (w.length > msgLimit(tier)) return toast("Encrypted messages take extra space — this edit is too long.", "error");
    wire = w;
  }
  const prevText = prev?.content ?? text;
  const prevEdited = prev?.edited_at ?? null;
  useChat.setState((s) => ({
    messages: s.messages.map((m) => (m.id === id ? { ...m, content: text, edited_at: new Date().toISOString() } : m)),
    editingId: null,
  }));
  const { error } = await supabase.from("messages").update({ content: wire, edited_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    const back = restoreContent(prevText, true);
    if (back != null) {
      useChat.setState((s) => ({
        messages: s.messages.map((m) => (m.id === id ? { ...m, content: back, edited_at: prevEdited } : m)),
      }));
    }
    toast(errorText(error), "error");
  }
}

export async function deleteMessage(id: string) {
  const prev = useChat.getState().messages.find((m) => m.id === id)?.deleted_at ?? null;
  const me = get().userId;
  const myRole = me ? useApp.getState().profiles[me]?.site_role : undefined;
  const staff = ["owner", "admin", "moderator"].includes(myRole ?? "");
  useChat.setState((s) => ({
    messages: s.messages.map((m) => (m.id === id ? { ...m, deleted_at: new Date().toISOString(), ...(staff && m.author_id !== me ? { deleted_by: me, deleted_by_role: myRole } : {}) } : m)),
  }));
  // RPC lets moderators remove other people's messages too (and logs it)
  const { error } = await supabase.rpc("mod_delete_message", { p_id: id });
  if (error) {
    useChat.setState((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, deleted_at: prev } : m)) }));
    toast(errorText(error), "error");
  }
}

/** Permanently remove a "Message deleted" tombstone (admin/owner/founder, server-enforced). */
export async function purgeDeletedMessage(id: string) {
  const prev = useChat.getState().messages;
  const target = prev.find((m) => m.id === id);
  if (!target?.deleted_at) return;
  useChat.setState((s) => ({ messages: s.messages.filter((m) => m.id !== id) }));
  const { error } = await supabase.rpc("purge_deleted_message", { p_id: id });
  if (error) {
    useChat.setState({ messages: prev });
    toast(
      /purge_deleted_message|function|schema cache/i.test(error.message)
        ? "Removing deleted messages needs the latest database update — ask Martin to apply the migration."
        : errorText(error),
      "error",
    );
  } else {
    toast("Deleted message removed", "success");
  }
}

export async function toggleReaction(msg: Message, emoji: string) {
  const me = get().userId;
  if (!me) return;
  const mine = (useChat.getState().reactions[msg.id] ?? []).some((r) => reactionSame(r, { user_id: me, emoji }));
  if (mine) {
    removeReactionLocal({ message_id: msg.id, user_id: me, emoji });
    const { error } = await supabase.from("message_reactions").delete().match({ message_id: msg.id, user_id: me, emoji });
    if (error) {
      addReactionLocal({ message_id: msg.id, user_id: me, emoji, conversation_id: msg.conversation_id });
      toast(errorText(error), "error");
    }
  } else {
    addReactionLocal({ message_id: msg.id, user_id: me, emoji, conversation_id: msg.conversation_id });
    const { error } = await supabase
      .from("message_reactions")
      .insert({ message_id: msg.id, user_id: me, emoji, conversation_id: msg.conversation_id });
    if (error && !error.message.includes("duplicate")) {
      removeReactionLocal({ message_id: msg.id, user_id: me, emoji });
      toast(errorText(error), "error");
    }
  }
}

export function addReactionLocal(r: Reaction) {
  useChat.setState((s) => {
    const list = s.reactions[r.message_id] ?? [];
    if (list.some((x) => x.user_id === r.user_id && x.emoji === r.emoji)) return s;
    return { reactions: { ...s.reactions, [r.message_id]: [...list, r] } };
  });
}

export function removeReactionLocal(r: Pick<Reaction, "message_id" | "user_id" | "emoji">) {
  useChat.setState((s) => {
    const list = s.reactions[r.message_id];
    if (!list) return s;
    return {
      reactions: { ...s.reactions, [r.message_id]: list.filter((x) => !(x.user_id === r.user_id && x.emoji === r.emoji)) },
    };
  });
}

/** Update Telegram-style list preview without a round-trip */
export function bumpChatList(m: Message) {
  set((s) => {
    const idx = s.chatList.findIndex((c) => c.id === m.conversation_id);
    if (idx === -1) return s;
    const item: ChatListItem = {
      ...s.chatList[idx],
      last_message: previewLine(m, canSeeDeletedTombstone(get().userId ? get().profiles[get().userId!]?.site_role : undefined)),
      last_author_id: m.author_id,
      last_message_at: m.created_at,
    };
    const rest = s.chatList.filter((_, i) => i !== idx);
    return { chatList: [item, ...rest] };
  });
}
