"use client";

// Nexus Snap live upload: the video goes to Nexus Drive while it is being recorded (nothing is kept on the phone).
// 1) register the file (storage limit is checked now, against an estimate), 2) stream it, 3) finalize with the real size, 4) share link.
// Once every byte has arrived (1.109.1) the recording is never deleted again by anything that goes wrong here. It used to be:
// a share link that could not be made took the finished video with it.
import { supabase, errorText } from "./supabase";
import { type VaultFile } from "./protect";
import { linkForSnap, type SnapLinkResult } from "./snapLink";
import { finalizeProblem } from "./snapQueueCore";
import { SNAP_FOLDER } from "./snap";
import { TusUnsupported, startTus, type LiveUpload } from "./tusLive";
export { estimateBytes } from "./tusLive";

const ENDPOINT = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`;
const APIKEY = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

async function who() {
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s) throw new Error("Sign in required");
  return { uid: s.user.id, token: s.access_token };
}

export type LiveSnap = {
  push(b: Blob): void;
  finish(o: { durationMs: number | null; note: string | null; expiryHours: number | null; maxDownloads: number | null; download: boolean }): Promise<{ vault: VaultFile } & SnapLinkResult>;
  abort(): Promise<void>;
  failed(): string | null;
};

export async function startLiveSnap(o: { name: string; mime: string; estBytes: number; note: string | null; onStall?: (n: number) => void }): Promise<LiveSnap> {
  const { uid, token } = await who();
  const id = crypto.randomUUID();
  const safe = o.name.replace(/[^\w.\- ()]+/g, "_").slice(-120) || "snap.webm";
  const path = `${uid}/${id}/${safe}`;
  const ins = await supabase
    .from("vault_files")
    .insert({ id, owner_id: uid, path, name: safe.slice(0, 300), mime: o.mime, bytes: Math.max(1, Math.round(o.estBytes)), folder: SNAP_FOLDER, kind: "video", note: o.note?.slice(0, 500) || null })
    .select()
    .single();
  if (ins.error) throw new Error(errorText(ins.error)); // e.g. storage full: a real answer, not "unsupported"
  const cleanup = async () => {
    await supabase.storage.from("user-vault").remove([path]).catch(() => undefined);
    await supabase.from("vault_files").delete().eq("id", id);
  };
  let tus: LiveUpload;
  try {
    tus = await startTus({ endpoint: ENDPOINT(), token, apikey: APIKEY(), bucket: "user-vault", objectName: path, contentType: o.mime, upsert: true, onStall: o.onStall });
  } catch (e) {
    await cleanup();
    throw e;
  }
  return {
    push: (b) => tus.push(b),
    failed: () => tus.failed(),
    async abort() {
      tus.abort();
      await cleanup();
    },
    async finish(f) {
      let row = ins.data as VaultFile;
      try {
        await tus.finish();
      } catch (e) {
        await cleanup(); // only part of it arrived, and a part can't be played: the caller may still hold the whole recording
        throw e;
      }
      // Every byte is stored. Write down its real size; a dropped connection is tried again and is no reason to lose the video.
      for (let i = 0; i < 4; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, 700 * 2 ** (i - 1)));
        const fin = await supabase.rpc("vault_finalize", { p_id: id });
        if (!fin.error) {
          row = { ...row, bytes: Number(fin.data) || row.bytes };
          break;
        }
        const problem = finalizeProblem(errorText(fin.error));
        if (problem === "refused") {
          await cleanup(); // the storage is full, or the server says the file never arrived
          throw new Error(errorText(fin.error));
        }
      }
      if (f.durationMs || f.note) {
        const patch = { duration_ms: f.durationMs, ...(f.note ? { note: f.note.slice(0, 500) } : {}) };
        row = { ...row, ...patch };
        await supabase.from("vault_files").update(patch).eq("id", id);
      }
      return { vault: row, ...(await linkForSnap(id, f)) };
    },
  };
}

// ── is live upload supported by this project's storage? (tested once, automatically) ────────────

type Mode = "ok" | "no" | "unknown";
const KEY = "snap.live";
let mem: Mode | null = null;
let testing: Promise<Mode> | null = null;
const DAY = 86_400_000;

export function liveMode(): Mode {
  if (mem) return mem;
  try {
    const v = localStorage.getItem(KEY) ?? "";
    if (v === "ok") return (mem = "ok");
    if (v.startsWith("no:") && Date.now() - Number(v.slice(3)) < DAY) return (mem = "no");
  } catch {
    /* storage unavailable (it may be full): just test again next session */
  }
  return "unknown";
}
function remember(m: Mode) {
  mem = m;
  try {
    localStorage.setItem(KEY, m === "no" ? `no:${Date.now()}` : m);
  } catch {
    /* ignore */
  }
}

/** Streams a 7 MB test object (two chunks, deferred length), checks the server has all of it, deletes it. */
export async function selfTestLive(): Promise<{ ok: boolean; reason?: string }> {
  let path = "";
  try {
    const { uid, token } = await who();
    path = `${uid}/_selftest/${crypto.randomUUID()}.bin`;
    const up = await startTus({ endpoint: ENDPOINT(), token, apikey: APIKEY(), bucket: "user-vault", objectName: path, contentType: "application/octet-stream", upsert: true, patience: 20_000 });
    const mb = new Uint8Array(1024 * 1024).fill(7);
    for (let i = 0; i < 7; i++) up.push(new Blob([mb]));
    const total = await up.finish();
    const dir = path.slice(0, path.lastIndexOf("/"));
    const { data, error } = await supabase.storage.from("user-vault").list(dir, { search: path.slice(path.lastIndexOf("/") + 1) });
    const size = Number((data?.[0]?.metadata as { size?: number } | undefined)?.size);
    if (error || size !== total) return { ok: false, reason: `stored ${size} of ${total}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof TusUnsupported || e instanceof Error ? e.message : "failed" };
  } finally {
    if (path) await supabase.storage.from("user-vault").remove([path]).catch(() => undefined);
  }
}

/** Run once per session from the camera; resolves to the result and remembers it. */
export function ensureLiveTested(): Promise<Mode> {
  const m = liveMode();
  if (m !== "unknown") return Promise.resolve(m);
  testing ??= selfTestLive().then((r) => {
    remember(r.ok ? "ok" : "no");
    testing = null;
    return r.ok ? "ok" : "no";
  });
  return testing;
}
