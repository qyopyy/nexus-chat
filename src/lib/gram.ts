"use client";

// NexusGram — photo posts, Shorts, 24 h / 48 h stories, follows. Media lives in the public "gram" bucket.

import { create } from "zustand";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { loadProfiles } from "./data";
import { compressImage, compressVideo } from "./compressMedia";
import { genrePinLimit, isBoosted } from "./privileges";
import {
  ago as agoCore,
  captionHasHashtag,
  extractHashtags as extractHashtagsCore,
  feedRequestBefore,
  fmt as fmtCore,
  insertGrantBlocked,
  isMemoryOnLocalDay,
  mediaKind as mediaKindCore,
} from "./gramCore";

export { captionHasHashtag, coverPath, feedPageDone, feedRequestBefore, mergeUniqueById, oldestCreatedAt, shareLink } from "./gramCore";
export const extractHashtags = extractHashtagsCore;
export const mediaKind = mediaKindCore;
export const fmt = fmtCore;
export const ago = agoCore;

export type Media = {
  path: string;
  type: "image" | "video";
  w?: number;
  h?: number;
  dur?: number;
  poster?: string | null;
  /** client compression generation — 2 = hq 60fps pipeline */
  v?: number;
  fps?: number;
  /** accessibility / SEO alt text */
  alt?: string | null;
};
export type GramMood = "chill" | "hype" | "focus" | "night" | "soft" | "fire" | "dream";
export const GRAM_MOODS: { id: GramMood; label: string; hue: string }[] = [
  { id: "chill", label: "Chill", hue: "#6ec8ff" },
  { id: "hype", label: "Hype", hue: "#ff5c8a" },
  { id: "focus", label: "Focus", hue: "#9fb3ff" },
  { id: "night", label: "Night", hue: "#7a6cff" },
  { id: "soft", label: "Soft", hue: "#ffb4d9" },
  { id: "fire", label: "Fire", hue: "#ff8a3d" },
  { id: "dream", label: "Dream", hue: "#c9b8ff" },
];

/** Music genres / styles for NexusGram discovery + hashtag optimization */
export type GramGenre =
  | "hiphop"
  | "trap"
  | "electronic"
  | "pop"
  | "phonk"
  | "rnb"
  | "drill"
  | "rock"
  | "indie"
  | "latin"
  | "afrobeats"
  | "lofi"
  | "metal"
  | "jazz"
  | "country"
  | "house"
  | "techno"
  | "ambient";

export const GRAM_GENRES: { id: GramGenre; label: string; tag: string; hue: string; aliases: string[] }[] = [
  { id: "hiphop", label: "Hip-Hop/Rap", tag: "hiphop", hue: "#ff6b8a", aliases: ["hiphop", "hip-hop", "hip_hop", "rap", "rapmusic", "boom_bap", "boombap"] },
  { id: "trap", label: "Trap", tag: "trap", hue: "#9b5cff", aliases: ["trap", "trapmusic", "atlanta_trap"] },
  { id: "electronic", label: "Electronic", tag: "electronic", hue: "#00d4ff", aliases: ["electronic", "edm", "dance", "electro"] },
  { id: "pop", label: "Pop", tag: "pop", hue: "#ff4d9e", aliases: ["pop", "popmusic", "synthpop"] },
  { id: "phonk", label: "Phonk", tag: "phonk", hue: "#7cff4d", aliases: ["phonk", "driftphonk", "drift_phonk", "brazilianphonk"] },
  { id: "rnb", label: "R&B", tag: "rnb", hue: "#ff8ec8", aliases: ["rnb", "r_and_b", "randb", "soul"] },
  { id: "drill", label: "Drill", tag: "drill", hue: "#ff3d3d", aliases: ["drill", "ukdrill", "chicagodrill"] },
  { id: "rock", label: "Rock", tag: "rock", hue: "#ff9a3d", aliases: ["rock", "altrock", "punk"] },
  { id: "indie", label: "Indie", tag: "indie", hue: "#6ee7b7", aliases: ["indie", "indiemusic", "bedroompop"] },
  { id: "latin", label: "Latin", tag: "latin", hue: "#fbbf24", aliases: ["latin", "reggaeton", "latinmusic", "salsa"] },
  { id: "afrobeats", label: "Afrobeats", tag: "afrobeats", hue: "#34d399", aliases: ["afrobeats", "afrobeat", "amapiano"] },
  { id: "lofi", label: "Lo-fi", tag: "lofi", hue: "#a78bfa", aliases: ["lofi", "lo_fi", "lofihop", "chillhop"] },
  { id: "metal", label: "Metal", tag: "metal", hue: "#94a3b8", aliases: ["metal", "heavymetal", "metalcore"] },
  { id: "jazz", label: "Jazz", tag: "jazz", hue: "#fcd34d", aliases: ["jazz", "smoothjazz", "bebop"] },
  { id: "country", label: "Country", tag: "country", hue: "#d97706", aliases: ["country", "countrymusic", "americana"] },
  { id: "house", label: "House", tag: "house", hue: "#38bdf8", aliases: ["house", "deephouse", "techhouse"] },
  { id: "techno", label: "Techno", tag: "techno", hue: "#818cf8", aliases: ["techno", "hardtechno"] },
  { id: "ambient", label: "Ambient", tag: "ambient", hue: "#67e8f9", aliases: ["ambient", "downtempo", "soundscape"] },
];

