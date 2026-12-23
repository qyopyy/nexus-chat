"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { REPORT_REASONS, fileReport, type ReportReason } from "@/lib/adminTools";
import { supabase } from "@/lib/supabase";

/**
 * Report control for public share pages (Acetate shares, Drive shares opened
 * in the browser). Signed-in reports land in the staff report queue; since
 * the Dec 23 slate, signed-out visitors get a real form too — it files into
 * the support-ticket queue as a safety report (with the share reference), so
 * abuse on public links is reportable without an account.
 */
export default function ReportShareButton({ contentKind, contentRef, dark = true }: { contentKind: string; contentRef: string; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [anonReason, setAnonReason] = useState<ReportReason>("spam");
  const [anonDetails, setAnonDetails] = useState("");
  const [anonEmail, setAnonEmail] = useState("");
  const [anonError, setAnonError] = useState("");

  const submitAnon = async () => {
    setBusy(true);
    setAnonError("");
    try {
      const reasonLabel = REPORT_REASONS.find((r) => r.id === anonReason)?.label ?? anonReason;
      const res = await fetch("/api/support/ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Share page visitor",
          email: anonEmail.trim() || "anonymous@nexusproject.cc",
          category: "safety",
          subject: `[Share report · ${contentKind}] ${reasonLabel}`,
          message: `Public share report\nKind: ${contentKind}\nReference: ${contentRef}\nPage: ${typeof window !== "undefined" ? window.location.href : ""}\nReason: ${reasonLabel}\nDetails: ${anonDetails.trim() || "(none given)"}`,
          website: "",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDone(true);
    } catch {
      setAnonError("Couldn't send — please email owner@qyopy.hu instead.");
    } finally {
      setBusy(false);
    }
  };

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
            <div className="space-y-2 px-1 py-1">
              <p className={`text-xs leading-relaxed ${dark ? "text-white/70" : "text-black/70"}`}>
                No account needed — this goes straight to the Nexus safety team. Or{" "}
                <a className="underline" href="/login">
                  sign in
                </a>{" "}
                to report from your account.
              </p>
              <select
                value={anonReason}
                onChange={(e) => setAnonReason(e.target.value as ReportReason)}
                className={`w-full rounded-lg px-2 py-1.5 text-xs outline-none ${dark ? "bg-white/10 text-white" : "bg-black/[.06] text-black"}`}
                aria-label="Report reason"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
              <textarea
                value={anonDetails}
                onChange={(e) => setAnonDetails(e.target.value.slice(0, 1000))}
                rows={3}
                placeholder="What should the team know? (optional)"
                className={`w-full rounded-lg px-2 py-1.5 text-xs outline-none ${dark ? "bg-white/10 text-white placeholder:text-white/40" : "bg-black/[.06] text-black placeholder:text-black/40"}`}
              />
              <input
                value={anonEmail}
                onChange={(e) => setAnonEmail(e.target.value.slice(0, 120))}
                type="email"
                placeholder="Your email (optional, for follow-up)"
                className={`w-full rounded-lg px-2 py-1.5 text-xs outline-none ${dark ? "bg-white/10 text-white placeholder:text-white/40" : "bg-black/[.06] text-black placeholder:text-black/40"}`}
              />
              {anonError && <p className="text-xs text-red-400">{anonError}</p>}
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitAnon()}
                className="w-full rounded-lg bg-[#e63946] px-2 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                {busy ? "Sending…" : "Send report"}
              </button>
              <p className={`text-[11px] ${dark ? "text-white/45" : "text-black/45"}`}>
                Reports are reviewed against the{" "}
                <a className="underline" href="/guidelines">
                  Community Guidelines
                </a>
                .
              </p>
            </div>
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
