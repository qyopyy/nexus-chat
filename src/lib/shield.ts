"use client";

// Nexus Shield 360 — our own audio-fingerprint content protection (in the spirit of Audible Magic / DistroLock).
// Fingerprints are spectral-peak landmark pairs (the technique music recognition apps use), computed in the browser:
//   8 kHz mono → STFT (1024 / hop 512 ≈ 64 ms) → strongest peak per band per frame → anchor/target pairs
//   hash = f1(9 bits) | f2(9 bits) | Δt(6 bits), stored with the anchor's frame time.
// Matching counts hashes that line up at the same time offset, so it survives re-encoding, volume changes and cuts.

import { useResumableUpload } from "./attachmentLimit";
import { SHIELD_FILE_MAX, SHIELD_FILE_MAX_LABEL } from "./shieldLimit";
import { friendlyUploadError } from "./storageLimit";
import { isVaultManifestPath, parseVaultManifest, planVaultUpload, vaultManifest, vaultObjectPaths } from "./shieldVault";
import { cleanCredits, type Credit } from "./shieldPro";
import { resumableStorageUpload, xhrStorageUpload } from "./storageUpload";
import { supabase, errorText } from "./supabase";
import { useApp, toast } from "@/store/app";
import { clipFromFile, clipFromMedia, decodeFile, decodeLimit, fft, resample } from "./audio";
import { contentIdEnabledFor, fileIsRasterImage, fileLooksLikeScreenCapture, wavIsNonMusical } from "./contentId";
import { prefs } from "./prefs";

export const SR = 8000;
export { SHIELD_FILE_MAX, SHIELD_FILE_MAX_LABEL } from "./shieldLimit";
const N = 1024;
const HOP = 512;
const BANDS = [
  [6, 16],
  [16, 32],
  [32, 64],
  [64, 128],
  [128, 256],
  [256, 480],
] as const; // bins (≈ 47 Hz … 3.75 kHz)
const FAN = 3;
const DT_MAX = 40;

export type Print = { h: number[]; t: number[] };

