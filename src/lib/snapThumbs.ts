"use client";

// Small pictures of your snaps, made once and kept on this device (1.111.0). Until now the gallery loaded every photo in full
// and every video's beginning just to fill a tile a finger wide: slow, and a lot of data on a phone. A tile now gets a square
// of about 20 KB. A snap you just took gets its small picture from the camera's own file, so nothing is downloaded for it.

import { supabase } from "@/lib/supabase";
import { vaultUrl, type VaultFile } from "@/lib/protect";
import { SNAP_THUMB, coverCrop, keepOf } from "@/lib/snapThumbRules";

const DB = "nexus-snap-thumbs";
const STORE = "thumbs";
type Row = { id: string; owner: string; at: number; blob: Blob };

let opening: Promise<IDBDatabase | null> | null = null;
/** The device's store, or null where the browser has none (a private window): then pictures last as long as the page. */
function db(): Promise<IDBDatabase | null> {
  opening ??= new Promise((done) => {
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: "id" });
      q.onsuccess = () => done(q.result);
      q.onerror = () => done(null);
      q.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
  return opening;
}
function ask<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise((done) => {
        if (!d) return done(null);
        try {
          const r = fn(d.transaction(STORE, mode).objectStore(STORE));
          r.onsuccess = () => done(r.result);
          r.onerror = () => done(null);
        } catch {
          done(null);
        }
      }),
  );
}

/** pictures on screen in this visit, by snap */
const shown = new Map<string, string>();
const making = new Map<string, Promise<string | null>>();

const isVideo = (f: Pick<VaultFile, "mime" | "kind" | "name">) => (f.mime ?? "").startsWith("video/") || f.kind === "video" || /\.(mp4|webm|mov|m4v)$/i.test(f.name);

// ------------------------------------------------------------------ making one

function toSquare(src: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const c = coverCrop(w, h);
  if (!c) return Promise.resolve(null);
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.min(SNAP_THUMB, c.side);
  const g = cv.getContext("2d");
  if (!g) return Promise.resolve(null);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, c.x, c.y, c.side, c.side, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob(r, "image/jpeg", 0.8));
}

function fromPhoto(url: string): Promise<Blob | null> {
  return new Promise((done) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.decoding = "async";
    im.onload = () => void toSquare(im, im.naturalWidth, im.naturalHeight).then(done, () => done(null));
    im.onerror = () => done(null);
    im.src = url;
  });
}

function fromVideo(url: string): Promise<Blob | null> {
  return new Promise((done) => {
    const v = document.createElement("video");
    const end = (b: Blob | null) => {
      clearTimeout(timer);
      v.onseeked = v.onloadeddata = v.onerror = null;
      v.removeAttribute("src");
      v.load(); // lets go of the connection and the decoder
      done(b);
    };
    const timer = setTimeout(() => end(null), 15_000);
    const take = () => void toSquare(v, v.videoWidth, v.videoHeight).then(end, () => end(null));
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onerror = () => end(null);
    // the very first frame is often black
    v.onloadeddata = () => {
      if (v.duration > 0.4) {
        v.onseeked = take;
        v.currentTime = Math.min(0.3, v.duration / 2);
      } else take();
    };
    v.src = url;
  });
}

// Two at a time: a photo is decoded in full before it is made small, and a phone has little room for that.
let running = 0;
const waiting: (() => void)[] = [];
async function turn<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function keep(f: Pick<VaultFile, "id" | "owner_id">, blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob);
  shown.set(f.id, url);
  await ask("readwrite", (s) => s.put({ id: f.id, owner: f.owner_id, at: Date.now(), blob } satisfies Row));
  return url;
}

/** The small picture of a snap: from this device, or made now. Null when it can't be made: the tile shows the file itself then. */
export function snapThumb(f: VaultFile): Promise<string | null> {
  const here = shown.get(f.id);
  if (here) return Promise.resolve(here);
  let job = making.get(f.id);
  if (!job) {
    job = (async () => {
      const row = (await ask("readonly", (s) => s.get(f.id) as IDBRequest<Row | undefined>)) ?? null;
      if (row?.blob?.size) {
        const url = URL.createObjectURL(row.blob);
        shown.set(f.id, url);
        return url;
      }
      return turn(async () => {
        const url = await vaultUrl(f);
        if (!url) return null;
        const blob = await (isVideo(f) ? fromVideo(url) : fromPhoto(url));
        return blob ? keep(f, blob) : null;
      });
    })().finally(() => making.delete(f.id));
    making.set(f.id, job);
  }
  return job;
}

/** A snap was just saved and its file is still here: make the small picture from that. */
export async function thumbFromFile(f: VaultFile, file: Blob): Promise<void> {
  if (!file.size || shown.has(f.id)) return;
  const url = URL.createObjectURL(file);
  try {
    const blob = await turn(() => (isVideo(f) ? fromVideo(url) : fromPhoto(url)));
    if (blob) await keep(f, blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function dropThumbs(ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const url = shown.get(id);
    if (url) URL.revokeObjectURL(url);
    shown.delete(id);
    await ask("readwrite", (s) => s.delete(id));
  }
}

/** Nothing of someone else's stays on a shared phone: called with who is signed in, or null when nobody is. */
export async function tidyThumbs(owner: string | null): Promise<void> {
  const rows = ((await ask("readonly", (s) => s.getAll() as IDBRequest<Row[]>)) ?? []) as Row[];
  await dropThumbs(keepOf(rows, owner).drop);
}

if (typeof window !== "undefined") {
  supabase.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT") void tidyThumbs(null);
  });
}
