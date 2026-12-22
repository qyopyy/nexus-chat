import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Storage cleanup for in-app account deletion (Apple 5.1.1(v) / Google
 * account-deletion requirement).
 *
 *   POST /api/account/delete
 *   Authorization: Bearer <the caller's own Supabase access token>
 *
 * The database side of deletion already lives in the delete_my_account RPC:
 * it verifies the typed username, refuses owners/staff edge cases, deletes
 * owned empty servers and finally deletes the auth.users row, which cascades
 * the profile and every user-owned row. What SQL can't reach is Storage —
 * so this route removes the caller's uploaded objects first.
 *
 * Safety: the caller is identified ONLY from their verified access token,
 * and deletion is scoped to objects under their own `${uid}/` prefix in the
 * known user buckets. There is no parameter that could point it at anyone
 * else. The client calls this BEFORE the RPC (after the RPC the token's
 * user no longer exists), then runs the RPC, then signs out.
 *
 * Uses SUPABASE_SERVICE_ROLE_KEY, the same server setup the daily-stats
 * route already relies on. Without it the route answers 503 and the client
 * falls back to removing its own Drive files client-side before the RPC.
 */
const BUCKETS = ["user-vault", "avatars", "acetate", "shield-vault", "nexus-drops", "untitled", "nexus-status", "sounds", "nexus-cloud", "emojis"];
const MAX_OBJECTS = 5000;

type StorageDb = {
  storage: {
    from: (bucket: string) => {
      list: (path: string, opts: { limit: number }) => Promise<{ data: { id: string | null; name: string }[] | null; error: unknown }>;
      remove: (paths: string[]) => Promise<{ data: unknown[] | null; error: unknown }>;
    };
  };
};

async function removeUserObjects(db: StorageDb, bucket: string, uid: string): Promise<number> {
  let removed = 0;
  // Objects live at `${uid}/${id}/${name}` (two levels) or `${uid}/${name}`.
  const queue: string[] = [uid];
  const paths: string[] = [];
  while (queue.length && paths.length < MAX_OBJECTS) {
    const dir = queue.shift()!;
    const { data, error } = await db.storage.from(bucket).list(dir, { limit: 1000 });
    if (error || !data) continue;
    for (const entry of data) {
      const full = `${dir}/${entry.name}`;
      if (entry.id) paths.push(full);
      else queue.push(full); // folder placeholder (id is null)
    }
  }
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const { data, error } = await db.storage.from(bucket).remove(batch);
    if (!error) removed += data?.length ?? 0;
  }
  return removed;
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return NextResponse.json({ error: "account deletion storage cleanup is not configured on the server" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) {
    return NextResponse.json({ error: "sign in first" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const asUser = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "session not valid" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let removed = 0;
  const perBucket: Record<string, number> = {};
  for (const bucket of BUCKETS) {
    const n = await removeUserObjects(db, bucket, uid).catch(() => 0);
    if (n > 0) perBucket[bucket] = n;
    removed += n;
  }
  return NextResponse.json({ ok: true, removed, perBucket }, { headers: { "Cache-Control": "no-store" } });
}
