"use client";

/**
 * XHR storage upload — fetch-based supabase.storage.upload can hang after
 * CORS OPTIONS on iOS / Capacitor for larger blobs. Gram already used XHR;
 * chat attachments and other buckets share this helper.
 */

import { supabase } from "./supabase";
import * as tus from "tus-js-client";
import { friendlyUploadError } from "./storageLimit";
import { beginUploadBusy } from "./updateGate";

export type StorageUploadOpts = {
  bucket: string;
  path: string;
  blob: Blob;
  contentType?: string;
  upsert?: boolean;
  timeoutMs?: number;
  onProgress?: (ratio: number) => void;
  /** Abort the request; the promise rejects with an Error named "AbortError". */
  signal?: AbortSignal;
};

function abortError() {
  return Object.assign(new Error("Cancelled"), { name: "AbortError" });
}

export async function xhrStorageUpload(opts: StorageUploadOpts): Promise<void> {
  // Gentle updates: an upload in flight blocks any update reload.
  const endBusy = beginUploadBusy();
  try {
    await xhrStorageUploadInner(opts);
  } finally {
    endBusy();
  }
}

async function xhrStorageUploadInner(opts: StorageUploadOpts): Promise<void> {
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) throw new Error("Sign in again to upload");

  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const encoded = opts.path
    .split("/")
    .map((p) => encodeURIComponent(p))
    .join("/");
  const type = opts.contentType || opts.blob.type || "application/octet-stream";

  if (opts.signal?.aborted) throw abortError();
  await new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest();
    const onAbort = () => {
      x.abort();
      rej(abortError());
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    x.open("POST", `${base}/storage/v1/object/${encodeURIComponent(opts.bucket)}/${encoded}`);
    x.setRequestHeader("Authorization", `Bearer ${token}`);
    x.setRequestHeader("apikey", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "");
    x.setRequestHeader("Content-Type", type);
    x.setRequestHeader("x-upsert", opts.upsert ? "true" : "false");
    x.setRequestHeader("cache-control", "31536000");
    x.upload.onprogress = (e) => {
      if (e.lengthComputable && opts.onProgress) opts.onProgress(e.loaded / e.total);
    };
    x.onload = () => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (x.status >= 200 && x.status < 300) return res();
      let msg = `Upload failed (${x.status})`;
      try {
        const j = JSON.parse(x.responseText) as { message?: string; error?: string };
        msg = j.message || j.error || msg;
      } catch {
        if (x.responseText) msg = x.responseText;
      }
      rej(new Error(friendlyUploadError(new Error(msg), opts.blob.size)));
    };
    x.onerror = () => {
      opts.signal?.removeEventListener("abort", onAbort);
      rej(new Error("Network error while uploading — check your connection and try again"));
    };
    x.ontimeout = () => {
      opts.signal?.removeEventListener("abort", onAbort);
      rej(new Error("Upload timed out — try a smaller file"));
    };
    x.timeout = opts.timeoutMs ?? 5 * 60 * 1000;
    x.send(opts.blob);
  });
}

/** Supabase Storage resumable upload. Chunks are 6 MB, which is what this project accepts. */
export async function resumableStorageUpload(opts: StorageUploadOpts): Promise<void> {
  const endBusy = beginUploadBusy();
  try {
    await resumableStorageUploadInner(opts);
  } finally {
    endBusy();
  }
}

async function resumableStorageUploadInner(opts: StorageUploadOpts): Promise<void> {
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) throw new Error("Sign in again to upload");
  if (opts.signal?.aborted) throw abortError();
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(".supabase.co", ".storage.supabase.co").replace(/\/$/, "");
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      opts.signal?.removeEventListener("abort", onAbort);
      if (timer) clearTimeout(timer);
      fn();
    };
    const up = new tus.Upload(opts.blob, {
      endpoint: `${base}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000],
      headers: {
        authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        "x-upsert": opts.upsert ? "true" : "false",
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      metadata: {
        bucketName: opts.bucket,
        objectName: opts.path,
        contentType: opts.contentType || opts.blob.type || "application/octet-stream",
        cacheControl: "31536000",
      },
      onError: (err) => finish(() => reject(new Error(friendlyUploadError(err, opts.blob.size)))),
      onProgress: (sent, total) => {
        if (total > 0 && opts.onProgress) opts.onProgress(sent / total);
      },
      onSuccess: () => finish(() => resolve()),
    });
    const onAbort = () => {
      void up.abort();
      finish(() => reject(abortError()));
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.timeoutMs && opts.timeoutMs > 0) {
      timer = setTimeout(() => {
        void up.abort();
        finish(() => reject(new Error("Upload timed out — try a smaller file")));
      }, opts.timeoutMs);
    }
    up.start();
  });
}
