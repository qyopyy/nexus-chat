"use client";

import { useEffect, useState } from "react";
import { Bug, CheckCircle2, ClipboardList, Lightbulb, RefreshCw, Send, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import {
  buildTicketPayload,
  loadSubmissions,
  makeSubmission,
  saveSubmissions,
  submissionStatusLabel,
  validateSubmission,
  SUBMISSION_SURFACES,
  type Submission,
  type SubmissionKind,
} from "@/lib/aiSubmissions";
import { cn } from "@/lib/utils";
import CommunityBoard from "./CommunityBoard";

type Health = { ok: boolean; db: string; build: string; latencyMs?: number } | null;
export type AiHelpTab = "bug" | "update" | "check" | "community";

/**
 * Nexus AI → Updates & issues (1.58.0). Bug reports and update ideas go
 * into the real support-ticket queue; "Check issues" reads the live
 * /api/health endpoint + the shipped release notes + the device-local
 * submission list. Statuses are honest: a submission is "Sent · ticket #N"
 * or "Saved on this device" — there is no per-user staff-status API, so
 * none is invented.
 */
export default function AiHelpPanel({ myName, initialKind, initialTab }: { myName: string; initialKind?: SubmissionKind; initialTab?: AiHelpTab }) {
  const [tab, setTab] = useState<AiHelpTab>(initialTab ?? initialKind ?? "check");
  const [kind, setKind] = useState<SubmissionKind>(initialKind ?? "bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [expected, setExpected] = useState("");
  const [surface, setSurface] = useState<string>(SUBMISSION_SURFACES[0]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [subs, setSubs] = useState<Submission[]>([]);
  const [health, setHealth] = useState<Health>(null);
  const [healthAt, setHealthAt] = useState<number>(0);

  useEffect(() => {
    setSubs(loadSubmissions());
    // An explicit initialTab wins: "Check issues" from the AI chat used to
    // land on the bug form because the parent always passed a default
    // initialKind of "bug" and this effect forced the tab to it.
    if (initialTab) {
      setTab(initialTab);
      if (initialTab === "bug" || initialTab === "update") setKind(initialTab);
    } else if (initialKind) {
      setTab(initialKind);
      setKind(initialKind);
    }
  }, [initialKind, initialTab]);

  const loadHealth = async () => {
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      const j = (await r.json()) as Health;
      setHealth(j);
    } catch {
      setHealth({ ok: false, db: "unreachable", build: "?" });
    }
    setHealthAt(Date.now());
  };
  useEffect(() => {
    void loadHealth();
  }, []);

  const submit = async () => {
    const err = validateSubmission({ kind, title, body });
    if (err) {
      setNote(err);
      return;
    }
    setBusy(true);
    setNote(null);
    let status: "sent" | "device" = "device";
    let ticketNo: number | undefined;
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (user?.email && data.session?.access_token) {
        const payload = buildTicketPayload(
          { kind, title, body, surface: kind === "bug" ? surface : undefined, expected: kind === "bug" ? expected : undefined },
          { name: myName || user.email.split("@")[0], email: user.email },
        );
        const r = await fetch("/api/support/ticket", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify(payload),
        });
        if (r.ok) {
          const j = (await r.json()) as { ticket_no?: number };
          status = "sent";
          ticketNo = j.ticket_no;
        }
      }
    } catch {
      /* stays device-local */
    }
    const sub = makeSubmission(
      { kind, title: title.trim(), body: body.trim(), surface: kind === "bug" ? surface : undefined, expected: kind === "bug" ? expected.trim() || undefined : undefined },
      status,
      ticketNo,
    );
    const next = [sub, ...loadSubmissions()];
    saveSubmissions(next);
    setSubs(next);
    setTitle("");
    setBody("");
    setExpected("");
    setBusy(false);
    setNote(status === "sent" ? `Sent to the team — ticket #${ticketNo}. It's listed under Check issues.` : "Saved on this device — sending needs a signed-in email, so it hasn't reached the team yet.");
    setTab("check");
  };

  const tabBtn = (id: AiHelpTab, label: string, icon: React.ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => {
        setTab(id);
        // Tab and form kind are the same choice: switching to "Report
        // issue" via this row used to leave `kind` on "update", so the
        // form below (and the ticket it sent) stayed an update.
        if (id === "bug" || id === "update") setKind(id);
      }}
      className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition", tab === id ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-4">
      <div className="flex gap-1.5 rounded-full bg-side p-1">
        {tabBtn("bug", "Report issue", <Bug className="size-3.5" />)}
        {tabBtn("update", "Send update", <Lightbulb className="size-3.5" />)}
        {tabBtn("check", "Check issues", <ClipboardList className="size-3.5" />)}
        {tabBtn("community", "Community", <Users className="size-3.5" />)}
      </div>

      {tab === "community" && <CommunityBoard />}

      {(tab === "bug" || tab === "update") && (
        <div className="flex flex-col gap-3 rounded-3xl bg-side p-4">
          <div className="flex gap-1.5 self-start rounded-full bg-black/20 p-1">
            {(["bug", "update"] as SubmissionKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setTab(k);
                }}
                className={cn("rounded-full px-3 py-1 text-xs font-bold", kind === k ? "bg-accent text-white" : "text-sub")}
              >
                {k === "bug" ? "🐛 Bug / issue" : "💡 Update / idea"}
              </button>
            ))}
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder={kind === "bug" ? "Title — e.g. Calls drop when I switch tabs" : "Title — e.g. Add a dark theme to Drive"}
            aria-label="Title"
            className="rounded-2xl bg-chat px-4 py-3 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
          {kind === "bug" && (
            <select value={surface} onChange={(e) => setSurface(e.target.value)} aria-label="Where did it happen?" className="rounded-2xl bg-chat px-4 py-3 text-sm outline-none">
              {SUBMISSION_SURFACES.map((s) => (
                <option key={s} value={s}>
                  Where: {s}
                </option>
              ))}
            </select>
          )}
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={4}
            placeholder={kind === "bug" ? "What happened? Steps to make it happen help a lot…" : "What should Nexus do? The more detail, the better…"}
            aria-label={kind === "bug" ? "What happened" : "Details"}
            className="resize-none rounded-2xl bg-chat px-4 py-3 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
          {kind === "bug" && (
            <textarea
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="What did you expect instead? (optional)"
              aria-label="What did you expect"
              className="resize-none rounded-2xl bg-chat px-4 py-3 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
            />
          )}
          <p className="text-xs leading-relaxed text-sub">
            {kind === "bug"
              ? "Goes into the team's support queue as a bug ticket. Nexus AI itself runs on your device — sending is the only step that leaves it."
              : "Goes into the team's support queue tagged as a Nexus AI update."}
          </p>
          {note && <p className="rounded-xl bg-black/25 px-3 py-2 text-xs">{note}</p>}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-accent/85 disabled:opacity-40"
          >
            <Send className="size-4" /> {busy ? "Sending…" : kind === "bug" ? "Send bug report" : "Send update"}
          </button>
        </div>
      )}

      {tab === "check" && (
        <div className="flex flex-col gap-4">
          {/* The submit success/failure note is set right before switching
              to this tab — it used to render only inside the form tab, so
              the confirmation was never actually seen. */}
          {note && <p className="rounded-xl bg-black/25 px-3 py-2 text-xs">{note}</p>}
          <div className="rounded-3xl bg-side p-4">
            <div className="flex items-center gap-2">
              <span className={cn("size-2.5 rounded-full", health == null ? "bg-sub" : health.ok ? "bg-online" : "bg-dnd")} />
              <span className="font-bold">{health == null ? "Checking live status…" : health.ok ? "Nexus is up" : "Nexus reports a problem"}</span>
              <button type="button" onClick={() => void loadHealth()} className="ml-auto grid size-8 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label="Refresh status">
                <RefreshCw className="size-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-sub">
              {health
                ? `Version ${NEXUS_RELEASE.version} · build ${health.build} · database ${health.db}${health.latencyMs != null ? ` · health check ${health.latencyMs} ms` : ""}${healthAt ? ` · checked ${new Date(healthAt).toLocaleTimeString()}` : ""}`
                : "Reading /api/health…"}
            </p>
            <div className="mt-3 border-t border-black/20 pt-3">
              <div className="text-xs font-bold tracking-wide text-sub uppercase">Latest release — what's new & fixed</div>
              <ul className="mt-1.5 flex flex-col gap-1 text-sm">
                {NEXUS_RELEASE.items.slice(0, 5).map((i) => (
                  <li key={i.title} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-online" /> <span>{i.title}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-sub">Full timeline lives in the Updates tab. If your issue isn't listed as fixed, report it above — it lands in the same queue staff work from.</p>
            </div>
          </div>

          <div className="rounded-3xl bg-side p-4">
            <div className="text-xs font-bold tracking-wide text-sub uppercase">My submissions (this device)</div>
            {subs.length === 0 ? (
              <p className="mt-2 text-sm text-sub">Nothing yet. Bugs and update ideas you send from here will be listed with their ticket numbers.</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-black/20">
                {subs.map((s) => (
                  <li key={s.id} className="py-2.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span>{s.kind === "bug" ? "🐛" : "💡"}</span>
                      <span className="min-w-0 flex-1 truncate">{s.title}</span>
                      <span className="shrink-0 text-xs text-sub">{new Date(s.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className={cn("mt-0.5 text-xs", s.status === "sent" ? "text-online" : "text-sub")}>{submissionStatusLabel(s)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
