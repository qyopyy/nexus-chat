"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { REPORT_REASONS, fileReport, type ReportReason } from "@/lib/adminTools";
import { supabase } from "@/lib/supabase";

/**
 * Report control for public share pages (Acetate shares, Drive shares opened
 * in the browser). Reports land in the same staff queue as in-app reports.
 * Signed-out visitors can't file (the queue is account-based), so they get
 * the sign-in and support routes instead — the button is honest about that.
 */
export default function ReportShareButton({ contentKind, contentRef, dark = true }: { contentKind: string; contentRef: string; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    if (signedIn === null) {
      const { data } = await supabase.auth.getUser();
      setSignedIn(!!data.user);
    }
  };

  const pick = async (reason: ReportReason) => {
    setBusy(true);
    const ok = await fileReport(reason, "", { contentKind, contentRef });
    setBusy(false);
    if (ok) setDone(true);
  };

  const base = dark ? "text-white/50 hover:text-white" : "text-black/50 hover:text-black";
  const panel = dark ? "border-white/15 bg-white/[.04]" : "border-black/10 bg-black/[.03]";

  if (done)
    return (
      <p className={`text-xs ${dark ? "text-white/60" : "text-black/60"}`}>
        Reported — thanks. The Nexus team reviews reports within 24 hours. <a className="underline" href="/guidelines">Community Guidelines</a>
      </p>
    );

  return (
    <div className="text-left">
      <button type="button" onClick={() => void toggle()} className={`inline-flex items-center gap-1.5 text-xs font-medium ${base}`}>
        <Flag className="size-3.5" /> Report this content
      </button>
      {open && (
        <div className={`mt-2 max-w-xs rounded-xl border p-2 ${panel}`}>
          {signedIn === false ? (
            <p className={`px-1 py-1 text-xs leading-relaxed ${dark ? "text-white/70" : "text-black/70"}`}>
              Reports need a Nexus account so the team can follow up.{" "}
              <a className="underline" href="/login">
                Sign in
              </a>{" "}
              to report, or email{" "}
              <a className="underline" href="mailto:owner@qyopy.hu">
                owner@qyopy.hu
              </a>
              . See the{" "}
              <a className="underline" href="/guidelines">
                Community Guidelines
              </a>
              .
            </p>
          ) : (
            REPORT_REASONS.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={busy || signedIn === null}
                onClick={() => void pick(r.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs disabled:opacity-40 ${dark ? "text-white/85 hover:bg-white/10" : "text-black/85 hover:bg-black/[.06]"}`}
              >
                <Flag className="size-3" /> {r.label}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