const GENRE_PREF_KEY = "nexus:gram:genrePrefs";

export function getGenrePrefs(): GramGenre[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(GENRE_PREF_KEY);
    if (!raw) return [];
    const ids = JSON.parse(raw) as string[];
    const known = new Set(GRAM_GENRES.map((g) => g.id));
    return ids.filter((id): id is GramGenre => known.has(id as GramGenre));
  } catch {
    return [];
  }
}

export function setGenrePrefs(prefs: GramGenre[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(GENRE_PREF_KEY, JSON.stringify([...new Set(prefs)].slice(0, genrePinLimit())));
}

export function toggleGenrePref(genre: GramGenre) {
  const cur = getGenrePrefs();
  const limit = genrePinLimit();
  const next = cur.includes(genre) ? cur.filter((g) => g !== genre) : [...cur, genre].slice(0, limit);
  setGenrePrefs(next);
  return next;
}

export function detectGenreFromText(text: string): GramGenre | null {
  const tags = extractHashtags(text);
  const blob = `${tags.join(" ")} ${text}`.toLowerCase().replace(/[^a-z0-9_\s-]/g, " ");
  for (const g of GRAM_GENRES) {
    if (tags.includes(g.tag) || tags.includes(g.id)) return g.id;
    if (g.aliases.some((a) => tags.includes(a) || blob.includes(` ${a} `) || blob.startsWith(`${a} `) || blob.endsWith(` ${a}`))) return g.id;
  }
  return null;
}

export function resolvePostGenre(p: Pick<Post, "genre" | "caption">): GramGenre | null {
  if (p.genre && GRAM_GENRES.some((g) => g.id === p.genre)) return p.genre;
  return detectGenreFromText(p.caption || "");
}

/** Rank posts by engagement × recency × genre affinity (client-side algorithm). */
export function scorePost(p: Post, prefs: GramGenre[] = getGenrePrefs()): number {
  const ageH = Math.max(0, (Date.now() - new Date(p.created_at).getTime()) / 3_600_000);
  const engagement = p.like_count * 3 + p.comment_count * 5 + p.view_count * 0.12;
  const recency = Math.exp(-ageH / 42);
  const genre = resolvePostGenre(p);
  const genreBoost = genre && prefs.includes(genre) ? 1.65 : genre ? 1.1 : 1;
  const shortBoost = p.kind === "short" ? 1.06 : 1;
  const vipBoost = isBoosted(p.id) ? 2.2 : 1;
  return (1 + engagement) * recency * genreBoost * shortBoost * vipBoost;
}

export function rankPosts(rows: Post[], prefs?: GramGenre[]): Post[] {
  const p = prefs ?? getGenrePrefs();
  return [...rows].sort((a, b) => scorePost(b, p) - scorePost(a, p));
}

export function ensureGenreHashtag(caption: string, genre: GramGenre | null | undefined): string {
  if (!genre) return caption.trim().slice(0, 2200);
  const g = GRAM_GENRES.find((x) => x.id === genre);
  if (!g) return caption.trim().slice(0, 2200);
  const tags = extractHashtags(caption);
  if (tags.includes(g.tag) || g.aliases.some((a) => tags.includes(a))) return caption.trim().slice(0, 2200);
  const base = caption.trim();
  const next = base ? `${base} #${g.tag}` : `#${g.tag}`;
  return next.slice(0, 2200);
}

export type Post = {
  id: string;
  author_id: string;
  kind: "post" | "short";
  media: Media[];
  caption: string;
  like_count: number;
  comment_count: number;
  view_count: number;
  created_at: string;
  liked?: boolean;
  following?: boolean;
  saved?: boolean;
  mood?: GramMood | null;
  remix_of?: string | null;
  genre?: GramGenre | null;
};
export type Story = { id: string; author_id: string; media: Media; caption: string; duration_h: 24 | 48; expires_at: string; like_count: number; view_count: number; created_at: string; audience?: "public" | "close" };
export type TrayItem = { author_id: string; latest: string; count: number; unseen: number; close?: boolean };
export type GramProfile = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  banner_url: string | null;
  banner_color: string | null;
  bio: string | null;
  verified: boolean;
  role: string;
  followers: number;
  following: number;
  posts: number;
  likes: number;
  is_following: boolean;
  follows_you: boolean;
  grid: { id: string; kind: "post" | "short"; cover: Media; count: number; like_count: number; comment_count: number; view_count: number; created_at: string }[];
  stories: { id: string; media: Media; caption: string; created_at: string; expires_at: string; like_count: number }[];
};
export type Comment = { id: number; post_id: string; author_id: string; body: string; created_at: string; parent_id?: number | null };

