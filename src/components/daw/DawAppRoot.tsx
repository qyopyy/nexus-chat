"use client";

// 999 Studio — app root for /daw/app (2.0).
// Opens on the Nexus Supabase session (the same account as Nexus Chat), or
// without an account (1.111.0): then everything stays on the device and
// belongs to GUEST_ID until someone signs in and takes it with them. Owns
// the project list: device storage first, cloud sync on top when the
// deployment has it switched on (see dawCloud.cloudStatus).
// It also decides how a song is opened: on its own (saved here, uploaded
// in the background) or live with other people (dawCollab) — the owner's
// own song once it is shared, or someone else's song as a collaborator.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { tooLargeNote } from "@/lib/dawBigClip";
import { type DawProject, projectClipIds, serializeProject, uid } from "@/lib/daw";
import { signedInAgain, markForgot } from "@/lib/dawAppLock";
import { facePut } from "@/lib/dawFace";
import { clearSnapshots, recordSnapshot } from "@/lib/dawHistory";
import { sealSong } from "@/lib/dawLock";
import { merge3 } from "@/lib/dawCollab";
import { createDemoProject } from "@/lib/dawLoops";
import { type SharedPreset, readStudioLink } from "@/lib/dawPresets";
import { GUEST_ID, clipsSettled, deleteProject, dropClips, dropUnused, getMeta, guestSongs, loadPending, loadProjects, pruneClips, saveLastProjectId, savePending, saveProject, setMeta, takeOver, usingFallbackStorage } from "@/lib/dawStore";
import { clipsFrom, clipsInUse, cloudAnswers, cloudExpected, cloudRemote, cloudStatus, codesStatus, forgetSent, getSynced, leftOutNote, markSynced, removeCloudClips, serial, setSignedIn, sharingStatus, syncAllowed, takeTooLarge } from "@/lib/dawCloud";
import { DriveError, driveFile, fetchFromDrive, songCopies } from "@/lib/dawDrive";
import { copyState, readDriveLink } from "@/lib/dawDriveRules";
import { joinProblem } from "@/lib/dawJoinCode";
import { writeProjectFile } from "@/lib/dawProjectFile";
import { blockedIds, withoutBlocked } from "@/lib/dawSafety";
import { type OpenSong, forgetTraces, gather, leftInAccount, openRecord, sealUp, setLeftInAccount, setSongFace, songFace, unseal, withNewSecret } from "@/lib/dawSongLock";
import { type SharedProject, fetchShared, isShared, joinByCode, joinProject, listShared, loadBook, myName, presetByToken, removeMember, saveBook } from "@/lib/dawShare";
import { type SyncDevice, copyName, pushDelete, pushOne, syncAll } from "@/lib/dawSync";
import { DawEngine } from "@/lib/dawEngine";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { onFileOpened, takeOpenedFile } from "@/lib/dawNative";
import { atHome } from "@/lib/homeAddress";
import { mfaNeedsChallenge } from "@/lib/mfa";
import { useDriveSave } from "./DawDrive";
import { loadAutoDrive } from "./DawDriveSheets";
import { DawScope } from "./DawGalaxy";
import { AppLockGate, type LockProblem, SongLockSheet, type SongLockJob, UnlockSheet } from "./DawLocks";
import { DawElsewhere, DawSignIn, Logo, SecondStep } from "./DawSignIn";
import DawProjects, { type CloudState, type HomeNotice } from "./DawProjects";
import { LinkedPresetSheet, usePresets } from "./DawShare";
import DawStudio, { type CollabLink } from "./DawStudio";

const LS_SEEDED = "daw999.seeded.v2";
/** The person chose to use the studio without an account: next time it opens straight on their songs. */
const LS_GUEST = "daw999.guest.v1";

const wasGuest = (): boolean => {
  try {
    return localStorage.getItem(LS_GUEST) === "1";
  } catch {
    return false;
  }
};
const rememberGuest = (on: boolean) => {
  try {
    if (on) localStorage.setItem(LS_GUEST, "1");
    else localStorage.removeItem(LS_GUEST);
  } catch {
    /* asked again next time */
  }
};

