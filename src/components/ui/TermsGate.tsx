"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { recordTermsAcceptance, termsAccepted, TERMS_VERSION } from "@/lib/contentFilter";
import { useApp } from "@/store/app";
import Sheet from "./Sheet";

/**
 * One-time Terms + Community Guidelines prompt for accounts created before
 * acceptance was recorded at sign-up (and whenever the terms version bumps).
 * New accounts accept in the sign-up form, which stamps the same record, so
 * they never see this. Accepting writes terms_acceptance {version, at} to
 * the auth user's metadata. Mounted in several AppShell layouts — the shared
 * store guarantees only one instance ever prompts.
 */
const useTermsGate = create<{ state: "unknown" | "needed" | "ok" }>(() => ({ state: "unknown" }));

// AppShell mounts this in several layout branches; exactly one live instance
// may own the prompt.
let ownerClaimed = false;

export default function TermsGate() {
  const userId = useApp((s) => s.userId);
  const state = useTermsGate((s) => s.state);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isOwner] = useState(() => {
    if (ownerClaimed) return false;
    ownerClaimed = true;
    return true;
  });
  useEffect(
    () => () => {
      if (isOwner) ownerClaimed = false;
    },
    [isOwner],
  );

  useEffect(() => {
    if (!userId || useTermsGate.getState().state !== "unknown") return;
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!live || !data.user) return;
      useTermsGate.setState({ state: termsAccepted(data.user.user_metadata) ? "ok" : "needed" });
    });
    return () => {
      live = false;
    };
  }, [userId]);

  if (!isOwner || state !== "needed") return null;

  const accept = async () => {
    setBusy(true);
    const ok = await recordTermsAcceptance();
    setBusy(false);
    if (ok) useTermsGate.setState({ state: "ok" });
    else setFailed(true);
  };

  return (
    <Sheet open onClose={() => {}}>
      <div className="space-y-3 p-1 text-txt">
        <div className="flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="size-5 text-accent" /> Our community rules
        </div>
        <p className="text-sm leading-relaxed text-sub">
          Nexus has <b className="text-txt">zero tolerance</b> for abusive or objectionable content. To keep using Nexus, please accept the{" "}
          <a href="/guidelines" target="_blank" rel="noreferrer" className="text-accent underline">
            Terms & Community Guidelines
          </a>{" "}
          and{" "}
          <a href="/privacy" target="_blank" rel="noreferrer" className="text-accent underline">
            Privacy Policy
          </a>
          . You can report any message, profile or post to the team, and block anyone from your profile or Settings → Privacy & Safety.
        </p>
        <p className="text-xs text-faint">Guidelines version {TERMS_VERSION} · Accepting records the date on your account.</p>
        {failed && <p className="text-sm text-dnd">Couldn&apos;t save that — check your connection and try again.</p>}
        <button disabled={busy} onClick={() => void accept()} className="w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-white disabled:opacity-40">
          {busy ? "Saving…" : "I agree — continue"}
        </button>
      </div>
    </Sheet>
  );
}
