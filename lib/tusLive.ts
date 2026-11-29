// Live upload over the resumable (tus) protocol: bytes are sent WHILE the video is still being recorded, so only a few MB are ever
// held in memory and nothing touches the phone's storage. The total size isn't known until recording stops (Upload-Defer-Length);
// the last request announces it. Pure fetch, no dependencies. Supabase Storage wants 6 MB chunks (the last one may be smaller).

export const TUS_CHUNK = 6 * 1024 * 1024;

export class TusUnsupported extends Error {}

/** tus metadata header: "key base64(value),key2 base64(value2)" */
export function tusMetadata(o: Record<string, string>): string {
  return Object.entries(o)
    .map(([k, v]) => {
      const bytes = new TextEncoder().encode(v);
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      return `${k} ${btoa(bin)}`;
    })
    .join(",");
}

/** First-in first-out byte buffer made of Blobs (no copying until a chunk is cut). */
export class ChunkBuffer {
  private parts: Blob[] = [];
  size = 0;
  push(b: Blob) {
    if (b.size) {
      this.parts.push(b);
      this.size += b.size;
    }
  }
  /** Remove and return the first n bytes (or everything if there are fewer). */
  take(n: number): Blob {
    const out: Blob[] = [];
    let need = Math.min(n, this.size);
    const got = need;
    while (need > 0 && this.parts.length) {
      const p = this.parts[0];
      if (p.size <= need) {
        out.push(p);
        need -= p.size;
        this.parts.shift();
      } else {
        out.push(p.slice(0, need));
        this.parts[0] = p.slice(need);
        need = 0;
      }
    }
    this.size -= got;
    return new Blob(out);
  }
}

export type TusOpts = {
  endpoint: string;
  token: string;
  apikey: string;
  bucket: string;
  objectName: string;
  contentType: string;
  upsert?: boolean;
  chunk?: number;
  /** give up after this many ms of failed attempts for one chunk (default 90s) */
  patience?: number;
  fetchImpl?: typeof fetch;
  /** called when the unsent backlog is bigger than `stallBytes` (connection is too slow or down) */
  onStall?: (pendingBytes: number) => void;
  stallBytes?: number;
};

export type LiveUpload = {
  push(b: Blob): void;
  /** announce the end, send the rest, and resolve with the total size once the server has it all */
  finish(): Promise<number>;
  abort(): void;
  /** bytes accepted by the server so far */
  sent(): number;
  pending(): number;
  failed(): string | null;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function startTus(o: TusOpts): Promise<LiveUpload> {
  const f = o.fetchImpl ?? fetch.bind(globalThis);
  const chunk = o.chunk ?? TUS_CHUNK;
  const patience = o.patience ?? 90_000;
  const auth: Record<string, string> = { Authorization: `Bearer ${o.token}`, apikey: o.apikey, "Tus-Resumable": "1.0.0" };
  if (o.upsert) auth["x-upsert"] = "true";

  let res: Response;
  try {
    res = await f(o.endpoint, {
      method: "POST",
      headers: { ...auth, "Upload-Defer-Length": "1", "Upload-Metadata": tusMetadata({ bucketName: o.bucket, objectName: o.objectName, contentType: o.contentType, cacheControl: "3600" }) },
    });
  } catch (e) {
    // a blocked header (CORS) or no network at all: let the caller use the normal upload
    throw new TusUnsupported(e instanceof Error ? e.message : "create failed");
  }
  const loc = res.headers.get("Location");
  if (res.status !== 201 || !loc) throw new TusUnsupported(`create returned ${res.status}`);
  const url = new URL(loc, o.endpoint).toString();

  const buf = new ChunkBuffer();
  let offset = 0; // bytes the server has confirmed
  let failure: string | null = null;
  let aborted = false;
  let ended = false;
  let chain: Promise<void> = Promise.resolve();

  const patch = async (body: Blob, total: number | null) => {
    const started = Date.now();
    let cur = body;
    let base = offset;
    for (let attempt = 0; ; attempt++) {
      if (aborted) throw new Error("aborted");
      try {
        const h: Record<string, string> = { ...auth, "Upload-Offset": String(base), "Content-Type": "application/offset+octet-stream" };
        if (total !== null) h["Upload-Length"] = String(total);
        const r = await f(url, { method: "PATCH", headers: h, body: cur });
        if (r.status === 204 || r.status === 200) {
          offset = base + cur.size;
          return;
        }
        if (r.status === 409 || r.status === 460) throw Object.assign(new Error("offset"), { resync: true });
        if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw Object.assign(new Error(`Upload rejected (${r.status})`), { fatal: true });
        throw new Error(`Upload failed (${r.status})`);
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal) throw e;
        if (Date.now() - started > patience) throw e instanceof Error ? e : new Error("Network error");
        await sleep(Math.min(5000, 400 * 2 ** attempt));
        // ask the server how much it really has, in case the request got through before the connection dropped
        try {
          const hr = await f(url, { method: "HEAD", headers: auth });
          const have = Number(hr.headers.get("Upload-Offset"));
          if (hr.ok && Number.isFinite(have) && have >= base && have <= base + cur.size) {
            if (have === base + cur.size && (total === null || have === total)) {
              offset = have;
              return;
            }
            if (have > base) {
              cur = cur.slice(have - base);
              base = have;
            }
          }
        } catch {
          /* still offline: next loop */
        }
      }
    }
  };

  const pump = () => {
    chain = chain
      .then(async () => {
        while (!failure && !aborted && buf.size >= chunk) await patch(buf.take(chunk), null);
      })
      .catch((e) => {
        failure = e instanceof Error ? e.message : "Upload failed";
      });
    return chain;
  };

  return {
    push(b) {
      if (ended || aborted) return;
      buf.push(b);
      void pump();
      if (o.onStall && buf.size > (o.stallBytes ?? 48 * 1024 * 1024)) o.onStall(buf.size);
    },
    async finish() {
      ended = true;
      await chain;
      if (failure) throw new Error(failure);
      await pump();
      if (failure) throw new Error(failure);
      const rest = buf.take(buf.size);
      const total = offset + rest.size;
      await patch(rest, total);
      return total;
    },
    abort() {
      aborted = true;
    },
    sent: () => offset,
    pending: () => buf.size,
    failed: () => failure,
  };
}

/** A rough size to reserve while recording: the longest allowed clip at the chosen bitrate, with a little headroom. */
export function estimateBytes(maxSec: number, bitsPerSec: number): number {
  return Math.min(2 * 1024 ** 3, Math.round(((maxSec * bitsPerSec) / 8) * 1.15) + 1024 * 1024);
}
