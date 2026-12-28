import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { attachmentPath, sweepAccount, type FileStore } from "@/lib/accountFiles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * In-app account deletion (Apple 5.1.1(v) / Google's account-deletion rule).
 *
 *   POST /api/account/delete   { "confirm": "<the caller's username>" }
 *   Authorization: Bearer <the caller's own Supabase access token>
 *
 * 1. The delete_my_account function runs as the caller: it checks the typed
 *    username, refuses the owner account and people who still own a server
 *    with members, and deletes the auth.users row, which takes the profile
 *    and every row of theirs with it.
 * 2. Only when that has worked, their files are removed from Storage, which
 *    SQL can't reach.
 *
 * The order matters. Until 1.110.0 the files went first, so when step 1 then
 * said no, the account stayed and everything in it was gone.
 *
 * The caller is known only from their verified token, and files are found by
 * their own id. Nothing in the request can point at anyone else.
 */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "account deletion is not configured on the server" }, 503);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "sign in first" }, 401);
  const asUser = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) return json({ error: "session not valid" }, 401);

  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  const confirm = typeof body?.confirm === "string" ? body.confirm.slice(0, 100) : null;
  // A page from before 1.110.0 asks for the files first and deletes the account itself afterwards. Whether that will
  // work isn't known here, so nothing is removed.
  if (confirm === null) return json({ ok: true, removed: 0, perBucket: {} });

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Chat attachments and Space music lie in folders of the conversation and the Space. Once the account is gone nothing
  // says any more which of them were theirs, so they are looked up now.
  const attachments = new Set<string>();
  for (let from = 0; from < 100_000; from += 1000) {
    const { data } = await db.from("messages").select("attachment_url").eq("author_id", uid).not("attachment_url", "is", null).order("id").range(from, from + 999);
    for (const row of (data ?? []) as { attachment_url: unknown }[]) {
      const path = attachmentPath(row.attachment_url);
      if (path) attachments.add(path);
    }
    if (!data || data.length < 1000) break;
  }

  const { error } = await asUser.rpc("delete_my_account", { p_confirm: confirm });
  if (error) return json({ error: error.code === "P0001" ? error.message : "The account couldn’t be deleted. Try again in a moment. Nothing was removed." }, 409);

  const swept = await sweepAccount(db.storage as unknown as FileStore, uid, { attachments: [...attachments] });
  if (swept.left) console.error(`account ${uid} was deleted, but ${swept.left} of its files are still in Storage`);
  return json({ ok: true, deleted: true, ...swept });
}
