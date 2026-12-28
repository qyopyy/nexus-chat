"use client";

/**
 * Demo-account gate hook (1.106.0). The public demo account
 * (test2@example.com — the one in the App Store review notes) must
 * never see staff surfaces, whatever role its profile carries: it is
 * a shared, published credential. Components that render an Admin
 * entry, the Founder tab or the ping tester ask this hook and hide.
 * The decision itself lives in demoAccount.ts (pure, tested); this
 * hook only reads the current session's email.
 */

import { useEffect, useState } from "react";
import { isDemoEmail, staffSurfacesHidden } from "./demoAccount.ts";
import { supabase } from "./supabase.ts";

/** True while the signed-in account is the shared demo account (1.110.0: drives the reviewer tour on Home). */
export function useIsDemoAccount(): boolean {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setDemo(isDemoEmail(data.session?.user?.email));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setDemo(isDemoEmail(s?.user?.email));
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return demo;
}

export function useStaffSurfacesHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setHidden(staffSurfacesHidden(data.session?.user?.email));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setHidden(staffSurfacesHidden(s?.user?.email));
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return hidden;
}