/** landmark fingerprint of mono 8 kHz audio; frameBase = where this chunk starts in the file (frames) */
export function fingerprint(x: Float32Array, frameBase = 0): Print {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const hann = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const avg = new Float64Array(BANDS.length).fill(-10);
  const peaks: { f: number; b: number; m: number }[][] = [];
  for (let fr = 0; fr < frames; fr++) {
    const o = fr * HOP;
    for (let i = 0; i < N; i++) {
      re[i] = x[o + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    const row: { f: number; b: number; m: number }[] = [];
    BANDS.forEach(([lo, hi], bi) => {
      let best = -1;
      let bm = -Infinity;
      for (let k = lo; k < hi; k++) {
        const m = Math.log(re[k] * re[k] + im[k] * im[k] + 1e-12);
        if (m > bm) ((bm = m), (best = k));
      }
      // keep peaks that stand out from this band's running level
      if (bm > avg[bi] + 0.6 && bm > -14) row.push({ f: best, b: bi, m: bm });
      avg[bi] = avg[bi] * 0.92 + bm * 0.08;
    });
    peaks.push(row);
  }
  const h: number[] = [];
  const t: number[] = [];
  for (let fr = 0; fr < peaks.length; fr++) {
    for (const a of peaks[fr]) {
      let made = 0;
      for (let d = 2; d <= DT_MAX && made < FAN && fr + d < peaks.length; d++) {
        for (const b of peaks[fr + d]) {
          if (Math.abs(b.b - a.b) > 1) continue;
          h.push(((a.f & 511) << 15) | ((b.f & 511) << 6) | (d & 63));
          t.push(fr + frameBase);
          if (++made >= FAN) break;
        }
      }
    }
  }
  return { h, t };
}

/** drop landmarks that repeat a lot (steady drums/loops) — they match everything and identify nothing */
export function distinctive(p: Print, maxRepeats = 4): Print {
  const n = new Map<number, number>();
  for (const h of p.h) n.set(h, (n.get(h) ?? 0) + 1);
  const h: number[] = [];
  const t: number[] = [];
  p.h.forEach((x, i) => {
    if ((n.get(x) ?? 0) <= maxRepeats) {
      h.push(x);
      t.push(p.t[i]);
    }
  });
  return { h, t };
}

const isMedia = (f: File) => f.type.startsWith("audio/") || f.type.startsWith("video/") || /\.(wav|flac|mp3|m4a|aac|ogg|opus|aiff?|mp4|mov|webm|mkv)$/i.test(f.name);

async function sha256(file: Blob) {
  if (file.size > 400 * 1024 * 1024) return null;
  const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function pcmFromWav(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = (bytes.length - 44) / 2;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = v.getInt16(44 + i * 2, true) / 32768;
  return x;
}

/** sample a few 10 s windows (start of the hook-ish parts) of a file to check */
async function queryPrint(file: File): Promise<Print | null> {
  try {
    if (file.size <= decodeLimit()) {
      const buf = await decodeFile(file);
      const d = buf.duration;
      const len = Math.min(10, d);
      const starts = d <= 32 ? [0] : [d * 0.2, d * 0.5, d * 0.75].map((s) => Math.min(s, d - len));
      const out: Print = { h: [], t: [] };
      for (const s of starts) {
        const [x] = await resample(buf, SR, 1, s, len);
        const p = fingerprint(x, Math.round((s * SR) / HOP));
        out.h.push(...p.h);
        out.t.push(...p.t);
      }
      return trim(distinctive(out, 8), 12000);
    }
    // too big to decode on this device: listen to one 12 s stretch
    const x = pcmFromWav(await clipFromMedia(file, 12));
    return trim(distinctive(fingerprint(x, 0), 8), 12000);
  } catch {
    return null; // undecodable → can't fingerprint
  }
}
const trim = (p: Print, max: number): Print => {
  if (p.h.length <= max) return p;
  const step = p.h.length / max;
  const h: number[] = [];
  const t: number[] = [];
  for (let i = 0; i < max; i++) {
    const j = Math.floor(i * step);
    h.push(p.h[j]);
    t.push(p.t[j]);
  }
  return { h, t };
};

export type ShieldHit = { work_id: string; title: string; artist: string | null; owner_id: string; score: number };

/**
 * Check a file before it's uploaded anywhere in Nexus. Returns the protected song it matches (upload must stop) or null.
 * `as` = check on behalf of another user (admins sending a member's release).
 */
export type ShieldContext = "chat" | "video" | "release" | "space" | "tool" | "send" | "sound" | "short";
export async function shieldCheck(file: File | Blob, context: ShieldContext, as?: string, label?: string | null): Promise<ShieldHit | null> {
  if (!contentIdEnabledFor(context, prefs().contentId)) return null;
  const f = file instanceof File ? file : new File([file], "audio", { type: file.type });
  if (!isMedia(f)) return null;
  if (await fileIsRasterImage(f)) return null;
  // Screen recordings of a desktop are mostly silence or a short system sound. Those fingerprints
  // collide with real songs. A capture that is actually a soundtrack is still checked, and needs
  // a stronger alignment than a normal upload before it blocks.
  const capture = await fileLooksLikeScreenCapture(f);
  if (capture) {
    try {
      const clip = await clipFromFile(f);
      if (wavIsNonMusical(clip)) return null;
    } catch {
      return null;
    }
  }
  const [print, hash] = await Promise.all([queryPrint(f), sha256(f).catch(() => null)]);
  if (!print?.h.length && !hash) return null;
  const { data, error } = await supabase.rpc("shield_check", { p_hashes: print?.h ?? [], p_times: print?.t ?? [], p_context: context, p_as: as ?? null, p_sha256: hash, p_label: label ?? null });
  if (error) return null; // fail open on network errors — distribution is re-checked by admins
  const hit = ((data ?? []) as ShieldHit[])[0] ?? null;
  if (hit && capture && hit.score < 90) return null;
  if (hit && context !== "tool") void noteBlock(hit.work_id, context, hit.score);
  return hit;
}

async function noteBlock(workId: string, context: ShieldContext, score: number, spotifyUrl?: string | null) {
  await supabase.rpc("shield_log", { p_work: workId, p_context: context, p_score: score });
  if (spotifyUrl) await supabase.rpc("shield_queue_spotify", { p_work: workId, p_context: context, p_url: spotifyUrl });
}

/** shows the standard "blocked" message; returns true when the upload must stop */
export async function shieldGate(file: File | Blob, context: Parameters<typeof shieldCheck>[1], as?: string, label?: string | null) {
  const hit = await shieldCheck(file, context, as, label);
  if (!hit) return false;
  toast(`🛡️ Blocked by Nexus Shield: “${hit.title}”${hit.artist ? ` by ${hit.artist}` : ""} is protected. Ask the owner to unlock it.`, "error");
  return true;
}

const PRO_WANTED: Partial<Record<ShieldContext, string[]>> = {
  video: ["instagram", "isrc", "spotify", "audible"],
  short: ["instagram", "isrc", "spotify", "audible"],
  release: ["isrc", "spotify"],
  send: ["isrc", "spotify"],
};

/** ISRC registered on a Pro track. Blocks store delivery, Spotify matches, Audible Magic matches, and videos. */
export async function shieldProBlock(isrc: string, context: ShieldContext, label?: string | null, spotifyUrl?: string | null): Promise<ShieldHit | null> {
  const layers = PRO_WANTED[context] ?? ["isrc"];
  const { data, error } = await supabase.rpc("shield_pro_block", { p_isrc: isrc, p_layers: layers, p_context: context, p_label: label ?? null });
  if (error) return null;
  const hit = ((data ?? []) as ShieldHit[])[0] ?? null;
  if (hit && context !== "tool") void noteBlock(hit.work_id, context, hit.score, spotifyUrl);
  return hit;
}

export function proBlockMessage(hit: ShieldHit, context: ShieldContext) {
  const where = context === "video" || context === "short" ? "a video that uses this track" : context === "send" || context === "release" ? "delivery of this ISRC to Spotify and other stores" : "this upload";
  return `🛡️ Shield 360 Pro stopped ${where}: “${hit.title}”${hit.artist ? ` by ${hit.artist}` : ""} is registered.`;
}

/** Scan a clip with ACRCloud and Audible Magic, then block if the ISRC belongs to a Pro track. */
export async function shieldProScan(file: File | Blob, context: ShieldContext, label?: string | null): Promise<string | null> {
  if (context !== "video" && context !== "short" && context !== "release") return null;
  try {
    const { clipFromFile, copyrightCheck } = await import("./audio");
    const f = file instanceof File ? file : new File([file], "audio", { type: file.type || "application/octet-stream" });
    const clip = await clipFromFile(f);
    const report = await copyrightCheck(clip, { kind: context === "release" ? "track" : "video" });
    for (const match of report.matches ?? []) {
      if (!match.isrc) continue;
      const spotifyUrl = match.spotify_id ? `https://open.spotify.com/track/${match.spotify_id}` : null;
      const hit = await shieldProBlock(match.isrc, context, label, spotifyUrl);
      if (hit) return proBlockMessage(hit, context);
    }
  } catch {
    return null;
  }
  return null;
}

/** Enroll a song the caller owns. Premium, VIP, and admins only. */
export async function addShieldPro(workId: string): Promise<ShieldWork | null> {
  const { data, error } = await supabase.rpc("shield_add_pro", { p_work: workId });
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  return (data ?? null) as ShieldWork | null;
}

// ------------------------------------------------------------------ protection switches
export const ALL_WHERE = ["chat", "video", "space", "release", "send", "sound", "short"] as const;
/** "TikTok sound block": nobody can reuse the song as a sound clip, in a short, or as a video soundtrack */
export const TIKTOK_WHERE = ["sound", "short", "video"] as const;
export const SWITCHES: { id: string; emoji: string; label: string; hint: string; where: readonly string[] }[] = [
  { id: "tiktok", emoji: "🎵", label: "TikTok sound block", hint: "Blocks the song from being used as a sound, in shorts/reels and as a video soundtrack on Nexus.", where: TIKTOK_WHERE },
  { id: "chat", emoji: "💬", label: "Chats & DMs", hint: "Can't be sent as a file in any conversation.", where: ["chat"] },
  { id: "space", emoji: "🎙️", label: "Spaces & radio", hint: "Can't be played in spaces or the radio.", where: ["space"] },
  { id: "dist", emoji: "🚚", label: "Distribution", hint: "Other people can't release it or send it to stores.", where: ["release", "send"] },
];
export const whereOn = (w: ShieldWork, where: readonly string[]) => {
  const cur: readonly string[] = w.block_where ?? ALL_WHERE;
  return where.every((x) => cur.includes(x));
};
export function toggleWhere(w: ShieldWork, where: readonly string[]) {
  const cur = new Set<string>(w.block_where ?? ALL_WHERE);
  const on = whereOn(w, where);
  for (const x of where) on ? cur.delete(x) : cur.add(x);
  return [...cur];
}

// ------------------------------------------------------------------ owners: register + manage songs
export type ShieldWork = {
  id: string;
  owner_id: string;
  title: string;
  artist: string | null;
  isrc: string | null;
  upc: string | null;
  acr_id: string | null;
  acr_status: "pending" | "ready" | "error" | "skipped" | null;
  acr_error: string | null;
  status: "locked" | "unlocked";
  unlock_at: string | null;
  allow_users: string[];
  file_path: string | null;
  file_name: string | null;
  bytes: number | null;
  duration: number | null;
  sha256: string | null;
  hash_count: number;
  policy?: "block" | "track";
  content_id?: boolean;
  pro?: boolean;
  pro_layers?: string[];
  distributor_whitelist?: string[];
  block_where?: string[];
  notify_owner?: boolean;
  strict?: boolean;
  credits?: Credit[];
  meta_seal?: string | null;
  sealed_at?: string | null;
  platforms?: Record<string, string>;
  allow_until?: string | null;
  created_at: string;
  updated_at: string;
};
export type ShieldEvent = { id: number; work_id: string; user_id: string | null; context: string; score: number; at: string };

export const isLive = (w: ShieldWork) => w.status === "locked" && (!w.unlock_at || new Date(w.unlock_at) > new Date());

export async function listWorks(all = false) {
  let q = supabase.from("shield_works").select("*").order("created_at", { ascending: false }).limit(500);
  if (!all) q = q.eq("owner_id", useApp.getState().userId);
  const { data } = await q;
  return (data ?? []) as ShieldWork[];
}
export async function listEvents(workIds: string[]) {
  if (!workIds.length) return [];
  const { data } = await supabase.from("shield_events").select("*").in("work_id", workIds).order("at", { ascending: false }).limit(200);
  return (data ?? []) as ShieldEvent[];
}
export async function updateWork(id: string, patch: Partial<ShieldWork>) {
  const { data, error } = await supabase.from("shield_works").update(patch).eq("id", id).select().single();
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  return data as ShieldWork;
}
/** Seal title / artists / codes / audio hash with a server timestamp (tamper-evident) */
export async function sealWork(id: string) {
  const { data, error } = await supabase.rpc("shield_seal", { p_work: id });
  if (error) {
    toast(errorText(error), "error");
    return null;
  }
  const row = (Array.isArray(data) ? data[0] : data) as { seal: string; sealed_at: string } | null;
  return row ?? null;
}
export async function verifySeal(id: string) {
  const { data } = await supabase.rpc("shield_verify", { p_work: id });
  return data === true;
}
/** other Nexus registrations that share this ISRC / UPC / audio file (counts only) */
export async function sealConflicts(id: string) {
  const { data } = await supabase.rpc("shield_conflicts", { p_work: id });
  return ((data ?? []) as { kind: "isrc" | "upc" | "audio"; n: number }[]).filter((x) => x.n > 0);
}
export type SealRow = { id: number; seal: string; created_at: string; snapshot: { title: string; artist: string | null; isrc: string | null; upc: string | null; sha256: string | null; credits: Credit[] } };
export async function listSeals(workId: string) {
  const { data } = await supabase.from("shield_seals").select("id,seal,created_at,snapshot").eq("work_id", workId).order("created_at", { ascending: false }).limit(20);
  return (data ?? []) as SealRow[];
}
export const saveCredits = (id: string, credits: Credit[]) => {
  const c = cleanCredits(credits);
  const main = c.filter((x) => x.role === "Primary artist").map((x) => x.name);
  const feat = c.filter((x) => x.role === "Featured artist").map((x) => x.name);
  const artist = [main.join(", "), feat.length ? `feat. ${feat.join(", ")}` : ""].filter(Boolean).join(" ");
  return updateWork(id, { credits: c, ...(artist ? { artist: artist.slice(0, 200) } : {}) });
};

async function vaultManifestFor(path: string) {
  if (!isVaultManifestPath(path)) return null;
  const { data, error } = await supabase.storage.from("shield-vault").download(path);
  if (error || !data) return null;
  try {
    return parseVaultManifest(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}

async function vaultObjectPathsFor(path: string) {
  return vaultObjectPaths(path, await vaultManifestFor(path));
}

async function downloadVaultBlob(path: string, mime?: string | null) {
  if (!isVaultManifestPath(path)) {
    const { data, error } = await supabase.storage.from("shield-vault").download(path);
    if (error || !data) return null;
    return data;
  }
  const manifest = await vaultManifestFor(path);
  if (!manifest) return null;
  const parts: Blob[] = [];
  for (const part of manifest.parts) {
    const { data, error } = await supabase.storage.from("shield-vault").download(part);
    if (error || !data) return null;
    parts.push(data);
  }
  return new Blob(parts, { type: mime || manifest.mime || "application/octet-stream" });
}

export async function removeWork(w: ShieldWork) {
  await supabase.functions.invoke("audiocheck", { body: { action: "shield_remove", work_id: w.id } }).catch(() => null);
  const docs = await listDocs(w.id);
  const vault = w.file_path ? await vaultObjectPathsFor(w.file_path) : [];
  const paths = [...vault, ...docs.map((d) => d.path)];
  if (paths.length) await supabase.storage.from("shield-vault").remove(paths);
  const { error } = await supabase.from("shield_works").delete().eq("id", w.id);
  if (error) toast(errorText(error), "error");
  return !error;
}
export async function vaultUrl(w: ShieldWork) {
  if (!w.file_path) return null;
  if (!isVaultManifestPath(w.file_path)) {
    const { data } = await supabase.storage.from("shield-vault").createSignedUrl(w.file_path, 600, { download: w.file_name ?? true });
    return data?.signedUrl ?? null;
  }
  const blob = await downloadVaultBlob(w.file_path, null);
  return blob ? URL.createObjectURL(blob) : null;
}

// ------------------------------------------------------------------ ACRCloud custom bucket
/** send the vault copy to the ACRCloud custom bucket so ACRCloud recognises it too */
export async function syncAcr(workId: string): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const { data, error } = await supabase.functions.invoke("audiocheck", { body: { action: "shield_upload", work_id: workId } });
  if (error) {
    let msg = errorText(error);
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.error) msg = j.error;
    } catch {
      /* not json */
    }
    return { ok: false, error: msg };
  }
  return data as { ok: boolean; skipped?: boolean };
}

/** Push every vault-backed work that isn't already ACR-ready (skips when ACR isn't configured). */
export async function syncAllAcr(works: ShieldWork[]): Promise<{ ok: number; fail: number; skipped: number }> {
  let ok = 0;
  let fail = 0;
  let skipped = 0;
  for (const w of works) {
    if (!w.file_path) {
      skipped++;
      continue;
    }
    if (w.acr_status === "ready" || w.acr_status === "pending") {
      skipped++;
      continue;
    }
    const r = await syncAcr(w.id);
    if (r.ok) ok++;
    else if (r.skipped) skipped++;
    else fail++;
  }
  return { ok, fail, skipped };
}

// ------------------------------------------------------------------ documents (contracts, split sheets, proof…)
export type ShieldDoc = { id: string; work_id: string; owner_id: string; kind: DocKind; name: string; path: string; mime: string | null; bytes: number | null; created_at: string };
export type DocKind = "contract" | "split_sheet" | "proof" | "license" | "artwork" | "other";
export const DOC_KINDS: { id: DocKind; label: string }[] = [
  { id: "contract", label: "Contract" },
  { id: "split_sheet", label: "Split sheet" },
  { id: "proof", label: "Proof of ownership" },
  { id: "license", label: "Licence / sample clearance" },
  { id: "artwork", label: "Artwork" },
  { id: "other", label: "Other" },
];
export const DOC_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt,.rtf,.odt,application/pdf,image/*";
export const DOC_MAX = 25 * 1024 * 1024;

export async function listDocs(workId: string) {
  const { data } = await supabase.from("shield_docs").select("*").eq("work_id", workId).order("created_at", { ascending: false });
  return (data ?? []) as ShieldDoc[];
}
/** Phone browsers hang on the normal storage upload after the CORS check. Use the same XHR / resumable path as chat and Acetate. */
async function putVault(path: string, file: Blob, contentType: string, onProgress?: (ratio: number) => void) {
  const send = useResumableUpload(file.size) ? resumableStorageUpload : xhrStorageUpload;
  await send({
    bucket: "shield-vault",
    path,
    blob: file,
    contentType: contentType || "application/octet-stream",
    upsert: true,
    timeoutMs: 20 * 60 * 1000,
    onProgress,
  });
}

/** Store a Shield original. Files over the live object cap are written as parts plus a manifest. */
async function putVaultOriginal(basePath: string, file: File, onProgress?: (ratio: number) => void) {
  const plan = planVaultUpload(basePath, file.size);
  const uploaded: string[] = [];
  try {
    let sent = 0;
    for (const part of plan.parts) {
      const blob = file.slice(part.start, part.end, file.type || "application/octet-stream");
      await putVault(part.path, blob, file.type || "application/octet-stream", (ratio) => {
        onProgress?.((sent + ratio * blob.size) / file.size);
      });
      uploaded.push(part.path);
      sent += blob.size;
      onProgress?.(sent / file.size);
    }
    if (plan.manifest) {
      const body = new Blob([JSON.stringify(vaultManifest(file.size, file.type, plan.parts.map((p) => p.path)))], { type: "application/json" });
      await putVault(plan.filePath, body, "application/json");
      uploaded.push(plan.filePath);
    }
    onProgress?.(1);
    return plan.filePath;
  } catch (e) {
    if (uploaded.length) await supabase.storage.from("shield-vault").remove(uploaded);
    throw new Error(friendlyUploadError(e, file.size));
  }
}

/** @param owner whose song it is, where Nexus itself isn't running (999 Studio); otherwise the account that is open */
export async function uploadDoc(workId: string, file: File, kind: DocKind, owner?: string) {
  if (file.size > DOC_MAX) {
    toast("Documents can be up to 25 MB", "error");
    return null;
  }
  const me = owner ?? useApp.getState().userId!;
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
  const path = `${me}/${workId}/docs/${crypto.randomUUID().slice(0, 8)}-${safe}`;
  try {
    await putVault(path, file, file.type || "application/octet-stream");
  } catch (e) {
    toast(friendlyUploadError(e, file.size), "error");
    return null;
  }
  const { data, error } = await supabase
    .from("shield_docs")
    .insert({ work_id: workId, owner_id: me, kind, name: file.name.slice(0, 300), path, mime: file.type || null, bytes: file.size })
    .select()
    .single();
  if (error) {
    await supabase.storage.from("shield-vault").remove([path]);
    toast(errorText(error), "error");
    return null;
  }
  return data as ShieldDoc;
}
export async function docUrl(d: ShieldDoc, download = false) {
  const { data } = await supabase.storage.from("shield-vault").createSignedUrl(d.path, 600, download ? { download: d.name } : undefined);
  return data?.signedUrl ?? null;
}
export async function removeDoc(d: ShieldDoc) {
  await supabase.storage.from("shield-vault").remove([d.path]);
  const { error } = await supabase.from("shield_docs").delete().eq("id", d.id);
  if (error) toast(errorText(error), "error");
  return !error;
}

export type RegisterStep = { step: string; p: number };

type WavLayout = { sampleRate: number; channels: number; bits: number; format: number; dataOffset: number; dataBytes: number };

async function readWavLayout(file: Blob): Promise<WavLayout | null> {
  const head = new DataView(await file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer());
  const tag = (o: number) => String.fromCharCode(head.getUint8(o), head.getUint8(o + 1), head.getUint8(o + 2), head.getUint8(o + 3));
  if (head.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let offset = 12;
  let fmt: Omit<WavLayout, "dataOffset" | "dataBytes"> | null = null;
  while (offset + 8 <= head.byteLength) {
    const id = tag(offset);
    const size = head.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 24 <= head.byteLength) {
      fmt = {
        format: head.getUint16(offset + 8, true),
        channels: head.getUint16(offset + 10, true),
        sampleRate: head.getUint32(offset + 12, true),
        bits: head.getUint16(offset + 22, true),
      };
    } else if (id === "data" && fmt) {
      return { ...fmt, dataOffset: offset + 8, dataBytes: Math.min(size, Math.max(0, file.size - (offset + 8))) };
    }
    offset += 8 + size + (size % 2);
  }
  return null;
}

function wavChunkToMono(bytes: ArrayBuffer, layout: WavLayout): Float32Array {
  const view = new DataView(bytes);
  const width = Math.max(1, layout.bits / 8);
  const frames = Math.floor(bytes.byteLength / (width * layout.channels));
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < layout.channels; c++) {
      const at = (i * layout.channels + c) * width;
      if (layout.format === 3 && layout.bits === 32) sum += view.getFloat32(at, true);
      else if (layout.bits === 16) sum += view.getInt16(at, true) / 32768;
      else if (layout.bits === 24) {
        const b0 = view.getUint8(at);
        const b1 = view.getUint8(at + 1);
        const b2 = view.getUint8(at + 2);
        const n = b0 | (b1 << 8) | (b2 << 16);
        sum += (n & 0x800000 ? n | ~0xffffff : n) / 8388608;
      } else if (layout.bits === 32) sum += view.getInt32(at, true) / 2147483648;
      else if (layout.bits === 8) sum += (view.getUint8(at) - 128) / 128;
    }
    out[i] = sum / layout.channels;
  }
  return out;
}

