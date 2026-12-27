"use client";

// Nexus Drive — the network side of an upload: where resumable uploads go, who
// is asking, and the request itself. Kept apart from driveStore.ts (the Drive
// app's upload queue) so 999 Studio can save to Drive without loading it.

import { supabase } from "./supabase";
import type { TusReq, TusRes } from "./driveTus";

export const resumableEndpoint = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`;
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ""}`, apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" };
}
export const xhrTransport = (r: TusReq): Promise<TusRes> =>
  new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(r.method, r.url);
    for (const [k, v] of Object.entries(r.headers)) x.setRequestHeader(k, v);
    if (r.onProgress) x.upload.onprogress = (e) => e.lengthComputable && r.onProgress!(e.loaded);
    x.onload = () => resolve({ status: x.status, header: (n) => x.getResponseHeader(n) });
    x.onerror = () => resolve({ status: 0, header: () => null });
    x.ontimeout = () => resolve({ status: 0, header: () => null });
    x.onabort = () => reject(new DOMException("aborted", "AbortError"));
    r.signal?.addEventListener("abort", () => x.abort(), { once: true });
    x.send(r.body ?? null);
  });
