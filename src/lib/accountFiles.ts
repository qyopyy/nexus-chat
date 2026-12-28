// The files that go with a Nexus account when it is deleted (1.110.0). Used
// by the server route (/api/account/delete) and, where that is not set up,
// by the app itself. No imports, so it is unit tested.

/** Buckets where everything a person uploaded is in a folder named after their account id. */
export const OWN_FOLDER_BUCKETS = [
  "user-vault",
  "avatars",
  "acetate",
  "shield-vault",
  "nexus-drops",
  "untitled",
  "nexus-status",
  "sounds",
  "nexus-cloud",
  "emojis",
  "daw-audio",
  "gram",
  "videos",
  "video-thumbs",
  "dist-files",
  "linkbio-music",
  "wump-music",
  "beat-songs",
] as const;

export interface FileStore {
  from: (bucket: string) => {
    list: (path: string, opts: { limit: number; offset: number }) => Promise<{ data: { id: string | null; name: string }[] | null; error: unknown }>;
    remove: (paths: string[]) => Promise<{ data: unknown[] | null; error: unknown }>;
  };
}

/** Where a chat attachment is, from what its message stores: sb://attachments/… or a full link. Null when it is somewhere else. */
export function attachmentPath(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = /^sb:\/\/attachments\/(.+)$/.exec(url) ?? /^https:\/\/[^/]+\/storage\/v1\/object\/(?:public|sign|authenticated)\/attachments\/([^?#]+)/.exec(url);
  if (!m) return null;
  let path = m[1];
  if (!url.startsWith("sb:")) {
    try {
      path = decodeURIComponent(path);
    } catch {
      return null;
    }
  }
  return path.split("/").some((p) => p === "" || p === "." || p === "..") ? null : path;
}

const PAGE = 500;

/** Every file under `folder`, however deep and however many. */
export async function filesUnder(store: FileStore, bucket: string, folder: string, max = 200_000): Promise<string[]> {
  const out: string[] = [];
  const queue = [folder];
  while (queue.length && out.length < max) {
    const dir = queue.shift() as string;
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await store.from(bucket).list(dir, { limit: PAGE, offset });
      if (error || !data) break;
      for (const entry of data) (entry.id ? out : queue).push(`${dir}/${entry.name}`); // a folder has no id
      if (data.length < PAGE) break;
    }
  }
  return out;
}

export async function removeFiles(store: FileStore, bucket: string, paths: readonly string[]): Promise<number> {
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const { data, error } = await store.from(bucket).remove(batch);
    if (!error) removed += data?.length ?? 0;
  }
  return removed;
}

export interface Swept {
  removed: number;
  /** found, but not removed */
  left: number;
  perBucket: Record<string, number>;
}

/** Remove what an account uploaded: its own folders, and `extra` (files that are kept by conversation or Space instead). */
export async function sweepAccount(store: FileStore, uid: string, extra: Readonly<Record<string, readonly string[]>> = {}): Promise<Swept> {
  const out: Swept = { removed: 0, left: 0, perBucket: {} };
  if (!/^[0-9a-f-]{36}$/i.test(uid)) return out; // never a folder name that could mean more than one account
  const jobs = [...OWN_FOLDER_BUCKETS.map((bucket) => [bucket, () => filesUnder(store, bucket, uid)] as const), ...Object.entries(extra).map(([bucket, paths]) => [bucket, async () => [...paths]] as const)];
  for (const [bucket, find] of jobs) {
    try {
      const paths = await find();
      if (!paths.length) continue;
      const n = await removeFiles(store, bucket, paths);
      out.removed += n;
      out.left += Math.max(0, paths.length - n);
      if (n) out.perBucket[bucket] = (out.perBucket[bucket] ?? 0) + n;
    } catch {
      /* the other buckets still get their turn */
    }
  }
  return out;
}