async function resampleMono(pcm: Float32Array, sampleRate: number): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    const buf = ctx.createBuffer(1, Math.max(1, pcm.length), sampleRate);
    buf.getChannelData(0).set(pcm);
    const [x] = await resample(buf, SR, 1, 0);
    return x;
  } finally {
    void ctx.close().catch(() => {});
  }
}

async function fingerprintDecoded(buf: AudioBuffer, onStep: (s: RegisterStep) => void): Promise<Print> {
  const print: Print = { h: [], t: [] };
  const CH = 60;
  for (let s = 0; s < buf.duration; s += CH) {
    const len = Math.min(CH + N / SR, buf.duration - s);
    const [x] = await resample(buf, SR, 1, s, len);
    const p = fingerprint(x, Math.round((s * SR) / HOP));
    print.h.push(...p.h);
    print.t.push(...p.t);
    onStep({ step: "Fingerprinting…", p: 0.1 + 0.4 * Math.min(1, (s + CH) / buf.duration) });
    await new Promise((r) => setTimeout(r, 0));
  }
  return print;
}

async function fingerprintLargeWav(file: File, layout: WavLayout, onStep: (s: RegisterStep) => void): Promise<{ print: Print; duration: number }> {
  const bytesPerFrame = Math.max(1, (layout.bits / 8) * layout.channels);
  const duration = layout.dataBytes / (bytesPerFrame * layout.sampleRate);
  const print: Print = { h: [], t: [] };
  const chunkFrames = Math.max(1, Math.round(layout.sampleRate * 60));
  const totalFrames = Math.floor(layout.dataBytes / bytesPerFrame);
  for (let frame = 0; frame < totalFrames; frame += chunkFrames) {
    const frames = Math.min(chunkFrames, totalFrames - frame);
    const start = layout.dataOffset + frame * bytesPerFrame;
    const slice = await file.slice(start, start + frames * bytesPerFrame).arrayBuffer();
    const mono = wavChunkToMono(slice, layout);
    const x = await resampleMono(mono, layout.sampleRate);
    const p = fingerprint(x, Math.round(((frame / layout.sampleRate) * SR) / HOP));
    print.h.push(...p.h);
    print.t.push(...p.t);
    onStep({ step: "Fingerprinting…", p: 0.1 + 0.4 * Math.min(1, (frame + frames) / totalFrames) });
    await new Promise((r) => setTimeout(r, 0));
  }
  return { print, duration };
}