export type GramRoute =
  | { view: "home" }
  | { view: "shorts"; start?: string }
  | { view: "profile"; username: string }
  | { view: "post"; id: string }
  | { view: "explore"; tag?: string; mood?: GramMood; genre?: GramGenre }
  | { view: "saved" }
  | { view: "insights" }
  | { view: "memories" }
  | { view: "admin" }
  | { view: "activity" };

export const useGram = create<{
  stack: GramRoute[];
  story: { authors: string[]; index: number } | null;
  create: null | "post" | "short" | "story";
  remixOf: string | null;
  trayEpoch: number;
}>(() => ({
  stack: [{ view: "home" }],
  story: null,
  create: null,
  remixOf: null,
  trayEpoch: 0,
}));
export const gramGo = (r: GramRoute) => useGram.setState((s) => ({ stack: [...s.stack, r] }));
export const gramBack = () => useGram.setState((s) => ({ stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack }));
export const gramHome = (r: GramRoute = { view: "home" }) => useGram.setState({ stack: [r] });
export const bumpStoryTray = () => useGram.setState((s) => ({ trayEpoch: s.trayEpoch + 1 }));
/** open NexusGram (desktop hub or phone tab) at a route */
export function openGram(r?: GramRoute) {
  if (r) gramHome(r);
  const mobile = typeof window !== "undefined" && window.innerWidth < 768;
  useApp.setState(mobile ? { mobileTab: "gram", mobileSidebar: true } : { hub: "gram" });
}

