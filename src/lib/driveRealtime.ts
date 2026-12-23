"use client";

// Realtime vault updates (1.58.0): subscribe to my own vault_files /
// vault_shares rows so uploads, shares and deletes made in another Nexus
// surface (chat, Snap, the other Drive app) appear live instead of on the
// next manual reload. Requires the tables in the supabase_realtime
// publication (migration 20261222235945_vault_realtime.sql); until that is
// applied the subscription simply never fires and every surface keeps its
// existing reload behaviour — fail-soft by design.

import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

/** Call `onChange` (debounced) whenever my vault files or shares change. */
export function useVaultRealtime(userId: string | null | undefined, onChange: () => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        cb.current();
      }, 450);
    };
    const ch = supabase
      .channel(`vault-live:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_files", filter: `owner_id=eq.${userId}` }, fire)
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_shares", filter: `owner_id=eq.${userId}` }, fire)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [userId]);
}