async function fingerprintSampled(file: File, onStep: (s: RegisterStep) => void): Promise<Print> {
  const { probeMediaDuration } = await import("./protect");
  const durationMs = await probeMediaDuration(file);
  const duration = durationMs && durationMs > 0 ? durationMs / 1000 : 12;
  const len = Math.min(12, duration);
  const starts = duration <= 32 ? [0] : [duration * 0.2, duration * 0.5, duration * 0.75].map((s) => Math.min(s, Math.max(0, duration - len)));
  const print: Print = { h: [], t: [] };
  for (let i = 0; i < starts.length; i++) {
    const x = pcmFromWav(await clipFromMedia(file, len, starts[i]));
    const p = fingerprint(x, Math.round((starts[i] * SR) / HOP));
    print.h.push(...p.h);
    print.t.push(...p.t);
    onStep({ step: "Fingerprinting…", p: 0.1 + 0.4 * ((i + 1) / starts.length) });
  }
  return print;
}

async function fingerprintForRegister(file: File, onStep: (s: RegisterStep) => void): Promise<{ print: Print; duration: number }> {
  if (file.size <= decodeLimit()) {
    try {
      const buf = await decodeFile(file);
      return { print: await fingerprintDecoded(buf, onStep), duration: buf.duration };
    } catch {
      /* fall through to a path that does not load the whole file */
    }
  }
  const wav = await readWavLayout(file);
  if (wav && (wav.format === 1 || wav.format === 3) && wav.sampleRate > 0 && wav.channels > 0) {
    return fingerprintLargeWav(file, wav, onStep);
  }
  const { probeMediaDuration } = await import("./protect");
  const durationMs = await probeMediaDuration(file);
  return { print: await fingerprintSampled(file, onStep), duration: durationMs && durationMs > 0 ? durationMs / 1000 : 0 };
}