export const mediaUrl = (path?: string | null) => (path ? (/^https?:/.test(path) ? path : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/gram/${path.split("/").map(encodeURIComponent).join("/")}`) : "");
export const publicProfileUrl = (username: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/u/${username}`;
/** Public shareable content link — /n/<id> works for posts and stories */
export const publicContentUrl = (id: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/n/${id}`;
export const appContentUrl = (id: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/n/${id}`;
/** Legacy aliases — /g and /gram/p still work */
export const publicPostUrl = (id: string) => publicContentUrl(id);
export const appPostUrl = (id: string) => `${typeof window !== "undefined" ? window.location.origin : "https://nexusproject.cc"}/gram/c/${id}`;
const me = () => {
  const id = useApp.getState().userId;
  if (!id) throw new Error("Sign in to use NexusGram");
  return id;
};
function mimeFor(file: File, kind: "video" | "image") {
  if (file.type) return file.type;
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (kind === "video") {
    if (ext === "mov") return "video/quicktime";
    if (ext === "webm") return "video/webm";
    if (ext === "m4v") return "video/x-m4v";
    return "video/mp4";
  }
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "webp") return "image/webp";
  if (ext === "heic" || ext === "heif") return "image/heic";
  return "image/jpeg";
}

// ------------------------------------------------------------------ media upload
/** XHR upload — fetch-based supabase.storage.upload hangs after CORS OPTIONS on iOS for large .mov/.mp4 */
async function put(blob: Blob, ext: string, type: string, onProgress?: (p: number) => void) {
  const path = `${me()}/${crypto.randomUUID()}.${ext}`;
  const { xhrStorageUpload } = await import("./storageUpload");
  await xhrStorageUpload({
    bucket: "gram",
    path,
    blob,
    contentType: type || "application/octet-stream",
    timeoutMs: 5 * 60 * 1000,
    onProgress,
  });
  return path;
}
export async function uploadMedia(file: File, onStep?: (s: string) => void): Promise<Media> {
  const { scanUpload } = await import("./malwareGuard");
  const scan = await scanUpload(file, { fileName: file.name, context: "media" });
  if (!scan.ok) throw new Error(scan.reason);
  const kind = mediaKind(file);
  if (kind === "video") {
    if (file.size > 1024 * 1024 * 1024) throw new Error("Videos can be up to 1 GB");
    onStep?.("Checking for protected music…");
    const { shieldCheck, shieldProScan } = await import("./shield");
    const hit = (await shieldCheck(file, "short")) ?? (await shieldCheck(file, "video"));
    if (hit) throw new Error(`🛡️ Blocked by Nexus Shield: “${hit.title}”${hit.artist ? ` by ${hit.artist}` : ""} is protected and can't be used in a video, short, or story.`);
    const scanned = await shieldProScan(file, "video");
    if (scanned) throw new Error(scanned);
    // Re-encode HEVC/.mov (and large clips) so stories/posts play on every device
    const progress = (label: string, ratio?: number) => {
      if (ratio == null) onStep?.(label);
      else onStep?.(`${label} ${Math.round(ratio * 100)}%`);
    };
    let compressed;
    try {
      compressed = await compressVideo(file, { maxEdge: 1920, maxFps: 60, onProgress: progress });
    } catch {
      onStep?.("Compression failed — uploading original…");
      const ext = (file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
      compressed = {
        blob: file as Blob,
        w: 720,
        h: 1280,
        dur: 0,
        fps: 30,
        mime: mimeFor(file, "video"),
        ext,
        poster: null as Blob | null,
        skipped: true,
      };
    }
    onStep?.("Uploading video…");
    const path = await put(compressed.blob, compressed.ext, compressed.mime || "video/mp4", (p) => onStep?.(`Uploading video… ${Math.round(p * 100)}%`));
    let poster: string | null = null;
    if (compressed.poster) {
      onStep?.("Uploading cover…");
      poster = await put(compressed.poster, "jpg", "image/jpeg").catch(() => null);
    }
    return {
      path,
      type: "video",
      w: compressed.w,
      h: compressed.h,
      dur: Math.round(compressed.dur * 10) / 10,
      poster,
      v: compressed.skipped ? 1 : 2,
      fps: compressed.fps,
    };
  }
  if (kind !== "image") throw new Error("Pick a photo or a video");
  onStep?.("Compressing photo…");
  const { blob, w, h } = await compressImage(file, 1600, 0.9);
  if ((blob === file || blob.size === 0) && /heic|heif/i.test(file.type || file.name)) {
    throw new Error("This HEIC photo can't be used here — export it as JPEG first");
  }
  onStep?.("Uploading photo…");
  const path = await put(blob, blob.type === "image/png" ? "png" : "jpg", blob.type || "image/jpeg", (p) => onStep?.(`Uploading photo… ${Math.round(p * 100)}%`));
  return { path, type: "image", w, h, v: 2 };
}

// ------------------------------------------------------------------ posts
export async function createPost(
  kind: "post" | "short",
  media: Media[],
  caption: string,
  opts?: { mood?: GramMood | null; remixOf?: string | null; alt?: string | null; genre?: GramGenre | null },
) {
  const mediaOut = media.map((m, i) => (i === 0 && opts?.alt ? { ...m, alt: opts.alt.slice(0, 200) } : m));
  const genre = opts?.genre ?? detectGenreFromText(caption);
  const captionOut = ensureGenreHashtag(caption, genre);
  const row: Record<string, unknown> = {
    author_id: me(),
    kind,
    media: mediaOut,
    caption: captionOut,
  };
  if (opts?.mood) row.mood = opts.mood;
  if (opts?.remixOf) row.remix_of = opts.remixOf;
  if (genre) row.genre = genre;
  let { data, error } = await supabase.from("gram_posts").insert(row).select().single();
  // mood/remix/genre columns may not be migrated yet — retry without them
  if (error && (opts?.mood || opts?.remixOf || genre) && insertGrantBlocked(error.message + ((error as { details?: string }).details ?? ""))) {
    delete row.mood;
    delete row.remix_of;
    delete row.genre;
    ({ data, error } = await supabase.from("gram_posts").insert(row).select().single());
  }
  if (error) throw new Error(errorText(error));
  if (genre) {
    const prefs = getGenrePrefs();
    if (!prefs.includes(genre)) setGenrePrefs([...prefs, genre].slice(0, genrePinLimit()));
  }
  return data as Post;
}

export async function postsByTag(tag: string, before?: string | null) {
  const clean = tag.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
  if (!clean) return [] as Post[];
  let q = supabase.from("gram_posts").select("*").ilike("caption", `%#${clean}%`).order("created_at", { ascending: false }).limit(30);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  const rows = ((data ?? []) as Post[]).filter((p) => captionHasHashtag(p.caption, clean));
  const { withoutHiddenPosts } = await import("./gramSocial");
  return withoutHiddenPosts(await hydratePosts(rows));
}

export async function postsByMood(mood: GramMood, before?: string | null) {
  let q = supabase.from("gram_posts").select("*").eq("mood", mood).order("created_at", { ascending: false }).limit(30);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  const { withoutHiddenPosts } = await import("./gramSocial");
  return withoutHiddenPosts(await hydratePosts((data ?? []) as Post[]));
}

export async function postsByGenre(genre: GramGenre, before?: string | null) {
  const g = GRAM_GENRES.find((x) => x.id === genre);
  if (!g) return [] as Post[];
  let q = supabase.from("gram_posts").select("*").eq("genre", genre).order("created_at", { ascending: false }).limit(40);
  if (before) q = q.lt("created_at", before);
  let { data, error } = await q;
  // column missing or empty — fall back to hashtag / alias caption match
  if (error || !(data ?? []).length) {
    const tags = [g.tag, ...g.aliases.slice(0, 4)];
    const or = tags.map((t) => `caption.ilike.%#${t}%`).join(",");
    let hq = supabase.from("gram_posts").select("*").or(or).order("created_at", { ascending: false }).limit(40);
    if (before) hq = hq.lt("created_at", before);
    const res = await hq;
    if (!error) error = res.error;
    data = res.data ?? data;
  }
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  const { withoutHiddenPosts } = await import("./gramSocial");
  return withoutHiddenPosts(await hydratePosts(rankPosts((data ?? []) as Post[], [genre])));
}

export async function myCreatorInsights() {
  const uid = me();
  const { data: posts } = await supabase
    .from("gram_posts")
    .select("id, author_id, kind, caption, like_count, comment_count, view_count, created_at, media, mood")
    .eq("author_id", uid)
    .order("created_at", { ascending: false })
    .limit(80);
  const rows = (posts ?? []) as Pick<Post, "id" | "author_id" | "kind" | "caption" | "like_count" | "comment_count" | "view_count" | "created_at" | "media" | "mood">[];
  const ids = rows.map((r) => r.id);
  let saves = 0;
  if (ids.length) {
    const { count } = await supabase.from("gram_saves").select("post_id", { count: "exact", head: true }).in("post_id", ids);
    saves = count ?? 0;
  }
  const totals = rows.reduce(
    (a, p) => {
      a.likes += p.like_count;
      a.comments += p.comment_count;
      a.views += p.view_count;
      return a;
    },
    { likes: 0, comments: 0, views: 0 },
  );
  const top = [...rows].sort((a, b) => b.like_count + b.view_count * 0.2 - (a.like_count + a.view_count * 0.2)).slice(0, 8);
  return { posts: rows, totals, top, saves };
}

export async function memoryLane() {
  const uid = me();
  const now = new Date();
  const { data, error } = await supabase.from("gram_posts").select("*").eq("author_id", uid).order("created_at", { ascending: false }).limit(250);
  if (error) {
    toast(errorText(error), "error");
    return [] as Post[];
  }
  return hydratePosts(((data ?? []) as Post[]).filter((p) => isMemoryOnLocalDay(p.created_at, now)));
}

async function hydratePosts(rows: Post[]): Promise<Post[]> {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const uid = useApp.getState().userId;
  const extraP = supabase.from("gram_posts").select("id, mood, genre, remix_of").in("id", ids);
  const savesP = uid ? supabase.from("gram_saves").select("post_id").eq("user_id", uid).in("post_id", ids) : Promise.resolve({ data: [] as { post_id: string }[] });
  const likesP = uid ? supabase.from("gram_likes").select("post_id").eq("user_id", uid).in("post_id", ids) : Promise.resolve({ data: [] as { post_id: string }[] });
  const [extra, saves, likes] = await Promise.all([extraP, savesP, likesP]);
  const extraMap = new Map((extra.data ?? []).map((r) => [r.id as string, r as { mood?: Post["mood"]; genre?: Post["genre"]; remix_of?: string | null }]));
  const saved = new Set((saves.data ?? []).map((r) => r.post_id as string));
  const liked = new Set((likes.data ?? []).map((r) => r.post_id as string));
  const hydrated = rows.map((p) => {
    const more = extraMap.get(p.id);
    return {
      ...p,
      mood: p.mood ?? more?.mood ?? null,
      genre: p.genre ?? more?.genre ?? null,
      remix_of: p.remix_of ?? more?.remix_of ?? null,
      saved: p.saved ?? saved.has(p.id),
      liked: p.liked ?? liked.has(p.id),
    };
  });
  void loadProfiles([...new Set(hydrated.map((r) => r.author_id))]);
  return hydrated;
}

export async function feed(scope: "following" | "discover", kind: "post" | "short" | null, before?: string | null) {
  const limit = scope === "discover" ? 24 : 15;
  const { data, error } = await supabase.rpc("gram_feed", {
    p_scope: scope,
    p_kind: kind,
    p_before: feedRequestBefore(scope, before),
    p_limit: limit,
  });
  if (error) {
    toast(errorText(error), "error");
    throw new Error(errorText(error));
  }
  let rows = (data ?? []) as Post[];
  // Discover: re-rank the newest page by music genre affinity + engagement
  if (scope === "discover") rows = rankPosts(rows);
  const { withoutHiddenPosts } = await import("./gramSocial");
  return withoutHiddenPosts(await hydratePosts(rows));
}
export async function getPost(id: string) {
  const { data } = await supabase.from("gram_posts").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const [hydrated] = await hydratePosts([data as Post]);
  return hydrated ?? null;
}
export async function removePost(id: string) {
  const { error } = await supabase.from("gram_posts").delete().eq("id", id);
  if (error) toast(errorText(error), "error");
  return !error;
}
export async function setLike(id: string, on: boolean) {
  const q = on ? supabase.from("gram_likes").insert({ post_id: id, user_id: me() }) : supabase.from("gram_likes").delete().eq("post_id", id).eq("user_id", me());
  const { error } = await q;
  if (error && !/duplicate/i.test(error.message)) {
    toast(errorText(error), "error");
    return false;
  }
  return true;
}
export const countView = (id: string) => void supabase.rpc("gram_view", { p_post: id });

export async function comments(postId: string) {
  const { data } = await supabase.from("gram_comments").select("*").eq("post_id", postId).order("created_at").limit(300);
  const rows = (data ?? []) as Comment[];
  void loadProfiles([...new Set(rows.map((r) => r.author_id))]);
  return rows;
}
export async function addComment(postId: string, body: string, parentId?: number | null) {
  const row: { post_id: string; author_id: string; body: string; parent_id?: number } = { post_id: postId, author_id: me(), body: body.trim().slice(0, 1000) };
  if (parentId) row.parent_id = parentId;
  const { data, error } = await supabase.from("gram_comments").insert(row).select().single();
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  return data as Comment;
}
export async function removeComment(id: number) {
  const { error } = await supabase.from("gram_comments").delete().eq("id", id);
  if (error) toast(errorText(error), "error");
  return !error;
}

// ------------------------------------------------------------------ follows & profiles
export async function profile(username: string) {
  const { data, error } = await supabase.rpc("gram_profile", { p_username: username });
  if (error) toast(errorText(error), "error");
  return (data ?? null) as GramProfile | null;
}
export async function setFollow(userId: string, on: boolean) {
  const q = on ? supabase.from("gram_follows").insert({ follower_id: me(), followee_id: userId }) : supabase.from("gram_follows").delete().eq("follower_id", me()).eq("followee_id", userId);
  const { error } = await q;
  if (error && !/duplicate/i.test(error.message)) {
    toast(errorText(error), "error");
    return false;
  }
  return true;
}
export async function followList(userId: string, which: "followers" | "following") {
  const col = which === "followers" ? "followee_id" : "follower_id";
  const other = which === "followers" ? "follower_id" : "followee_id";
  const { data } = await supabase.from("gram_follows").select(`${other}, created_at`).eq(col, userId).order("created_at", { ascending: false }).limit(500);
  const ids = (data ?? []).map((r) => (r as Record<string, string>)[other]);
  await loadProfiles(ids);
  return ids;
}
export async function changeUsername(name: string) {
  // word-filter coverage for username changes (same list/rule as messages)
  const { loadBlockedWords, findBlockedWord, BLOCKED_WORD_MESSAGE } = await import("./contentFilter");
  if (findBlockedWord(name, await loadBlockedWords())) throw new Error(BLOCKED_WORD_MESSAGE);
  const { data, error } = await supabase.rpc("change_username", { p_username: name });
  if (error) throw new Error(errorText(error));
  const u = data as string;
  const id = useApp.getState().userId!;
  useApp.setState((s) => ({ profiles: { ...s.profiles, [id]: { ...s.profiles[id], username: u } } }));
  return u;
}

// ------------------------------------------------------------------ stories
export async function createStory(media: Media, caption: string, hours: 24 | 48, audience: "public" | "close" = "public") {
  const base = { author_id: me(), media, caption: caption.trim().slice(0, 200), duration_h: hours };
  // The audience column arrives with the 1.52.0 migration; before it lands,
  // a close-friends story would fail to insert — fall back to a public one
  // rather than losing the post, and say so.
  const first = await supabase.from("gram_stories").insert({ ...base, audience }).select().single();
  if (first.error && audience === "close") {
    const retry = await supabase.from("gram_stories").insert(base).select().single();
    if (retry.error) throw new Error(errorText(retry.error));
    bumpStoryTray();
    return { ...(retry.data as Story), audience: "public" as const, closeFallback: true };
  }
  if (first.error) throw new Error(errorText(first.error));
  bumpStoryTray();
  return first.data as Story;
}
export async function storyTray() {
  const { data } = await supabase.rpc("gram_story_tray");
  const rows = (data ?? []) as TrayItem[];
  void loadProfiles(rows.map((r) => r.author_id));
  return rows;
}
export async function storiesOf(authorId: string) {
  const { data } = await supabase.from("gram_stories").select("*").eq("author_id", authorId).gt("expires_at", new Date().toISOString()).order("created_at");
  return (data ?? []) as Story[];
}
export async function myStoryState(ids: string[]) {
  if (!ids.length) return { seen: new Set<string>(), liked: new Set<string>() };
  const [v, l] = await Promise.all([
    supabase.from("gram_story_views").select("story_id").eq("viewer_id", me()).in("story_id", ids),
    supabase.from("gram_story_likes").select("story_id").eq("user_id", me()).in("story_id", ids),
  ]);
  return { seen: new Set((v.data ?? []).map((r) => r.story_id as string)), liked: new Set((l.data ?? []).map((r) => r.story_id as string)) };
}
export const viewStory = (id: string) => void supabase.rpc("gram_view_story", { p_story: id });
export async function likeStory(id: string, on: boolean) {
  const q = on ? supabase.from("gram_story_likes").insert({ story_id: id, user_id: me() }) : supabase.from("gram_story_likes").delete().eq("story_id", id).eq("user_id", me());
  const { error } = await q;
  if (error && !/duplicate/i.test(error.message)) toast(errorText(error), "error");
  return !error || /duplicate/i.test(error?.message ?? "");
}
export async function storyViewers(id: string) {
  const { data } = await supabase.from("gram_story_views").select("viewer_id, at").eq("story_id", id).order("at", { ascending: false }).limit(300);
  const ids = (data ?? []).map((r) => r.viewer_id as string);
  await loadProfiles(ids);
  return ids;
}
export async function removeStory(id: string) {
  const { error } = await supabase.from("gram_stories").delete().eq("id", id);
  if (error) toast(errorText(error), "error");
  return !error;
}

// ------------------------------------------------------------------ saves, reports, admin
export async function setSave(postId: string, on: boolean) {
  const q = on ? supabase.from("gram_saves").insert({ post_id: postId, user_id: me() }) : supabase.from("gram_saves").delete().eq("post_id", postId).eq("user_id", me());
  const { error } = await q;
  if (error && !/duplicate/i.test(error.message)) {
    toast(errorText(error), "error");
    return false;
  }
  return true;
}
export async function isSaved(postId: string) {
  const { data } = await supabase.from("gram_saves").select("post_id").eq("post_id", postId).eq("user_id", me()).maybeSingle();
  return !!data;
}
export async function savedFeed(before?: string | null) {
  let q = supabase.from("gram_saves").select("post_id, created_at, gram_posts(*)").eq("user_id", me()).order("created_at", { ascending: false }).limit(30);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  const rows = (data ?? [])
    .map((r) => {
      const p = (r as { gram_posts: Post | Post[] | null }).gram_posts;
      const post = Array.isArray(p) ? p[0] : p;
      return post ? ({ ...post, saved: true } as Post) : null;
    })
    .filter(Boolean) as Post[];
  return hydratePosts(rows);
}
export async function reportPost(postId: string, reason: string) {
  const { error } = await supabase.from("gram_reports").insert({ post_id: postId, reporter_id: me(), reason: reason.trim().slice(0, 500) });
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  toast("Report sent — thanks", "success");
  return true;
}
export async function adminSetUsername(userId: string, username: string) {
  const { data, error } = await supabase.rpc("admin_set_username", { p_user: userId, p_username: username });
  if (error) throw new Error(errorText(error));
  const u = data as string;
  useApp.setState((s) => ({ profiles: { ...s.profiles, [userId]: { ...s.profiles[userId], username: u } } }));
  return u;
}
export async function modRemoveGramPost(postId: string, reason = "") {
  const { error } = await supabase.rpc("mod_remove_gram_post", { p_post: postId, p_reason: reason });
  if (error) {
    toast(errorText(error), "error");
    return false;
  }
  toast("Post removed", "success");
  return true;
}
export async function gramAdminStats() {
  const { data, error } = await supabase.rpc("gram_admin_stats");
  if (error) return null;
  return data as Record<string, number>;
}
export async function listOpenReports() {
  const { data, error } = await supabase.from("gram_reports").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(50);
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  return (data ?? []) as { id: number; post_id: string | null; story_id: string | null; reporter_id: string; reason: string; created_at: string }[];
}
export async function reviewReport(id: number, status: "reviewed" | "dismissed" | "removed") {
  const { error } = await supabase
    .from("gram_reports")
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: me() })
    .eq("id", id);
  if (error) toast(errorText(error), "error");
  return !error;
}
export async function recentGramPosts(limit = 40) {
  const { data, error } = await supabase.from("gram_posts").select("*").order("created_at", { ascending: false }).limit(limit);
  if (error) {
    toast(errorText(error), "error");
    return [];
  }
  return hydratePosts((data ?? []) as Post[]);
}

/** Recompress every live video story for the current user (hq / 60fps pipeline). */
export async function repairMyLiveStories(onStep?: (s: string) => void): Promise<{ fixed: number; skipped: number; failed: number }> {
  const uid = me();
  const { data, error } = await supabase.from("gram_stories").select("*").eq("author_id", uid).gt("expires_at", new Date().toISOString()).order("created_at");
  if (error) {
    toast(errorText(error), "error");
    return { fixed: 0, skipped: 0, failed: 0 };
  }
  const stories = (data ?? []) as Story[];
  let fixed = 0,
    skipped = 0,
    failed = 0;
  for (const [idx, s] of stories.entries()) {
    if (s.media.type !== "video") {
      skipped++;
      continue;
    }
    if ((s.media.v ?? 0) >= 2) {
      skipped++;
      continue;
    }
    onStep?.(`Upgrading story ${idx + 1}/${stories.length}…`);
    try {
      const url = mediaUrl(s.media.path);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const raw = await res.blob();
      const file = new File([raw], s.media.path.split("/").pop() || "story.mp4", { type: raw.type || "video/mp4" });
      const compressed = await compressVideo(file, {
        maxEdge: 1920,
        maxFps: 60,
        force: true,
        onProgress: (label, ratio) => {
          if (ratio == null) onStep?.(label);
          else onStep?.(`${label} ${Math.round(ratio * 100)}%`);
        },
      });
      const path = await put(compressed.blob, compressed.ext, compressed.mime || "video/mp4");
      let poster = s.media.poster ?? null;
      if (compressed.poster) poster = await put(compressed.poster, "jpg", "image/jpeg").catch(() => poster);
      const media: Media = {
        path,
        type: "video",
        w: compressed.w,
        h: compressed.h,
        dur: Math.round(compressed.dur * 10) / 10,
        poster,
        v: 2,
        fps: compressed.fps,
      };
      const { error: upErr } = await supabase.from("gram_stories").update({ media }).eq("id", s.id).eq("author_id", uid);
      if (upErr) throw new Error(errorText(upErr));
      fixed++;
    } catch (e) {
      console.warn("story repair failed", s.id, e);
      failed++;
    }
  }
  if (fixed) {
    bumpStoryTray();
    toast(`Upgraded ${fixed} stor${fixed === 1 ? "y" : "ies"} to HD`, "success");
  }
  return { fixed, skipped, failed };
}

const REPAIR_KEY = "nexus:gram-story-repair-v2";
/** Run once per browser session when opening NexusGram, after the feed has painted */
export function scheduleStoryRepair() {
  if (typeof window === "undefined") return;
  if (sessionStorage.getItem(REPAIR_KEY)) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return;
  sessionStorage.setItem(REPAIR_KEY, "1");
  const run = () => void repairMyLiveStories().catch(() => {});
  window.setTimeout(() => {
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
    if (idle) idle(run, { timeout: 12_000 });
    else run();
  }, 6000);
}
