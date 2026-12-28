"use client";

// 999 Studio (1.110.0) — "Protect in Shield 360": the finished song, straight
// from the studio into Nexus Shield 360 (lib/dawShield.ts). Reached from the
// studio menu and from Export.

import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, ShieldCheck } from "lucide-react";
import { contentEndStep, stepsToSec } from "@/lib/daw";
import { isIosDevice, type Studio } from "./dawUi";
import { exportRange } from "@/lib/dawExport";
import { writeProjectFile } from "@/lib/dawProjectFile";
import { type Protected, protectSong, shieldEntries, shieldError, shieldRoom } from "@/lib/dawShield";
import { type ShieldEntry, shieldState } from "@/lib/dawShieldRules";
import { getClipBlob } from "@/lib/dawStore";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { Sheet } from "./DawDialogs";
import { SignInNote } from "./DawDrive";
import { Switch } from "./Knob";

const SHIELD_URL = "/distro/app#shield";
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const inApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

export function ShieldSheet({ studio, name, onClose }: { studio: Studio; /** the artist name to start with */ name: string; onClose: () => void }) {
  const { project, engine, userId } = studio;
  const [entries, setEntries] = useState<ShieldEntry[] | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [artist, setArtist] = useState(name);
  const [withFile, setWithFile] = useState(true);
  const [step, setStep] = useState<{ text: string; share: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Protected | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const guest = studio.guest;
  const mine = studio.share.role === "owner";
  const songId = project.id;
  useEffect(() => {
    if (guest || !mine) return;
    let dead = false;
    shieldEntries(userId, songId).then(
      (e) => !dead && setEntries(e),
      () => !dead && setEntries([]),
    );
    shieldRoom(userId, inApp()).then(
      (r) => !dead && setRoom(r),
      (e) => !dead && setError(e instanceof Error ? e.message : "Shield 360 didn’t answer."),
    );
    return () => {
      dead = true;
    };
  }, [guest, mine, songId, userId]);

  const empty = contentEndStep(project) <= 0;
  const state = entries ? shieldState(entries, project.updatedAt) : null;
  const last = entries?.[0] ?? null;
  const length = stepsToSec(contentEndStep(project), project.bpm);

  const run = async () => {
    if (step) return;
    setError(null);
    setStep({ text: "Rendering the song…", share: null });
    try {
      const { from, to } = exportRange(project, "song");
      const mix = await engine.render(project, { fromStep: from, toStep: to });
      setStep({ text: "Packing the project file…", share: null });
      const file = withFile ? (await writeProjectFile(await studio.toPack(), { getClip: getClipBlob, appVersion: NEXUS_RELEASE.version })).blob : null;
      const got = await protectSong({ userId, project, artist: artist.trim().slice(0, 120), mix, projectFile: file, onStep: (text, share) => alive.current && setStep({ text, share }) });
      if (!alive.current) return;
      setDone(got);
      setEntries((l) => [got.entry, ...(l ?? [])]);
    } catch (e) {
      if (alive.current) setError(shieldError(e));
    } finally {
      if (alive.current) setStep(null);
    }
  };

  const open = (
    <a className="dw-btn" href={SHIELD_URL} target="_blank" rel="noopener">
      <ExternalLink size={15} /> Open Shield 360
    </a>
  );
  const pct = step?.share === null || step?.share === undefined ? null : Math.min(100, Math.round(step.share * 100));
  return (
    <Sheet title="Protect in Shield 360" onClose={step ? () => undefined : onClose}>
      <div className="dw-form dw-shield" data-shield>
        <p>Nexus learns how “{project.name}” sounds, keeps the master in your private vault and puts today’s date on it. After that nobody else can post it in chats, videos, Spaces or releases on Nexus.</p>
        {guest ? (
          <SignInNote what="Shield 360 needs a Nexus account: the song is registered to you." onSignIn={studio.signIn} />
        ) : !mine ? (
          <p className="dw-notice">This song belongs to {studio.share.ownerName}. Only its owner can protect it.</p>
        ) : done ? (
          <div className="dw-published" role="status" data-shield-done>
            <p>
              <Check size={16} /> <span>“{project.name}” is protected.</span>
            </p>
            <p className="dw-dim">
              {done.entry.sealed ? `Sealed on ${day(done.entry.at)} with the date of Nexus’s server.` : "It is registered. The dated seal didn’t go through: add it in Shield 360, under the song."}
              {done.proof ? " Its project file is there as proof that you made it." : withFile ? " Its project file is over 25 MB, so it was left out. Keep a copy of it yourself." : ""}
            </p>
            <div className="dw-drive-acts">{open}</div>
          </div>
        ) : (
          <>
            {state === null ? (
              <p className="dw-dim">Looking it up…</p>
            ) : (
              <p data-shield-state={state} className={state === "changed" ? "dw-shield-behind" : "dw-privacy-now"}>
                {state === "none" || !last ? "Not protected yet." : state === "current" ? `Protected on ${day(last.at)}, as it is now.` : `Protected on ${day(last.at)}. You have changed the song since, and this version isn’t protected yet.`}
              </p>
            )}
            {room ? (
              <p className="dw-notice" data-shield-room>
                {room}
              </p>
            ) : (
              <>
                <label className="dw-field">
                  <span>Artist</span>
                  <input className="dw-input" value={artist} maxLength={120} onChange={(e) => setArtist(e.target.value)} disabled={!!step} placeholder="The name you release under" />
                </label>
                <label className="dw-check">
                  <Switch on={withFile} label="Keep the project file with it as proof" onChange={(on) => !step && setWithFile(on)} />
                  <span>
                    Keep the project file with it as proof
                    <small>Every track and take{studio.locked ? ", still locked" : ""}. Whoever made a song has its tracks.</small>
                  </span>
                </label>
                {studio.locked ? <p className="dw-dim">Shield 360 has to hear the song to recognise it. The master in your vault is private to your account, but not locked with this song’s PIN or password.</p> : null}
                {step ? (
                  <div className="dw-drive-job" role="status" data-shield-job>
                    <ShieldCheck size={17} />
                    <span>{step.text}</span>
                    <b>{pct === null ? "" : `${pct}%`}</b>
                    <span className="dw-drive-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
                      <i style={{ transform: `scaleX(${(pct ?? 3) / 100})` }} />
                    </span>
                  </div>
                ) : (
                  <button type="button" className="dw-btn dw-btn-primary dw-btn-big" onClick={() => void run()} disabled={empty || state === null} data-shield-go>
                    <ShieldCheck size={17} /> {state === "changed" ? "Protect this version too" : state === "current" ? "Protect it again" : "Protect this song"}
                  </button>
                )}
                {step && isIosDevice() ? <p className="dw-dim">Keep the studio open until it is done.</p> : null}
                {empty ? <p className="dw-dim">The song is empty. There is nothing to protect yet.</p> : length < 5 ? <p className="dw-dim">A song this short is hard to recognise later. A few bars more and Shield 360 knows it anywhere.</p> : null}
              </>
            )}
            {last && !step ? <div className="dw-drive-acts">{open}</div> : null}
          </>
        )}
        {error ? <p className="dw-error">{error}</p> : null}
      </div>
    </Sheet>
  );
}
