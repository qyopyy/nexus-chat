"use client";

// 999 Studio and Nexus Drive (1.110.0) — the pieces every screen that saves
// to Drive shares: the upload with its progress and a way to stop it, what
// is said once the file is there, and the note for someone who has no
// account yet. The sheets built from them are in DawDriveSheets.tsx.

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, CloudUpload, Copy, Link2, LogIn, X } from "lucide-react";
import { isSong } from "@/lib/snapSong";
import { type DriveSave, type DriveSaved, isDriveCancel, linkToDriveFile, saveToDrive } from "@/lib/dawDrive";

export interface DriveJob {
  label: string;
  /** 0..1 of the upload */
  ratio: number;
  cancel: () => void;
}

/** One upload to Drive at a time. `save` answers null when the person stopped it, and throws with something to tell them when it failed. */
export function useDriveSave(userId: string) {
  const [job, setJob] = useState<DriveJob | null>(null);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => ctl.current?.abort(), []);
  const save = useCallback(
    async (file: Omit<DriveSave, "userId" | "signal" | "onProgress">): Promise<DriveSaved | null> => {
      const c = new AbortController();
      ctl.current = c;
      setJob({ label: `Saving ${file.name} to Nexus Drive`, ratio: 0, cancel: () => c.abort() });
      try {
        return await saveToDrive({ ...file, userId, signal: c.signal, onProgress: (sent, total) => setJob((j) => (j ? { ...j, ratio: total > 0 ? sent / total : 0 } : j)) });
      } catch (e) {
        if (isDriveCancel(e)) return null;
        throw e;
      } finally {
        if (ctl.current === c) ctl.current = null;
        setJob(null);
      }
    },
    [userId],
  );
  return { job, save };
}

export function DriveProgress({ job }: { job: DriveJob }) {
  const pct = Math.min(100, Math.round(job.ratio * 100));
  return (
    <div className="dw-drive-job" role="status" data-drive-job>
      <CloudUpload size={17} />
      <span>{job.label}</span>
      <b>{pct}%</b>
      <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={job.cancel} aria-label="Stop saving to Nexus Drive">
        <X size={15} />
      </button>
      <span className="dw-drive-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ transform: `scaleX(${pct / 100})` }} />
      </span>
    </div>
  );
}

/** The file is in Drive: where, and a link to it for whoever should hear it. */
/** Inside the iPhone app of 999 Studio there is no Snap to open. */
const inOwnApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

export function DriveResult({ done, onDismiss }: { done: DriveSaved; onDismiss?: () => void }) {
  /** a mix, not a video, a picture or a project file */
  const filmable = isSong({ name: done.file.name, mime: done.file.mime ?? null });
  const [link, setLink] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "making" | "copied" | "manual">("idle");
  const [error, setError] = useState<string | null>(null);
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      window.setTimeout(() => setState((s) => (s === "copied" ? "idle" : s)), 1800);
    } catch {
      setState("manual");
    }
  };
  const make = async () => {
    setState("making");
    setError(null);
    try {
      const url = await linkToDriveFile(done.file.id);
      setLink(url);
      await copy(url);
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "The link couldn’t be made. Try again.");
    }
  };
  return (
    <div className="dw-published dw-drive-done" role="status" data-drive-done>
      <p>
        <Check size={16} /> <span>{done.file.name} is in your Nexus Drive.</span>
      </p>
      <p className="dw-dim">
        In {done.file.folder}.{done.replaced ? " The earlier copy is in Drive’s Trash, where it can be restored for 30 days." : ""}
      </p>
      {link ? (
        <div className="dw-link">
          <input className="dw-input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link to the file" />
          <button type="button" className="dw-btn" onClick={() => void copy(link)}>
            <Copy size={15} /> {state === "copied" ? "Copied" : "Copy"}
          </button>
        </div>
      ) : (
        <div className="dw-drive-acts">
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => void make()} disabled={state === "making"}>
            <Link2 size={15} /> {state === "making" ? "Making a link…" : "Create a link to it"}
          </button>
          {filmable && !inOwnApp() ? (
            <a className="dw-btn dw-btn-sm" href={`/snap/app?song=${encodeURIComponent(done.file.id)}`} target="_blank" rel="noopener" data-drive-snap>
              <Camera size={15} /> Film to it in Snap
            </a>
          ) : null}
          {onDismiss ? (
            <button type="button" className="dw-btn dw-btn-sm" onClick={onDismiss}>
              Done
            </button>
          ) : null}
        </div>
      )}
      {link ? <p className="dw-dim">Anyone with this link can open the file. Switch it off in Nexus Drive.</p> : null}
      {state === "manual" ? <p className="dw-dim">Copy didn’t work here. Select the link and copy it by hand.</p> : null}
      {error ? <p className="dw-error">{error}</p> : null}
    </div>
  );
}

/** What needs an account, said to someone who uses the studio without one. */
export function SignInNote({ what, onSignIn }: { what: string; onSignIn: () => void }) {
  return (
    <div className="dw-signin-note-box" data-needs-account>
      <p>{what} Your songs stay on this device and can come with you when you sign in.</p>
      <button type="button" className="dw-btn dw-btn-primary" onClick={onSignIn}>
        <LogIn size={16} /> Sign in with Nexus
      </button>
    </div>
  );
}
