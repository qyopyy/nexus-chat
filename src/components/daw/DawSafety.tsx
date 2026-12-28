"use client";

// 999 Studio (1.111.0) — reporting and blocking, wherever someone meets
// another person's work: a preset in the library or sent to them, a song
// shared with them, a name on a song. One sheet for all of them.

import { useState } from "react";
import { Ban, Check, Flag } from "lucide-react";
import { type Reason, type ReportTarget, REASONS, blockPerson, sendReport } from "@/lib/dawSafety";
import { Sheet } from "./DawDialogs";

const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/**
 * @param more what else can be done with it, above Report and Block
 * @param onBlocked the person is blocked: take what is theirs off the screen
 */
export function SafetySheet({ target, userId, more, onBlocked, onClose }: { target: ReportTarget; userId: string; more?: React.ReactNode; onBlocked: (id: string) => void; onClose: () => void }) {
  const [view, setView] = useState<"menu" | "report" | "sent" | "block">("menu");
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = target.ownerName;

  const run = async (job: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(said(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  const report = () =>
    run(async () => {
      if (!reason) return;
      await sendReport(target, reason, details);
      setView("sent");
    }, "The report couldn’t be sent. Try again.");
  const block = () =>
    run(async () => {
      await blockPerson(userId, target.ownerId);
      onBlocked(target.ownerId);
      onClose();
    }, "That person couldn’t be blocked. Try again.");

  const title = view === "report" ? `Report ${target.kind === "person" ? who : `“${target.name}”`}` : view === "sent" ? "Report sent" : view === "block" ? `Block ${who}?` : target.kind === "person" ? who : target.name;
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="dw-form" data-safety={view}>
        {view === "menu" ? (
          <>
            {target.kind !== "person" ? <p className="dw-dim">By {who}.</p> : null}
            <div className="dw-menu-list">
              {more}
              <button type="button" onClick={() => setView("report")} data-safety-report>
                <Flag size={17} /> Report…
              </button>
              <button type="button" className="is-danger" onClick={() => setView("block")} data-safety-block>
                <Ban size={17} /> Block {who}…
              </button>
            </div>
          </>
        ) : null}

        {view === "report" ? (
          <form
            className="dw-form"
            onSubmit={(e) => {
              e.preventDefault();
              void report();
            }}
          >
            <fieldset className="dw-reasons">
              <legend>What is wrong with it?</legend>
              {REASONS.map((r) => (
                <label key={r.id}>
                  <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} />
                  <span>{r.label}</span>
                </label>
              ))}
            </fieldset>
            <label className="dw-field">
              <span>Anything else we should know (optional)</span>
              <textarea className="dw-input" rows={3} maxLength={600} value={details} onChange={(e) => setDetails(e.target.value)} />
            </label>
            <p className="dw-dim">Nexus staff read every report. {who} is not told who sent it.</p>
            {error ? <p className="dw-error">{error}</p> : null}
            <button type="submit" className="dw-btn dw-btn-primary dw-btn-big" disabled={!reason || busy}>
              {busy ? "Sending…" : "Send report"}
            </button>
          </form>
        ) : null}

        {view === "sent" ? (
          <>
            <p className="dw-drive-ok">
              <Check size={17} /> Thank you. Nexus staff will look at it.
            </p>
            <p className="dw-dim">You can also block {who}, so you don’t see what they make.</p>
            <div className="dw-export-actions">
              <button type="button" className="dw-btn dw-btn-primary" onClick={onClose}>
                Done
              </button>
              <button type="button" className="dw-btn" onClick={() => setView("block")}>
                <Ban size={15} /> Block {who}…
              </button>
            </div>
          </>
        ) : null}

        {view === "block" ? (
          <>
            <p>You won’t see their presets or songs here, and neither of you stays on the other’s songs. In Nexus Chat they can’t message, call or add you. They are not told.</p>
            <p className="dw-dim">To undo it: Privacy and security → Blocked people.</p>
            {error ? <p className="dw-error">{error}</p> : null}
            <div className="dw-export-actions">
              <button type="button" className="dw-btn dw-btn-danger" onClick={() => void block()} disabled={busy} data-safety-confirm>
                {busy ? "Blocking…" : `Block ${who}`}
              </button>
              <button type="button" className="dw-btn" onClick={() => setView("menu")} disabled={busy}>
                Cancel
              </button>
            </div>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