/** fingerprint the whole song, keep the original in the owner-only vault, lock it */
export async function registerWork(file: File, meta: { title: string; artist?: string; isrc?: string; upc?: string; docs?: { file: File; kind: DocKind }[]; unlock_at?: string | null; allow_users?: string[]; keepFile: boolean; block_where?: string[]; credits?: Credit[]; /** see uploadDoc */ owner?: string }, onStep: (s: RegisterStep) => void) {
  if (file.size > SHIELD_FILE_MAX) throw new Error(`Each song can be up to ${SHIELD_FILE_MAX_LABEL}`);
  const me = meta.owner ?? useApp.getState().userId!;
  onStep({ step: "Reading audio…", p: 0.02 });
  const hash = await sha256(file).catch(() => null);
  onStep({ step: "Fingerprinting…", p: 0.1 });
  const heard = await fingerprintForRegister(file, onStep);
  const print = heard.print;
  if (distinctive(print, 30).h.length < 200) throw new Error("Couldn't hear enough music in this file to protect it");
  const fp = trim(distinctive(print, 30), 400000);

  const { data: w, error } = await supabase
    .from("shield_works")
    .insert({ owner_id: me, title: meta.title.slice(0, 200), artist: meta.artist?.slice(0, 200) || null, isrc: meta.isrc || null, upc: meta.upc || null, unlock_at: meta.unlock_at || null, allow_users: meta.allow_users ?? [], ...(meta.block_where ? { block_where: meta.block_where } : {}), ...(meta.credits?.length ? { credits: cleanCredits(meta.credits) } : {}), file_name: file.name.slice(0, 300), bytes: file.size, duration: heard.duration })
    .select()
    .single();
  if (error || !w) throw new Error(errorText(error));
  try {
    if (meta.keepFile) {
      onStep({ step: "Saving the original to your private vault…", p: 0.55 });
      const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${me}/${w.id}/original.${ext}`;
      let stored = path;
      try {
        stored = await putVaultOriginal(path, file, (ratio) => {
          onStep({ step: `Saving the original to your private vault… ${Math.round(ratio * 100)}%`, p: 0.55 + 0.14 * Math.min(1, ratio) });
        });
      } catch (e) {
        throw new Error(`Vault upload failed: ${(e as Error).message}`);
      }
      const saved = await supabase.from("shield_works").update({ file_path: stored }).eq("id", w.id);
      if (saved.error) throw new Error(errorText(saved.error));
    }
    const B = 15000;
    for (let i = 0; i < fp.h.length; i += B) {
      const { error: e2 } = await supabase.rpc("shield_add_hashes", { p_work: w.id, p_hashes: fp.h.slice(i, i + B), p_times: fp.t.slice(i, i + B), p_sha256: i === 0 ? hash : null });
      if (e2) throw new Error(errorText(e2));
      onStep({ step: "Locking…", p: 0.7 + 0.3 * Math.min(1, (i + B) / fp.h.length) });
    }
  } catch (e) {
    await supabase.from("shield_works").delete().eq("id", w.id);
    throw e;
  }
  for (const d of meta.docs ?? []) {
    onStep({ step: `Attaching ${d.file.name}…`, p: 0.98 });
    await uploadDoc(w.id, d.file, d.kind, meta.owner);
  }
  if (meta.keepFile) {
    onStep({ step: "Registering with ACRCloud…", p: 0.99 });
    await syncAcr(w.id);
  }
  onStep({ step: "Protected", p: 1 });
  return w as ShieldWork;
}