export default function DawAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [guest, setGuest] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);
  useEffect(() => setElsewhere(!atHome()), []);
  /** the account that is signed in, once it is known whether it asks for a second step on this device */
  const [second, setSecond] = useState<{ user: string; needed: boolean } | null>(null);
  const user = session?.user.id ?? null;
  useEffect(() => {
    if (!user) {
      setSecond(null);
      return;
    }
    let dead = false;
    mfaNeedsChallenge().then(
      (needed) => !dead && setSecond({ user, needed }),
      () => !dead && setSecond({ user, needed: false }), // it is read from the session on the device: no answer means no second step
    );
    return () => {
      dead = true;
    };
  }, [user]);

  // A link to a song, a preset or a Drive file needs an account: then the sign-in screen comes first, which says so.
  useEffect(() => {
    const asked = readStudioLink(window.location.search);
    setGuest(wasGuest() && !asked.join && !asked.preset && !readDriveLink(window.location.search));
  }, []);
  useEffect(() => {
    if (session) {
      rememberGuest(false);
      setGuest(false);
    }
  }, [session]);

  /** Forgot the PIN of the app: signing in again takes the lock off. Answers with what went wrong, or null. */
  const forgotLock = useCallback(async (): Promise<string | null> => {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return "You couldn’t be signed out. Check your connection and try again.";
    markForgot();
    return null;
  }, []);

  useEffect(() => {
    if (!isConfigured) {
      setSession(null);
      return;
    }
    const got = (s: Session | null) => {
      if (s) signedInAgain(); // someone who forgot the PIN of the app has just proved who they are
      setSession(s);
    };
    supabase.auth.getSession().then(({ data }) => got(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => got(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <DawScope>
      {elsewhere ? (
        <DawElsewhere />
      ) : session === undefined || (session && second?.user !== session.user.id) ? (
        <div className="dw-splash">
          <Logo />
          <p className="dw-dim">Opening your studio…</p>
        </div>
      ) : session && second?.needed ? (
        <SecondStep email={session.user.email ?? "Your account"} onDone={() => setSecond({ user: session.user.id, needed: false })} onOther={() => void supabase.auth.signOut({ scope: "local" })} />
      ) : session ? (
        <AppLockGate key={session.user.id} onForgot={forgotLock}>
          <DawApp userId={session.user.id} userEmail={session.user.email ?? ""} onSignOut={() => void supabase.auth.signOut({ scope: "local" })} />
        </AppLockGate>
      ) : guest ? (
        <AppLockGate key={GUEST_ID} onForgot={null}>
          <DawApp
            userId={GUEST_ID}
            userEmail=""
            onSignOut={() => {
              rememberGuest(false);
              setGuest(false);
            }}
          />
        </AppLockGate>
      ) : (
        <DawSignIn
          onGuest={() => {
            rememberGuest(true);
            setGuest(true);
          }}
        />
      )}
    </DawScope>
  );
}


/**
 * The app: project list + studio, for a signed-in account or (GUEST_ID) without one; then `onSignOut` leads to the
 * sign-in screen. Exported so it can be mounted without the auth gate in tests.
 */
export function DawApp({ userId, userEmail, onSignOut }: { userId: string; userEmail: string; onSignOut: () => void }) {
  const guest = userId === GUEST_ID;
  useState(() => setSignedIn(!guest)); // before anything below asks the cloud something
  const [projects, setProjects] = useState<DawProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  // An account that has synced on this device before starts as "syncing", not as device-only.
  const [cloud, setCloud] = useState<CloudState>(() => (cloudExpected(userId) ? "syncing" : "local"));
  const engineRef = useRef<DawEngine | null>(null);
  if (!engineRef.current) engineRef.current = new DawEngine();
  const engine = engineRef.current;
  const projectsRef = useRef(projects);
  const openIdRef = useRef(openId);
  openIdRef.current = openId;
  const cloudOn = useRef(false);
  const pushTimers = useRef(new Map<string, number>());
  const lastSync = useRef(0);
  const syncWanted = useRef(false);
  const syncing = useRef(false);
  const presets = usePresets(userId);
  const [name, setName] = useState(() => userEmail.split("@")[0] || (guest ? "You" : "Someone"));
  /** songs other people shared with this account */
  const [shared, setShared] = useState<SharedProject[]>([]);
  /** someone else's song, open here as a collaborator */
  const [visiting, setVisiting] = useState<{ ref: SharedProject; project: DawProject; link: CollabLink } | null>(null);
  /** my own open song, once it is worked on live */
  const [live, setLive] = useState<{ id: string; link: CollabLink } | null>(null);
  const liveRef = useRef(live);
  const [notice, setNotice] = useState<HomeNotice | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [linked, setLinked] = useState<SharedPreset | null>(null);
  /** a file from Drive (the Drive app's "Open in 999 Studio"), handed to the projects screen to open */
  const [incoming, setIncoming] = useState<File | null>(null);
  /** songs made here before signing in, offered to this account */
  const [waiting, setWaiting] = useState(0);
  const drive = useDriveSave(userId);
  /** the locked song that is open, with its key. Only ever in memory. */
  const [unlocked, setUnlocked] = useState<OpenSong | null>(null);
  const unlockedRef = useRef<OpenSong | null>(null);
  /** a locked song someone wants to open: its PIN or password is being asked for */
  const [asking, setAsking] = useState<DawProject | null>(null);
  /** what the studio says when it opens the song just made (the tempo it was set to) */
  const [hello, setHello] = useState<{ id: string; text: string } | null>(null);
  const tellRef = useRef<() => void>(() => undefined);
  /** the song whose lock is being set, changed or taken off. `shared`: null while that is being looked up. */
  const [locking, setLocking] = useState<{ id: string; shared: boolean | null } | null>(null);

  /** What other people shared with this account, minus anyone it has blocked. */
  const refreshShared = useCallback(async () => {
    try {
      const [songs, blocked] = await Promise.all([listShared(), blockedIds(userId)]);
      setShared(withoutBlocked(songs, blocked));
    } catch {
      /* what is on screen stays */
    }
  }, [userId]);

  /** Change the live list. The ref moves first so cloud jobs that look right after always see the truth. */
  const setList = useCallback((next: DawProject[]) => {
    projectsRef.current = next;
    setProjects(next);
  }, []);

  const historyAt = useRef(new Map<string, number>());
  const putLocal = useCallback(
    (p: DawProject): Promise<void> => {
      const cur = projectsRef.current;
      // Locked, here or on another device: earlier versions that can be read don't stay behind.
      if (p.lock && cur.find((x) => x.id === p.id)?.lock?.tag !== p.lock.tag) clearSnapshots(p.id);
      setList(cur.some((x) => x.id === p.id) ? cur.map((x) => (x.id === p.id ? p : x)) : [p, ...cur]);
      // Autosave history (1.106.0): one snapshot per project per ~45s is
      // plenty for a 10-deep ring; identical states collapse in the ring.
      const now = Date.now();
      if (now - (historyAt.current.get(p.id) ?? 0) > 45_000) {
        historyAt.current.set(p.id, now);
        try {
          recordSnapshot(p.id, p.name, serializeProject(p), now);
        } catch {
          /* history is best-effort */
        }
      }
      return saveProject(p, userId);
    },
    [setList, userId],
  );

  const removeLocal = useCallback(
    async (id: string): Promise<void> => {
      const song = projectsRef.current.find((p) => p.id === id);
      setList(projectsRef.current.filter((p) => p.id !== id));
      await deleteProject(id);
      // Its recordings leave the account with it. A copy of it that only this device has must send them again.
      if (song && !guest) await forgetSent(userId, projectClipIds(song)).catch(() => undefined);
    },
    [guest, setList, userId],
  );

  // The two sides of the sync engine (dawSync.ts): Supabase, and this device's live list.
  const sides = useMemo(() => {
    const device: SyncDevice<DawProject> = {
      list: () => projectsRef.current,
      isOpen: (id) => openIdRef.current === id,
      put: putLocal,
      remove: removeLocal,
      getSynced: () => getSynced(userId),
      markSynced: (id, at) => markSynced(userId, id, at),
      newId: () => uid("prj"),
      now: () => Date.now(),
    };
    return { cloud: cloudRemote(userId), device };
  }, [putLocal, removeLocal, userId]);

  const runSync = useCallback(
    async (force: boolean) => {
      if (syncing.current) return;
      syncing.current = true;
      try {
        const status = await cloudStatus(userId, force);
        if (status === "off") {
          cloudOn.current = false;
          setCloud("local");
          return;
        }
        if (status === "unreachable") {
          // No answer. An account that has synced here before is offline, not device-only.
          cloudOn.current = cloudOn.current || cloudExpected(userId);
          setCloud(cloudOn.current ? "offline" : "local");
          return;
        }
        cloudOn.current = true;
        setCloud("syncing");
        lastSync.current = Date.now();
        syncWanted.current = false;
        const res = await serial(() => syncAll(sides.cloud, sides.device));
        if (res.deferred > 0) syncWanted.current = true;
        setCloud(res.failed > 0 ? "offline" : "synced");
        tellRef.current();
        if (res.failed === 0 && res.deferred === 0) void tidyRef.current(true);
        void refreshShared();
      } catch {
        setCloud("offline");
      } finally {
        syncing.current = false;
      }
    },
    [refreshShared, sides, userId],
  );

  useEffect(() => {
    let dead = false;
    (async () => {
      const list = await loadProjects(userId);
      if (dead) return;
      setList(list);
      if (list.length) setLoading(false);
      if (!guest) {
        const left = (await guestSongs()).length;
        const seen = await getMeta<number>(`guestSeen:${userId}`);
        if (!dead && left > 0 && seen !== left) setWaiting(left);
      }
      await runSync(false);
      if (dead) return;
      // First visit on this device with nothing anywhere: open on a playing demo.
      let seeded = true;
      try {
        seeded = localStorage.getItem(LS_SEEDED) === "1";
        localStorage.setItem(LS_SEEDED, "1");
      } catch {
        seeded = true;
      }
      if (!seeded && projectsRef.current.length === 0) {
        const demo = createDemoProject();
        await putLocal(demo);
        if (cloudOn.current) void serial(() => pushOne(sides.cloud, sides.device, demo)).catch(() => undefined);
      }
      setLoading(false);
      if (!usingFallbackStorage()) void pruneClips(projectsRef.current).catch(() => undefined);
    })().catch(() => {
      if (!dead) setLoading(false);
    });
    return () => {
      dead = true;
    };
  }, [guest, putLocal, runSync, setList, sides, userId]);

  // Coming back to the tab (or the phone app) on the projects screen: pick up what other devices did.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || openIdRef.current !== null || !cloudOn.current) return;
      if (Date.now() - lastSync.current > 60_000) void runSync(false);
    };
    // Back online: catch up straight away (a song that is open goes up when it is next saved or closed).
    const onOnline = () => {
      if (openIdRef.current === null && (cloudOn.current || cloudExpected(userId))) void runSync(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [runSync, userId]);

  useEffect(
    () => () => {
      for (const t of pushTimers.current.values()) clearTimeout(t);
      engineRef.current?.dispose();
    },
    [],
  );

  // -- songs shared with me -------------------------------------------------

  const say = useCallback((text: string, error = false) => setNotice({ text, error }), []);

  /** After an upload: a recording that is too large for the account stays here, and the person is told once which song it is in. */
  const tellTooLarge = useCallback(() => {
    const big = new Map(takeTooLarge().map((b) => [b.id, b.bytes]));
    if (!big.size) return;
    for (const p of projectsRef.current) {
      const its = projectClipIds(p).filter((id) => big.has(id));
      if (its.length) return say(tooLargeNote(p.name, big.get(its[0]) as number, its.length));
    }
  }, [say]);
  tellRef.current = tellTooLarge;

  /** Open someone else's song as a collaborator: the cloud's version, plus anything this device still holds from an interrupted visit. */
  const openShared = useCallback(
    async (ref: SharedProject) => {
      setOpening(`Opening “${ref.name}”…`);
      setNotice(null);
      try {
        const doc = await fetchShared(ref.ownerId, ref.id);
        if (!doc) {
          say(`“${ref.name}” was deleted or is no longer shared with you.`, true);
          void refreshShared();
          return;
        }
        const pending = await loadPending(userId, ref.ownerId, ref.id);
        const project = pending ? merge3(pending.base, pending.local, doc) : doc;
        setVisiting({ ref: { ...ref, name: doc.name }, project, link: { role: "member", ownerId: ref.ownerId, ownerName: ref.ownerName, base: doc, restored: !!pending } });
      } catch {
        say(`“${ref.name}” couldn't be opened. Check your connection and try again.`, true);
      } finally {
        setOpening(null);
      }
    },
    [refreshShared, say, userId],
  );

  /**
   * Someone's six-digit code, entered on the projects screen. Answers with what to tell the person when it did
   * not get them in, or null when it did (their song is opening, or a note says whose it is).
   */
  const joinWithCode = useCallback(
    async (code: string): Promise<string | null> => {
      const codes = await codesStatus();
      if (codes === "off") return "Join codes need a database update that hasn't been applied to this Nexus yet. Ask for the invite link instead.";
      if (codes === "unreachable") return "No answer from Nexus. Check your connection and try again.";
      const answer = await joinByCode(code);
      if (answer.status !== "ok") return joinProblem(answer.status);
      if (answer.ownerId === userId) {
        say("That code is for your own song. It is in your projects below.");
        return null;
      }
      const list = await listShared().catch(() => null);
      if (list) setShared(list);
      void openShared(list?.find((x) => x.ownerId === answer.ownerId && x.id === answer.projectId) ?? { ownerId: answer.ownerId, id: answer.projectId, name: "Shared song", updatedMs: 0, ownerName: "Someone" });
      return null;
    },
    [openShared, say, userId],
  );

  // Links: /daw/app?join=… invites this account to a song, ?preset=… offers a preset, ?drive=… opens a file from its Drive.
  const linkDone = useRef(false);
  useEffect(() => {
    if (!guest) void myName(userId, userEmail.split("@")[0] || "Someone").then(setName);
    if (linkDone.current) return;
    linkDone.current = true;
    const asked = readStudioLink(window.location.search);
    const fileId = readDriveLink(window.location.search);
    if (!asked.join && !asked.preset && !fileId) return;
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      /* the link stays in the address bar: harmless */
    }
    if (guest) {
      say("That link needs a Nexus account. Sign in, then open it again.", true);
      return;
    }
    if (fileId) {
      void (async () => {
        setOpening("Opening from Nexus Drive…");
        try {
          const entry = await driveFile(userId, fileId);
          if (!entry) throw new DriveError("That file is not in your Nexus Drive any more.");
          setIncoming(await fetchFromDrive(entry, { onProgress: (got, total) => setOpening(`Opening ${entry.name}… ${total > 0 ? Math.round((got / total) * 100) : 0}%`) }));
        } catch (e) {
          say(e instanceof Error && e.message ? e.message : "That file couldn’t be opened from Nexus Drive.", true);
        } finally {
          setOpening(null);
        }
      })();
      return;
    }
    (async () => {
      const status = await sharingStatus();
      if (status !== "on") {
        say(status === "off" ? "That link needs sharing, which isn't switched on for this Nexus yet." : "That link couldn't be opened: no answer from Nexus. Check your connection and open it again.", true);
        return;
      }
      if (asked.preset) {
        try {
          const preset = await presetByToken(asked.preset);
          if (preset) setLinked(preset);
          else say("That preset link has been switched off.", true);
        } catch {
          say("That preset link couldn't be opened. Try again in a moment.", true);
        }
      }
      if (asked.join) {
        setOpening("Joining the song…");
        try {
          const { ownerId, projectId } = await joinProject(asked.join);
          if (ownerId === userId) {
            say("That invite is for your own song. It is in your projects below.");
            return;
          }
          const list = await listShared();
          setShared(list);
          await openShared(list.find((x) => x.ownerId === ownerId && x.id === projectId) ?? { ownerId, id: projectId, name: "Shared song", updatedMs: 0, ownerName: "Someone" });
        } catch (e) {
          say(e instanceof Error && e.message ? e.message : "That invite link couldn't be used.", true);
        } finally {
          setOpening(null);
        }
      }
    })();
  }, [guest, openShared, say, userEmail, userId]);

  // A project file opened from Files, Mail or AirDrop in the iPhone app.
  useEffect(() => {
    const take = async () => {
      try {
        const file = await takeOpenedFile((done, total) => setOpening(`Opening the file… ${Math.round((done / total) * 100)}%`));
        if (!file) return;
        if (openIdRef.current) say(`${file.name} is waiting on the projects screen.`);
        setIncoming(file);
      } catch (e) {
        say(e instanceof Error && e.message ? e.message : "That file couldn’t be opened.", true);
      } finally {
        setOpening(null);
      }
    };
    return onFileOpened(() => void take());
  }, [say]);

  const pushNow = useCallback(
    (id: string) => {
      const t = pushTimers.current.get(id);
      if (t !== undefined) {
        clearTimeout(t);
        pushTimers.current.delete(id);
      }
      if (!cloudOn.current) return;
      serial(async () => {
        const p = projectsRef.current.find((x) => x.id === id); // the newest version at the moment the upload starts
        if (!p) return;
        const res = await pushOne(sides.cloud, sides.device, p);
        if (res.copy) await pushOne(sides.cloud, sides.device, res.copy);
        if (res.status === "stale") syncWanted.current = true; // another device got there first: the next sync sorts it out
      }).then(
        () => {
          setCloud("synced");
          tellRef.current();
          void tidyRef.current(false);
        },
        () => setCloud("offline"),
      );
    },
    [sides],
  );

  const queuePush = useCallback(
    (id: string) => {
      if (!cloudOn.current) return;
      const prev = pushTimers.current.get(id);
      if (prev !== undefined) clearTimeout(prev);
      pushTimers.current.set(
        id,
        window.setTimeout(() => pushNow(id), 5000),
      );
    },
    [pushNow],
  );

  const persist = useCallback(
    (p: DawProject) => {
      void putLocal(p);
      if (liveRef.current?.id !== p.id) queuePush(p.id); // a song that is live is uploaded by its session
    },
    [putLocal, queuePush],
  );

  // -- locked songs ---------------------------------------------------------

  /** the newest version waiting to be sealed: ones that were overtaken are skipped */
  const toSeal = useRef<DawProject | null>(null);
  const sealing = useRef<Promise<void>>(Promise.resolve());
  /** What the studio saves while a locked song is open: sealed first, then stored and uploaded like any other. */
  const persistSealed = useCallback(
    (p: DawProject) => {
      const open = unlockedRef.current;
      if (!open || open.id !== p.id) return;
      toSeal.current = p;
      sealing.current = sealing.current.then(async () => {
        if (toSeal.current !== p) return;
        try {
          const now = unlockedRef.current?.id === p.id ? unlockedRef.current : open; // its PIN may have been changed meanwhile
          await putLocal(await sealSong(now.head, now.key, p));
          queuePush(p.id);
        } catch {
          say(`“${p.name}” couldn’t be saved. Keep it open and try again, or take the lock off.`, true);
        }
      });
    },
    [putLocal, queuePush, say],
  );

  /** Recordings a song no longer uses, because it was locked or unlocked: off this device, and out of the account once that has the new version. */
  const tidyAccount = useCallback(
    async (last: boolean) => {
      if (guest || !cloudOn.current) return;
      const left = await leftInAccount(userId);
      if (!left.length) return;
      try {
        const used = await clipsInUse(userId);
        const gone = left.filter((id) => !used.has(id));
        await removeCloudClips(userId, gone);
        await setLeftInAccount(userId, last ? [] : left.filter((id) => used.has(id)));
      } catch {
        /* tried again after the next sync */
      }
    },
    [guest, userId],
  );
  const tidyRef = useRef(tidyAccount);
  tidyRef.current = tidyAccount;
  const dropOld = useCallback(
    async (ids: string[]) => {
      const used = new Set(projectsRef.current.flatMap((p) => projectClipIds(p)));
      const old = ids.filter((id) => !used.has(id));
      if (!old.length) return;
      await dropUnused(old, projectsRef.current).catch(() => undefined);
      if (!guest) await setLeftInAccount(userId, [...new Set([...(await leftInAccount(userId)), ...old])]);
    },
    [guest, userId],
  );

  /** Close the open song without going anywhere: what it still had to save is stored when this resolves. */
  const putAway = useCallback(async () => {
    const was = unlockedRef.current;
    openIdRef.current = null;
    setOpenId(null);
    await new Promise((r) => window.setTimeout(r, 80)); // the studio saves as it leaves the page
    await clipsSettled();
    await sealing.current;
    if (was) {
      unlockedRef.current = null;
      setUnlocked(null);
      engine.buffers.forEach((_b, id) => engine.dropClip(id)); // what it sounded like goes too
      was.key.fill(0);
    }
  }, [engine]);

  const enterLocked = useCallback((open: OpenSong) => {
    unlockedRef.current = open;
    setUnlocked(open);
    setAsking(null);
    saveLastProjectId(open.id);
    openIdRef.current = open.id;
    setOpenId(open.id);
  }, []);

  /** Open the lock sheet for a song, once it is known whether other people are on it. */
  const askLock = useCallback(
    (id: string) => {
      const p = projectsRef.current.find((x) => x.id === id);
      if (!p) return;
      setLocking({ id, shared: p.lock || guest ? false : liveRef.current?.id === id ? true : null });
      if (p.lock || guest || liveRef.current?.id === id) return;
      void (async () => {
        try {
          const shared = (await cloudAnswers()) === "on" && (await isShared(userId, id));
          setLocking((l) => (l?.id === id ? { id, shared } : l));
        } catch {
          setLocking((l) => (l?.id === id ? null : l));
          say("Nexus couldn’t be asked whether other people are on this song. Check your connection, then lock it.", true);
        }
      })();
    },
    [guest, say, userId],
  );

  /**
   * Start working live on one of my own songs: put what this device has in
   * the cloud (never over newer work of someone else), then hand the studio
   * the version both sides agree on. False when the cloud can't be reached.
   */
  const goLive = useCallback(
    async (id: string): Promise<boolean> => {
      if (liveRef.current?.id === id) return true;
      try {
        if ((await cloudAnswers()) !== "on" || (await sharingStatus()) !== "on") return false;
        const p = projectsRef.current.find((x) => x.id === id);
        if (!p || p.lock) return false; // a locked song is its owner's alone
        const timer = pushTimers.current.get(id);
        if (timer !== undefined) {
          clearTimeout(timer);
          pushTimers.current.delete(id);
        }
        const res = await serial(() => pushOne(sides.cloud, sides.device, p));
        if (res.copy) void serial(() => pushOne(sides.cloud, sides.device, res.copy as DawProject)).catch(() => undefined);
        if (res.status === "stale" && (await getSynced(userId))[id] !== p.updatedAt) {
          // Both sides changed while this device was away: its version stays beside the shared song as a copy.
          const copy: DawProject = { ...p, id: uid("prj"), name: copyName(p.name, "this device"), updatedAt: Date.now() };
          await putLocal(copy);
          queuePush(copy.id);
        }
        if (openIdRef.current !== id) return false; // closed while we were talking to the cloud
        const next = { id, link: { role: "owner" as const, ownerId: userId, ownerName: "", base: p } };
        liveRef.current = next;
        setLive(next);
        if (syncAllowed(userId)) cloudOn.current = true; // with sync switched off this song is sent, the others stay here
        return true;
      } catch {
        return false;
      }
    },
    [putLocal, queuePush, sides, userId],
  );

  const openOwn = useCallback(
    (id: string) => {
      const rec = projectsRef.current.find((x) => x.id === id);
      if (rec?.lock) {
        setAsking(rec);
        return;
      }
      saveLastProjectId(id);
      openIdRef.current = id;
      setOpenId(id);
      // A song other people are on (or can join by link) is worked on live from the moment it opens.
      void (async () => {
        try {
          if ((await cloudAnswers()) === "on" && (await isShared(userId, id)) && openIdRef.current === id) await goLive(id);
        } catch {
          /* offline: it opens as a normal song and syncs later */
        }
      })();
    },
    [goLive, userId],
  );

  /** Lock a song, change its PIN or password, or take the lock off. Answers with what went wrong, or null. */
  const doLock = useCallback(
    async (id: string, job: SongLockJob, step: (text: string) => void): Promise<LockProblem | null> => {
      const inStudio = openIdRef.current === id;
      try {
        if (job.do === "change") {
          await sealing.current;
          const rec = projectsRef.current.find((x) => x.id === id);
          if (!rec?.lock) return "That song isn’t locked any more.";
          const next = await withNewSecret(rec, job.open.key, job.kind, job.secret, step);
          clearSnapshots(id); // they still open with the old one
          await putLocal(next);
          const open = unlockedRef.current;
          if (open?.id === id && next.lock) unlockedRef.current = { ...open, head: { ...open.head, kind: next.lock.kind, kdf: next.lock.kdf, wrapped: next.lock.wrapped } };
          pushNow(id);
          return null;
        }
        const before = projectsRef.current.find((x) => x.id === id);
        const lost = before ? await gather(before, userId, step) : 0;
        if (lost && job.do === "remove" && !job.anyway) {
          return {
            anyway: true,
            text: `${lost === 1 ? "One of its recordings is" : `${lost} of its recordings are`} neither on this device nor in your account. If another of your devices has ${lost === 1 ? "it" : "them"}, take the lock off there. Taken off here, ${lost === 1 ? "that recording" : "those recordings"} can’t be opened any more.`,
          };
        }
        step("Saving the song…");
        if (inStudio) await putAway();
        const rec = projectsRef.current.find((x) => x.id === id);
        if (!rec) return "That song isn’t here any more.";
        const store = async (next: DawProject) => {
          step("Storing it…");
          try {
            await putLocal(next);
          } catch (e) {
            await dropClips(projectClipIds(next).filter((c) => !projectClipIds(rec).includes(c)));
            setList(projectsRef.current.map((x) => (x.id === id ? rec : x)));
            throw e;
          }
        };
        if (job.do === "lock") {
          const done = await sealUp(rec, job.kind, job.secret, step);
          await store(done.record);
          await forgetTraces(id, null);
          await dropOld(done.old);
          if (job.face && done.record.lock) {
            const tag = done.record.lock.tag;
            if ((await facePut(songFace(tag), done.open.key)) === "ok") await setSongFace(tag, true);
          }
          pushNow(id);
          if (done.missing) say(`“${rec.name}” is locked, but ${done.missing === 1 ? "one of its recordings wasn’t" : `${done.missing} of its recordings weren’t`} on this device or in your account, so ${done.missing === 1 ? "it isn’t" : "they aren’t"} encrypted.`, true);
          if (inStudio) enterLocked(done.open);
          return null;
        }
        if (!rec.lock) return "That song isn’t locked any more.";
        const tag = rec.lock.tag;
        const open = await openRecord(rec, job.open.key); // as it is stored now, with what the studio saved last
        const done = await unseal(open, step);
        await store(done.record);
        await forgetTraces(id, projectsRef.current.some((x) => x.id !== id && x.lock?.tag === tag) ? null : tag); // a copy of it may still be locked
        await dropOld(done.old);
        pushNow(id);
        if (inStudio) {
          openIdRef.current = id;
          setOpenId(id);
        }
        return null;
      } catch (e) {
        const full = (e as { name?: string } | null)?.name === "QuotaExceededError";
        return full ? "This device has no room to encrypt the recordings: it needs space for a second copy for a moment. Free some up and try again." : e instanceof Error && e.message ? e.message : "That didn’t work. Nothing was changed.";
      }
    },
    [dropOld, enterLocked, pushNow, putAway, putLocal, say, setList, userId],
  );

  const create = useCallback(
    (p: DawProject, open = true, hello?: string) => {
      persist(p);
      setHello(hello ? { id: p.id, text: hello } : null);
      if (open && p.lock) setAsking(p);
      else if (open) {
        saveLastProjectId(p.id);
        openIdRef.current = p.id;
        setOpenId(p.id);
      }
    },
    [persist],
  );

  const remove = useCallback(
    (id: string) => {
      const tag = projectsRef.current.find((x) => x.id === id)?.lock?.tag;
      void removeLocal(id);
      if (tag && !projectsRef.current.some((x) => x.lock?.tag === tag)) void forgetTraces(id, tag);
      const t = pushTimers.current.get(id);
      if (t !== undefined) {
        clearTimeout(t);
        pushTimers.current.delete(id);
      }
      if (cloudOn.current) void serial(() => pushDelete(sides.cloud, sides.device, id)).catch(() => setCloud("offline"));
    },
    [removeLocal, sides],
  );

  /** "Keep my songs in Nexus Drive": after a song is closed, its project file replaces the copy in Drive when the song has changed. */
  const saveDrive = drive.save;
  const keepInDrive = useCallback(
    async (id: string) => {
      if (guest || !(await loadAutoDrive(userId))) return;
      const p = projectsRef.current.find((x) => x.id === id);
      if (!p || (!p.lock && p.tracks.every((t) => t.regions.length === 0))) return;
      try {
        const [copy] = await songCopies(userId, id);
        if (copyState(copy, p.updatedAt) === "current") return;
        const written = await writeProjectFile(p, { getClip: clipsFrom(userId), appVersion: NEXUS_RELEASE.version });
        const gone = written.manifest.missing.length;
        if (gone && copy) return say(`The copy of “${p.name}” in your Nexus Drive stays as it is. ${leftOutNote(gone, "new file")}`, true); // the earlier one may have it
        const saved = await saveDrive({ blob: written.blob, name: written.name, what: "project", title: p.name, song: { id: p.id, version: p.updatedAt } });
        if (saved) say(`“${p.name}” is up to date in your Nexus Drive.`);
      } catch (e) {
        say(`“${p.name}” wasn’t saved to Nexus Drive. ${e instanceof Error && e.message ? e.message : ""}`.trim(), true);
      }
    },
    [guest, saveDrive, say, userId],
  );

  /** Take in what was made before signing in: the songs, and the presets with them. */
  const takeGuestSongs = useCallback(async () => {
    setWaiting(0);
    try {
      const songs = await takeOver(userId);
      const have = new Set(projectsRef.current.map((p) => p.id));
      setList([...songs.filter((p) => !have.has(p.id)), ...projectsRef.current].sort((a, b) => b.updatedAt - a.updatedAt));
      const [theirs, mine] = await Promise.all([loadBook(GUEST_ID), loadBook(userId)]);
      const known = new Set(mine.items.map((p) => p.id));
      const extra = theirs.items.filter((p) => !known.has(p.id));
      if (extra.length) {
        await saveBook(userId, { ...mine, items: [...mine.items, ...extra] });
        await saveBook(GUEST_ID, { ...theirs, items: [] });
        presets.reload();
      }
      say(`${songs.length === 1 ? "The song" : `${songs.length} songs`} you made here ${songs.length === 1 ? "is" : "are"} in your account now.`);
      void runSync(true);
    } catch {
      say("Those songs couldn’t be moved into your account. They are still here: sign out and continue without an account to see them.", true);
    }
  }, [presets, runSync, say, setList, userId]);

  const record = projects.find((p) => p.id === openId) ?? null;
  /** what the studio works on: for a locked song, the one inside */
  const open = record?.lock ? (unlocked?.id === record.id ? unlocked.project : null) : record;
  const lockRecord = locking ? (projects.find((p) => p.id === locking.id) ?? null) : null;

  const screen = visiting ? (
    <DawStudio
      key={`shared:${visiting.ref.ownerId}:${visiting.ref.id}`}
      project={visiting.project}
      engine={engine}
      onSave={() => undefined /* someone else's song lives in the cloud only; the session uploads it */}
      onExit={(saved) => {
        setVisiting(null);
        void (saved ?? Promise.resolve(true)).then((ok) => {
          if (!ok) say(`Your last changes to “${visiting.ref.name}” couldn't be uploaded. They are kept on this device and go up the next time you open the song.`, true);
          void refreshShared();
        });
      }}
      userId={userId}
      userEmail={userEmail}
      onSignOut={onSignOut}
      presets={presets}
      myName={name}
      collab={visiting.link}
      onGoLive={async () => true}
      onSynced={() => undefined}
      onPending={(work) => void savePending(userId, visiting.ref.ownerId, visiting.ref.id, work)}
      onLeave={async () => {
        await removeMember(visiting.ref.ownerId, visiting.ref.id, userId);
        void savePending(userId, visiting.ref.ownerId, visiting.ref.id, null);
        setVisiting(null);
        say(`You left “${visiting.ref.name}”.`);
        void refreshShared();
      }}
      onKeepCopy={(p) => {
        setVisiting(null);
        create({ ...p, id: uid("prj"), name: copyName(p.name, "copy"), createdAt: Date.now(), updatedAt: Date.now() });
        void refreshShared();
      }}
      seal={null}
      toPack={async (p) => p}
      onLock={null}
    />
  ) : open ? (
    <DawStudio
      key={`${open.id}${unlocked?.id === open.id ? ":locked" : ""}`}
      project={open}
      engine={engine}
      onSave={unlocked?.id === open.id ? persistSealed : persist}
      seal={unlocked?.id === open.id ? { key: unlocked.key, tag: unlocked.head.tag } : null}
      hello={hello?.id === open.id ? hello.text : null}
      toPack={async (p) => {
        const now = unlockedRef.current;
        return now?.id === p.id ? sealSong(now.head, now.key, p) : p;
      }}
      onLock={() => askLock(open.id)}
      onExit={(saved, away) => {
        if (unlockedRef.current?.id === open.id) {
          const { id, name: title } = open;
          void putAway().then(() => {
            pushNow(id);
            void keepInDrive(id);
            if (away) say(`“${title}” was closed and locked again: the studio was in the background for a while.`);
            if (syncWanted.current) void runSync(false);
          });
          return;
        }
        const id = open.id;
        const wasLive = liveRef.current?.id === id;
        openIdRef.current = null;
        setOpenId(null);
        liveRef.current = null;
        setLive(null);
        const after = (uploaded: boolean) => {
          if (!uploaded) pushNow(id);
          if (syncWanted.current) void runSync(false);
          else if (cloudOn.current) void refreshShared(); // what is shared with me may have changed meanwhile
        };
        void keepInDrive(id);
        if (wasLive && saved) void saved.then(after, () => after(false));
        else after(false);
      }}
      userId={userId}
      userEmail={userEmail}
      onSignOut={onSignOut}
      presets={presets}
      myName={name}
      collab={live && live.id === open.id ? live.link : null}
      onGoLive={() => goLive(open.id)}
      onSynced={(version) => void markSynced(userId, open.id, version)}
      onPending={() => undefined /* my own song is always saved on this device */}
      onLeave={async () => undefined}
      onKeepCopy={() => undefined}
    />
  ) : (
    <DawProjects
      userId={userId}
      guest={guest}
      waiting={waiting}
      onTakeWaiting={() => void takeGuestSongs()}
      onLeaveWaiting={() => {
        void setMeta(`guestSeen:${userId}`, waiting);
        setWaiting(0);
      }}
      incoming={incoming}
      onIncoming={() => setIncoming(null)}
      driveJob={drive.job}
      onBlocked={(id) => setShared((l) => l.filter((x) => x.ownerId !== id))}
      onSyncChange={() => void runSync(true)}
      onGone={(what) => {
        // Start over from what is stored now. After an account is deleted there is no session left either.
        if (what === "device" && !guest) onSignOut();
        else window.location.replace("/daw/app");
      }}
      projects={projects}
      shared={shared}
      loading={loading}
      engine={engine}
      userEmail={userEmail}
      cloud={cloud}
      notice={notice}
      opening={opening}
      onDismissNotice={() => setNotice(null)}
      onSyncNow={() => void runSync(true)}
      onOpen={openOwn}
      onOpenShared={(ref) => void openShared(ref)}
      onJoinCode={joinWithCode}
      onCreate={create}
      onUpdate={persist}
      onDelete={remove}
      onSignOut={onSignOut}
      onLock={askLock}
    />
  );

  return (
    <>
      {screen}
      {asking ? <UnlockSheet key={`ask:${asking.id}`} record={asking} onOpen={enterLocked} onClose={() => setAsking(null)} /> : null}
      {locking && lockRecord ? (
        <SongLockSheet
          key={`lock:${locking.id}`}
          record={lockRecord}
          shared={locking.shared}
          onJob={(job, step) => doLock(locking.id, job, step)}
          onClose={(note) => {
            setLocking(null);
            if (note && !openIdRef.current) say(note);
          }}
        />
      ) : null}
      {linked ? (
        <LinkedPresetSheet
          preset={linked}
          presets={presets}
          onClose={(note) => {
            setLinked(null);
            if (note) say(note);
          }}
        />
      ) : null}
    </>
  );
}
