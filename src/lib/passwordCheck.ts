"use client";

import { createClient } from "@supabase/supabase-js";
import { errorText } from "./supabase";

export type PasswordCheck = { ok: true } | { ok: false; wrong: boolean; message: string };

/**
 * Is this the account's password? Asked with a sign-in of its own, which is ended again straight away.
 *
 * `supabase.auth.signInWithPassword` answers the same question, but it also puts a new session in the place of the one
 * the app is using. On an account with two-step sign-in the new one hasn't passed the second step: the app would ask
 * for the code again, and Supabase would end it as soon as a code is entered in any other Nexus app (see mfaRule.ts).
 */
export async function checkPassword(email: string, password: string): Promise<PasswordCheck> {
  const asker = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "nexus-password-check" },
  });
  const { error } = await asker.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, wrong: /invalid login/i.test(error.message), message: errorText(error) };
  await asker.auth.signOut({ scope: "local" }).catch(() => undefined);
  return { ok: true };
}
