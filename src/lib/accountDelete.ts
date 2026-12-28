"use client";

// Deleting a Nexus account, for every app that offers it (1.110.0). The
// account goes first and its files after that. It used to be the other way
// round, so a mistyped username, or a server that still had members, left
// the account in place with all of its files gone.

import { sweepAccount, type FileStore } from "./accountFiles";
import { supabase } from "./supabase";

const GENERAL = "The account couldn’t be deleted. Check your connection and try again. Nothing was removed.";

/** Throws with what to say when the account is still there. */
export async function deleteAccount(confirm: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const uid = data.session?.user.id;
  if (!token || !uid) throw new Error("Sign in again, then delete the account.");
  const res = await fetch("/api/account/delete", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ confirm }) }).catch(() => null);
  const answer = (await res?.json().catch(() => null)) as { deleted?: boolean; error?: string } | null;
  if (res?.ok && answer?.deleted) return;
  if (res?.status === 409) throw new Error(answer?.error || GENERAL);
  if (!res || res.status >= 500) {
    // No answer, or the server gave up on the way (removing many files takes a while): it may have been done all the same.
    const { error } = await supabase.auth.getUser(token);
    if (error && /not.?found|does not exist/i.test(`${error.code ?? ""} ${error.message}`)) return;
  }
  // This Nexus can't do it on the server (no service key): the database does, and the files go with the session that is
  // still good for a while.
  const { error } = await supabase.rpc("delete_my_account", { p_confirm: confirm });
  if (error) {
    const e = error as { code?: string; message?: string };
    throw new Error(e.code === "P0001" && e.message ? e.message : GENERAL);
  }
  await sweepAccount(supabase.storage as unknown as FileStore, uid).catch(() => undefined);
}
