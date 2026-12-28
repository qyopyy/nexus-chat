"use client";

// 999 Studio — sharing (2.0): who is in a song with you and inviting people
// to work on it, and the preset side of the effects rack — your own presets
// (the whole rack under a name: AutoPitch, EQ and every effect), presets
// people sent you, the public library, and sending, publishing and linking
// your own. The rules are in dawCollab.ts and dawPresets.ts, the Supabase
// calls in dawShare.ts; this file is the screens.
//
// 1.105.0: three ways onto a song, side by side in the share sheet: a
// six-digit code to read out (it works for 15 minutes), your Nexus friends
// one tap away, and the invite link. The person on the other end enters the
// code in JoinCodeSheet, which the projects screen opens.
//
// 1.103.0: the browser opens in a sheet from the effect chain's preset bar
// (DawFxChain.tsx). The library has a shelf of its own that ships with the
// app, so it is never empty and is there without the cloud. Mine can bring a
// preset in from another app by its list of effects (lib/dawImport.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Ellipsis, KeyRound, Link2, Plus, Save, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import type { DawFx, DawTrack } from "@/lib/daw";
import { codesStatus, sharingStatus } from "@/lib/dawCloud";
import { type JoinCode, CODE_LENGTH, CODE_MINUTES, cleanCode, codeMessage, invitable, isCode, timeLeft } from "@/lib/dawJoinCode";
import { CHAIN_TEXT_MAX, readChain } from "@/lib/dawImport";
import {
  type PresetBook,
  type SharedPreset,
  type UserPreset,
  MAX_PRESETS,
  PRESET_NAME_MAX,
  STUDIO_LIBRARY_BLURBS,
  STUDIO_OWNER,
  applyPreset,
  bookPut,
  bookRemove,
  cleanPresetName,
  emptyBook,
  freeName,
  isStudioPresetRef,
  makePreset,
  presetRack,
  rackModules,
  studioLibrary,
  studioLink,
  userPresetRef,
} from "@/lib/dawPresets";
import {
  type Invite,
  type NexusUser,
  type PresetSharing,
  addMember,
  createInvite,
  createJoinCode,
  findUsers,
  loadBook,
  myFriends,
  presetLibrary,
  presetSharing,
  presetsSentToMe,
  removeMember,
  revokeInvites,
  revokeJoinCode,
  saveBook,
  sendPreset,
  setPresetLink,
  setPresetPublic,
  shareInfo,
  syncPresets,
  unsendPreset,
} from "@/lib/dawShare";
import { type FxCategory, FX_CATEGORIES, FX_PRESETS, fxFromPreset } from "@/lib/dawSounds";
import { type ReportTarget, blockedIds, checkPublicName, withoutBlocked } from "@/lib/dawSafety";
import type { CloudProbe } from "@/lib/dawSync";
import { Sheet } from "./DawDialogs";
import { SignInNote } from "./DawDrive";
import { SafetySheet } from "./DawSafety";
import { Seg, Switch } from "./Knob";
import type { PresetCloud, PresetsApi, Studio } from "./dawUi";

const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** While a sheet of ours is open, the studio's one-key shortcuts (space, R, delete…) stay out of the way. */
function useModalKeys(studio: Studio, open: boolean) {
  const scope = studio.keyScope;
  useEffect(() => {
    if (!open) return;
    const prev = scope.current;
    scope.current = () => true;
    return () => {
      scope.current = prev;
    };
  }, [open, scope]);
}

// ---------------------------------------------------------------------------
// The person's own presets

/** The preset book of the signed-in account: on this device first, level with the account once the cloud has the presets table. */
export function usePresets(userId: string): PresetsApi {
  const [book, setBook] = useState<PresetBook>(emptyBook);
  const [cloud, setCloud] = useState<PresetCloud>("local");
  const ref = useRef(book);
  const ready = useRef(false);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<number | null>(null);
  const syncRef = useRef<() => Promise<void>>(async () => undefined);

  const commit = useCallback(
    (next: PresetBook) => {
      ref.current = next;
      setBook(next);
      void saveBook(userId, next);
    },
    [userId],
  );

  const schedule = useCallback((delay = 1200) => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void syncRef.current();
    }, delay);
  }, []);

  const sync = useCallback(async () => {
    if (!ready.current) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      const status = await sharingStatus();
      if (status !== "on") {
        setCloud(status === "off" ? "local" : "offline");
        return;
      }
      const before = ref.current;
      let next = await syncPresets(userId, before);
      // whatever was saved or deleted here while the sync ran goes on top of its result
      const now = ref.current;
      if (now !== before) {
        const was = new Map(before.items.map((p) => [p.id, p]));
        for (const p of now.items) if (was.get(p.id) !== p) next = bookPut(next, p);
        for (const p of before.items) if (!now.items.some((x) => x.id === p.id)) next = bookRemove(next, p.id);
        again.current = true;
      }
      commit(next);
      setCloud("synced");
    } catch {
      setCloud("offline");
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        schedule();
      }
    }
  }, [commit, schedule, userId]);
  syncRef.current = sync;

  useEffect(() => {
    let dead = false;
    void loadBook(userId).then((b) => {
      if (dead) return;
      ref.current = b;
      setBook(b);
      ready.current = true;
      void syncRef.current();
    });
    return () => {
      dead = true;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [userId]);

  const save = useCallback(
    (name: string, category: FxCategory, fx: DawFx) => {
      const p = makePreset(
        freeName(
          name,
          ref.current.items.map((x) => x.name),
        ),
        category,
        fx,
        Date.now(),
      );
      const next = bookPut(ref.current, p);
      if (next === ref.current) return null;
      commit(next);
      schedule();
      return p;
    },
    [commit, schedule],
  );

  const update = useCallback(
    (id: string, patch: Partial<Pick<UserPreset, "name" | "category" | "fx">>) => {
      const old = ref.current.items.find((p) => p.id === id);
      if (!old) return;
      const name = patch.name !== undefined ? cleanPresetName(patch.name) || old.name : old.name;
      const next: UserPreset = { ...old, name, category: patch.category ?? old.category, fx: patch.fx ? presetRack(patch.fx) : old.fx, updatedAt: Math.max(Date.now(), old.updatedAt + 1) };
      commit(bookPut(ref.current, next));
      schedule();
    },
    [commit, schedule],
  );

  const remove = useCallback(
    (id: string) => {
      const next = bookRemove(ref.current, id);
      if (next === ref.current) return;
      commit(next);
      schedule();
    },
    [commit, schedule],
  );

  const refresh = useCallback(() => schedule(0), [schedule]);
  const reload = useCallback(() => {
    void loadBook(userId).then((b) => {
      ref.current = b;
      setBook(b);
      schedule(0);
    });
  }, [schedule, userId]);
  const mine = useMemo(() => [...book.items].sort((a, b) => a.name.localeCompare(b.name)), [book]);
  return useMemo(() => ({ mine, cloud, save, update, remove, refresh, reload }), [mine, cloud, save, update, remove, refresh, reload]);
}

// ---------------------------------------------------------------------------
// Small shared pieces

const AVATAR_COLORS = ["#ff7a59", "#ffb224", "#4fd18c", "#4cc3ff", "#b08cff", "#ff6fae", "#9ad14b", "#5fd6c4"];

function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const text = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return text.toUpperCase();
}

function Avatar({ id, name }: { id: string; name: string }) {
  return (
    <span className="dw-avatar" style={{ background: avatarColor(id) }} title={name} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

const STATE_LABEL: Record<Studio["share"]["state"], string> = { live: "Live", saving: "Saving", offline: "Offline", gone: "Ended" };

/** Top bar: who else is in the song right now, and whether my changes are with them. Opens the share sheet. */
export function Presence({ studio }: { studio: Studio }) {
  const { share } = studio;
  if (!share.live) return null;
  const shown = share.peers.slice(0, 3);
  const extra = share.peers.length - shown.length;
  const who = share.peers.length === 0 ? "Nobody else is in this song right now" : `In this song now: ${share.peers.map((p) => p.name).join(", ")}`;
  return (
    <button type="button" className="dw-presence" data-state={share.state} onClick={() => studio.openDialog("share")} aria-label={`${who}. ${STATE_LABEL[share.state]}. Open sharing.`} title={who}>
      <span className="dw-presence-faces">
        {shown.map((p) => (
          <Avatar key={p.userId} id={p.userId} name={p.name} />
        ))}
        {extra > 0 ? <span className="dw-avatar dw-avatar-more">+{extra}</span> : null}
      </span>
      <span className="dw-live">
        <i />
        {STATE_LABEL[share.state]}
      </span>
    </button>
  );
}

/** A link with a Copy button (and the phone's share sheet where there is one). */
function LinkRow({ link, label, title }: { link: string; label: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const copy = async () => {
    const ok = await copyText(link);
    setCopied(ok);
    setFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <>
      <div className="dw-link">
        <input className="dw-input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={label} />
        <button type="button" className="dw-btn" onClick={() => void copy()}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
        </button>
        {canShare ? (
          <button type="button" className="dw-btn" onClick={() => void navigator.share({ title, url: link }).catch(() => undefined)}>
            Send
          </button>
        ) : null}
      </div>
      {failed ? <p className="dw-error">Copy didn’t work here. Select the link and copy it by hand.</p> : null}
    </>
  );
}

/** Find a Nexus user by the start of their username. */
function PeoplePicker({ exclude, action, onPick, disabled }: { exclude: readonly string[]; action: string; onPick: (u: NexusUser) => Promise<void>; disabled?: boolean }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NexusUser[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const excludeKey = exclude.join(",");

  useEffect(() => {
    const q = query.trim();
    const mine = ++seq.current;
    if (!q) {
      setResults(null);
      return;
    }
    const t = window.setTimeout(() => {
      findUsers(q, excludeKey ? excludeKey.split(",") : []).then(
        (list) => {
          if (seq.current === mine) {
            setResults(list);
            setError(null);
          }
        },
        (e) => {
          if (seq.current === mine) setError(errText(e, "Couldn’t search Nexus users."));
        },
      );
    }, 250);
    return () => clearTimeout(t);
  }, [query, excludeKey]);

  return (
    <div className="dw-people">
      <label className="dw-search dw-people-search">
        <Search size={15} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nexus username" aria-label="Find a Nexus user by username" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={disabled} />
      </label>
      {results && results.length === 0 ? <p className="dw-dim">No Nexus user’s name starts with “{query.trim().replace(/^@/, "")}”.</p> : null}
      {results && results.length > 0 ? (
        <ul className="dw-people-list">
          {results.map((u) => (
            <li key={u.id}>
              <Avatar id={u.id} name={u.name} />
              <span className="dw-people-name">
                <strong>{u.name}</strong>
                <small>@{u.username}</small>
              </span>
              <button
                type="button"
                className="dw-btn dw-btn-sm"
                disabled={busyId !== null}
                onClick={() => {
                  setBusyId(u.id);
                  setError(null);
                  onPick(u).then(
                    () => {
                      setBusyId(null);
                      setQuery("");
                    },
                    (e) => {
                      setBusyId(null);
                      setError(errText(e, "That didn’t work. Try again."));
                    },
                  );
                }}
              >
                {busyId === u.id ? "…" : action}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="dw-error">{error}</p> : null}
    </div>
  );
}

const SHARING_OFF = "Sharing needs a database update that hasn’t been applied to this Nexus yet.";
const SHARING_OFFLINE = "No answer from Nexus right now. Check your connection and try again.";
const CODES_OFF = "Join codes need a database update that hasn’t been applied to this Nexus yet.";

/** The time, kept current while something on screen counts down. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** The join code, large enough to read out across a room, with how long it still works. */
function CodeCard({ code, songName, busy, onNew, onOff }: { code: JoinCode; songName: string; busy: boolean; onNew: () => void; onOff: () => void }) {
  const now = useNow(true);
  const left = timeLeft(code.expiresAt, now);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  if (left.over) {
    return (
      <>
        <p className="dw-dim">That code has run out. A code works for {CODE_MINUTES} minutes.</p>
        <button type="button" className="dw-btn" disabled={busy} onClick={onNew}>
          <KeyRound size={15} /> Show a new code
        </button>
      </>
    );
  }
  const copy = async () => {
    const ok = await copyText(code.code);
    setCopied(ok);
    setFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
  };
  const send = () => void navigator.share({ text: codeMessage(songName, code.code, `${window.location.origin}/daw/app`) }).catch(() => undefined);
  return (
    <>
      <div className="dw-code" role="group" aria-label={`Join code: ${code.code.split("").join(" ")}`} data-code={code.code}>
        <span className="dw-code-digits" aria-hidden="true">
          <span>{code.code.slice(0, 3)}</span>
          <span>{code.code.slice(3)}</span>
        </span>
        <span className="dw-code-life" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.min(1, left.ms / (CODE_MINUTES * 60_000))})` }} />
        </span>
        <span className="dw-code-left">Works for another {left.text}</span>
      </div>
      <div className="dw-code-actions">
        <button type="button" className="dw-btn" onClick={() => void copy()}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
        </button>
        {canShare ? (
          <button type="button" className="dw-btn" onClick={send}>
            Send
          </button>
        ) : null}
        <button type="button" className="dw-btn" disabled={busy} onClick={onNew}>
          New code
        </button>
      </div>
      {failed ? <p className="dw-error">Copy didn’t work here. Read the six digits out, or type them.</p> : null}
      <p className="dw-dim">
        They open 999 Studio, choose “Join with a code” on the projects screen and enter it. More than one person can use the same code.
      </p>
      <button type="button" className="dw-btn dw-btn-sm dw-code-off" disabled={busy} onClick={onOff}>
        Switch the code off
      </button>
    </>
  );
}

/** My Nexus friends who are not on the song yet, one tap from being on it; anyone else by username underneath. */
function FriendsPanel({ userId, onSong, disabled, onAdd }: { userId: string; onSong: readonly string[]; disabled: boolean; onAdd: (u: NexusUser) => Promise<void> }) {
  const [friends, setFriends] = useState<NexusUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    myFriends(userId).then(
      (list) => {
        if (!dead) setFriends(list);
      },
      (e) => {
        if (dead) return;
        setFriends([]);
        setError(errText(e, "Couldn’t load your Nexus friends."));
      },
    );
    return () => {
      dead = true;
    };
  }, [userId]);

  const free = friends ? invitable(friends, onSong) : [];
  const shown = friends ? invitable(friends, onSong, filter) : [];
  return (
    <div className="dw-friends">
      {friends === null ? <p className="dw-dim">Loading your Nexus friends…</p> : null}
      {friends !== null && friends.length === 0 && !error ? <p className="dw-dim">No Nexus friends yet. Add friends in Nexus Chat and they show up here. Anyone else can be found by username below.</p> : null}
      {friends !== null && friends.length > 0 && free.length === 0 ? <p className="dw-dim">All your Nexus friends are on this song already.</p> : null}
      {free.length > 8 ? (
        <label className="dw-search dw-people-search">
          <Search size={15} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter your friends" aria-label="Filter your friends" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
      ) : null}
      {free.length > 0 && shown.length === 0 ? <p className="dw-dim">No friend matches “{filter.trim()}”.</p> : null}
      {shown.length > 0 ? (
        <ul className="dw-people-list dw-friends-list" aria-label="Your Nexus friends">
          {shown.map((u) => (
            <li key={u.id}>
              <Avatar id={u.id} name={u.name} />
              <span className="dw-people-name">
                <strong>{u.name}</strong>
                {u.username ? <small>@{u.username}</small> : null}
              </span>
              <button
                type="button"
                className="dw-btn dw-btn-sm"
                disabled={disabled || busyId !== null}
                aria-label={`Add ${u.name} to this song`}
                onClick={() => {
                  setBusyId(u.id);
                  setError(null);
                  onAdd(u).then(
                    () => setBusyId(null),
                    (e) => {
                      setBusyId(null);
                      setError(errText(e, "That didn’t work. Try again."));
                    },
                  );
                }}
              >
                {busyId === u.id ? "…" : "Add"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="dw-error">{error}</p> : null}
      <p className="dw-dim">Whoever you add finds the song under “Shared with you” in their 999 Studio.</p>
      <h4>Someone else</h4>
      <PeoplePicker exclude={[userId, ...onSong]} action="Add" disabled={disabled} onPick={onAdd} />
    </div>
  );
}

type InviteWay = "code" | "friends" | "link";
const INVITE_WAYS: { id: InviteWay; label: string }[] = [
  { id: "code", label: "Code" },
  { id: "friends", label: "Friends" },
  { id: "link", label: "Link" },
];

// ---------------------------------------------------------------------------
// Working on a song together

export function ShareDialog({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  if (studio.locked)
    return (
      <Sheet title="Work on this song together" onClose={onClose}>
        <div className="dw-lock-sheet" data-share-locked>
          <p>This song is locked, so it is yours alone. To work on it with other people, take the lock off first.</p>
          {studio.openLock ? (
            <button type="button" className="dw-btn dw-btn-primary" onClick={studio.openLock}>
              Change or remove the lock
            </button>
          ) : null}
        </div>
      </Sheet>
    );
  return <Sharing studio={studio} onClose={onClose} />;
}

function Sharing({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const { share, project, userId } = studio;
  const owner = share.role === "owner";
  const [status, setStatus] = useState<CloudProbe | "checking">("checking");
  const [members, setMembers] = useState<NexusUser[]>([]);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [code, setCode] = useState<JoinCode | null>(null);
  /** are six-digit codes set up on this Nexus? (they came after sharing itself) */
  const [codes, setCodes] = useState<CloudProbe | "checking">("checking");
  /** which way of inviting is showing; until one is picked: the code where there are codes, friends otherwise */
  const [picked, setPicked] = useState<InviteWay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [about, setAbout] = useState<ReportTarget | null>(null);

  // Loads can overlap (one after a change of mine, one because someone joined): only the newest one's answer is shown,
  // so an answer from before a code was made can never wipe that code off the sheet.
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++loadSeq.current;
    const info = await shareInfo(share.ownerId, project.id, owner);
    if (loadSeq.current !== mine) return;
    setMembers(info.members);
    setInvite(info.invite);
    setCode(info.code);
  }, [owner, project.id, share.ownerId]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const s = await sharingStatus(true);
      if (dead) return;
      setStatus(s);
      if (s !== "on") return;
      const c = owner ? await codesStatus(true) : "off";
      if (dead) return;
      setCodes(c);
      try {
        await load();
      } catch (e) {
        if (!dead) setError(errText(e, "Couldn’t load who is on this song."));
      }
    })();
    return () => {
      dead = true;
    };
  }, [load, owner]);

  // Someone came onto the song while the sheet is open (they entered the code, or opened the link): show them.
  const counted = share.members;
  const loaded = status === "on";
  const lastCount = useRef<number | null>(null);
  useEffect(() => {
    if (!loaded) return;
    if (lastCount.current === null) {
      lastCount.current = counted; // the sheet has just loaded the list itself
      return;
    }
    if (lastCount.current === counted) return;
    lastCount.current = counted;
    void load().catch(() => undefined);
  }, [counted, load, loaded]);

  /** Run a sharing change; for the owner, make sure the song is in the cloud and live first. */
  const act = async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      if (owner) await checkPublicName(project.name); // the people who join read it
      if (owner && !(await share.goLive())) throw new Error("This song couldn’t be put in your Nexus account, so it can’t be shared yet. Check your connection and try again.");
      await job();
      await load();
    } catch (e) {
      setError(errText(e, "That didn’t work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const here = new Set(share.peers.map((p) => p.userId));
  const link = invite ? studioLink(window.location.origin, "join", invite.token) : null;
  const way: InviteWay = picked ?? (codes === "on" || codes === "checking" ? "code" : "friends");
  const onSong = members.map((m) => m.id);
  /** Taking someone off the song also switches its join code off: otherwise the same six digits would let them straight back in. */
  const remove = (id: string) =>
    act(async () => {
      await removeMember(share.ownerId, project.id, id);
      if (code) await revokeJoinCode(share.ownerId, project.id);
    });

  return (
    <Sheet title={owner ? "Work on this song together" : "Shared song"} onClose={onClose} wide>
      <div className="dw-share">
        <p className="dw-dim">
          {owner
            ? "People you add open this song from their own 999 Studio. Everyone works on the same song, and changes reach the others within a couple of seconds."
            : `This song belongs to ${share.ownerName}. What you change reaches everyone on it within a couple of seconds.`}
        </p>
        {status === "checking" ? <p className="dw-dim">Checking…</p> : null}
        {status === "off" ? (
          studio.guest ? (
            <SignInNote what="Working together needs a Nexus account, so the people on a song know who is who." onSignIn={studio.signIn} />
          ) : (
            <p className="dw-notice">{SHARING_OFF} Until then, save a project file to hand a song to someone.</p>
          )
        ) : null}
        {status === "unreachable" ? <p className="dw-notice">{SHARING_OFFLINE}</p> : null}
        {status === "on" ? (
          <>
            <section className="dw-share-block" aria-label="People on this song">
              <h3>On this song</h3>
              <ul className="dw-people-list">
                <li>
                  <Avatar id={share.ownerId} name={owner ? "You" : share.ownerName} />
                  <span className="dw-people-name">
                    <strong>{owner ? "You" : share.ownerName}</strong>
                    <small>Owner</small>
                  </span>
                  {!owner && here.has(share.ownerId) ? <span className="dw-here">In the song</span> : null}
                  {!owner ? <PersonMore onOpen={() => setAbout({ kind: "person", ref: share.ownerId, name: share.ownerName, ownerId: share.ownerId, ownerName: share.ownerName })} name={share.ownerName} /> : null}
                </li>
                {members.map((m) => (
                  <li key={m.id}>
                    <Avatar id={m.id} name={m.name} />
                    <span className="dw-people-name">
                      <strong>{m.id === userId ? "You" : m.name}</strong>
                      {m.username ? <small>@{m.username}</small> : null}
                    </span>
                    {here.has(m.id) ? <span className="dw-here">In the song</span> : null}
                    {m.id !== userId ? <PersonMore onOpen={() => setAbout({ kind: "person", ref: m.id, name: m.name, ownerId: m.id, ownerName: m.name })} name={m.name} /> : null}
                    {owner ? (
                      <button type="button" className="dw-ibtn dw-ibtn-sm" disabled={busy} onClick={() => void remove(m.id)} aria-label={`Remove ${m.name} from this song`}>
                        <X size={16} />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {owner && members.length === 0 ? <p className="dw-dim">Nobody else yet.</p> : null}
            </section>

            {owner ? (
              <section className="dw-share-block dw-invite" aria-label="Invite someone">
                <div className="dw-invite-head">
                  <h3>
                    <UserPlus size={15} /> Invite someone
                  </h3>
                  <Seg value={way} options={INVITE_WAYS} onChange={setPicked} label="How to invite" />
                </div>
                {way === "code" ? (
                  <div className="dw-invite-way" data-way="code">
                    {codes === "checking" ? <p className="dw-dim">Checking…</p> : null}
                    {codes === "off" ? <p className="dw-notice">{CODES_OFF} Friends and the link work now.</p> : null}
                    {codes === "unreachable" ? <p className="dw-notice">{SHARING_OFFLINE}</p> : null}
                    {codes === "on" && code ? (
                      <CodeCard
                        key={code.code}
                        code={code}
                        songName={project.name}
                        busy={busy}
                        onNew={() => void act(async () => void (await createJoinCode(project.id)))}
                        onOff={() => void act(() => revokeJoinCode(share.ownerId, project.id))}
                      />
                    ) : null}
                    {codes === "on" && !code ? (
                      <>
                        <p className="dw-dim">
                          Six digits to read out or type in a chat. Whoever enters them under “Join with a code” in their 999 Studio is on this song. A code works for {CODE_MINUTES} minutes.
                        </p>
                        <button type="button" className="dw-btn dw-btn-primary" disabled={busy} onClick={() => void act(async () => void (await createJoinCode(project.id)))}>
                          <KeyRound size={15} /> Show a join code
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                {way === "friends" ? (
                  <div className="dw-invite-way" data-way="friends">
                    <FriendsPanel userId={userId} onSong={onSong} disabled={busy} onAdd={(u) => act(() => addMember(share.ownerId, project.id, u.id))} />
                  </div>
                ) : null}
                {way === "link" ? (
                  <div className="dw-invite-way" data-way="link">
                    {link && invite ? (
                      <>
                        <LinkRow link={link} label="Invite link" title={`Work on “${project.name}” with me in 999 Studio`} />
                        <p className="dw-dim">
                          Anyone with a Nexus account who opens this link joins the song. It works until {new Date(invite.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}.
                        </p>
                        <button type="button" className="dw-btn dw-btn-sm" disabled={busy} onClick={() => void act(() => revokeInvites(share.ownerId, project.id))}>
                          Switch the link off
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="dw-dim">A link you can send in Nexus Chat or anywhere else. Whoever opens it joins the song. It works for two weeks.</p>
                        <button type="button" className="dw-btn" disabled={busy} onClick={() => void act(async () => void (await createInvite(share.ownerId, project.id)))}>
                          <Link2 size={15} /> Create invite link
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </section>
            ) : (
              <section className="dw-share-block">
                <div className="dw-menu-list">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      share.keepCopy();
                    }}
                  >
                    <Copy size={17} /> Keep a copy in my projects
                  </button>
                  {confirmLeave ? (
                    <div className="dw-confirm">
                      <p>Leave “{project.name}”? It disappears from your shared songs. What you added stays in the song.</p>
                      <button type="button" className="dw-btn dw-btn-danger" disabled={busy} onClick={() => void share.leave()}>
                        Leave the song
                      </button>
                      <button type="button" className="dw-btn" onClick={() => setConfirmLeave(false)}>
                        Stay
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="is-danger" onClick={() => setConfirmLeave(true)}>
                      <X size={17} /> Leave this song…
                    </button>
                  )}
                </div>
              </section>
            )}
          </>
        ) : null}
        {error ? <p className="dw-error">{error}</p> : null}
      </div>
      {about ? (
        <SafetySheet
          target={about}
          userId={userId}
          onClose={() => setAbout(null)}
          onBlocked={(id) => {
            studio.notify(`${about.name} is blocked.`);
            // The owner is blocked by someone on their song: that person is off it now. Otherwise just show who is left.
            if (!owner && id === share.ownerId) void share.leave();
            else void load().catch(() => undefined);
          }}
        />
      ) : null}
    </Sheet>
  );
}

/** ⋯ beside someone's name: report or block them. */
function PersonMore({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={onOpen} aria-label={`Report or block ${name}`} title="Report or block" data-person-more={name}>
      <Ellipsis size={16} />
    </button>
  );
}

/**
 * Entering someone's six-digit code, from the projects screen. `onJoin` does the joining and answers with what to
 * tell the person when it did not work, or null when the song is opening.
 */
export function JoinCodeSheet({ onJoin, onClose }: { onJoin: (code: string) => Promise<string | null>; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<CloudProbe | "checking">("checking");
  const sent = useRef("");
  const field = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let dead = false;
    void codesStatus(true).then((c) => {
      if (!dead) setCodes(c);
    });
    return () => {
      dead = true;
    };
  }, []);

  const join = async (digits: string) => {
    if (busy || !isCode(digits)) return;
    sent.current = digits;
    setBusy(true);
    setError(null);
    let problem: string | null;
    try {
      problem = await onJoin(digits);
    } catch (e) {
      problem = errText(e, "That code couldn’t be checked. Try again in a moment.");
    }
    setBusy(false);
    if (problem === null) return onClose();
    setError(problem);
    field.current?.select();
  };

  return (
    <Sheet title="Join with a code" onClose={onClose}>
      <form
        className="dw-join"
        onSubmit={(e) => {
          e.preventDefault();
          void join(value);
        }}
      >
        <p className="dw-dim">Enter the six digits the song’s owner showed you. You are on their song as soon as they match.</p>
        {codes === "off" ? <p className="dw-notice">{CODES_OFF} Ask for the invite link instead.</p> : null}
        {/* The size is set on this wrapper, not on the field: on phones Nexus sizes every text field from its
            parent ("max(16px, 1em)", so iPhone does not zoom in), and a rule on the field itself loses to that. */}
        <div className="dw-join-digits">
          <input
            ref={field}
            className="dw-join-field"
            value={value}
            onChange={(e) => {
              const digits = cleanCode(e.target.value);
              setValue(digits);
              if (error) setError(null);
              // The sixth digit sends it. Six digits that were just refused are not sent again by themselves
              // (a paste of the same code); once the field has been edited, typing them again is a new try.
              if (digits.length < CODE_LENGTH) sent.current = "";
              else if (digits !== sent.current) void join(digits);
            }}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            enterKeyHint="go"
            maxLength={11}
            placeholder="000000"
            aria-label="Six-digit join code"
            aria-invalid={error ? true : undefined}
            disabled={busy || codes === "off"}
            autoFocus
          />
        </div>
        {busy ? (
          <p className="dw-busy" role="status">
            <span className="dw-spinner" />
            Checking the code…
          </p>
        ) : null}
        {error ? (
          <p className="dw-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="dw-btn dw-btn-primary dw-btn-big" disabled={busy || !isCode(value) || codes === "off"}>
          Join the song
        </button>
        <p className="dw-dim">A code works for {CODE_MINUTES} minutes. If theirs has run out, they can show a new one from the song’s sharing sheet.</p>
      </form>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// The preset side of the effects rack

type Source = "builtin" | "mine" | "shared";

const KIND_CATEGORY: Record<DawTrack["kind"], FxCategory> = { audio: "Voice", keys: "Keys & Synth", drums: "Drums" };
const SOURCES: { id: Source; label: string }[] = [
  { id: "builtin", label: "Built-in" },
  { id: "mine", label: "Mine" },
  { id: "shared", label: "Shared" },
];

const modulesLine = (fx: DawFx) => rackModules(fx).join(", ") || "A clean, dry channel";

export function PresetBrowser({ studio, track, clean }: { studio: Studio; track: DawTrack; clean: boolean }) {
  const { presets, userId } = studio;
  const fx = track.fx;
  const builtin = FX_PRESETS.find((p) => p.id === fx.preset) ?? null;
  const [source, setSource] = useState<Source>(isStudioPresetRef(fx.preset) ? "shared" : fx.preset.startsWith("user:") ? "mine" : "builtin");
  const [importing, setImporting] = useState(false);
  /** a preset of someone else, opened with its ⋯: save, take off the list, report, block */
  const [about, setAbout] = useState<{ preset: SharedPreset; sent: boolean } | null>(null);
  const [category, setCategory] = useState<FxCategory>(builtin?.category ?? KIND_CATEGORY[track.kind]);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [status, setStatus] = useState<CloudProbe | "checking">("checking");
  const [sent, setSent] = useState<SharedPreset[]>([]);
  const [library, setLibrary] = useState<SharedPreset[]>([]);
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const seq = useRef(0);
  const editing = editId ? (presets.mine.find((p) => p.id === editId) ?? null) : null;
  useModalKeys(studio, saving || importing || editing !== null || about !== null);

  const setRack = (next: DawFx) => studio.updateTrack(track.id, (t) => ({ ...t, fx: next }));

  // Shared tab: what people sent me, and the library (filtered as I type).
  useEffect(() => {
    if (source !== "shared") return;
    const mine = ++seq.current;
    const t = window.setTimeout(
      async () => {
        try {
          const s = await sharingStatus();
          if (seq.current !== mine) return;
          setStatus(s);
          if (s !== "on") return;
          const [a, b, hidden] = await Promise.all([presetsSentToMe(), presetLibrary(query), blockedIds(userId)]);
          if (seq.current !== mine) return;
          setSent(withoutBlocked(a, hidden));
          setLibrary(withoutBlocked(b, hidden));
          setLoadError(null);
        } catch (e) {
          if (seq.current === mine) setLoadError(errText(e, "Couldn’t load shared presets."));
        }
      },
      query ? 300 : 0,
    );
    return () => clearTimeout(t);
  }, [source, query, userId]);

  const refreshPresets = presets.refresh;
  useEffect(() => {
    if (source === "mine") refreshPresets();
  }, [source, refreshPresets]);

  const keep = (p: SharedPreset) => {
    const made = presets.save(p.name, p.category, p.fx);
    studio.notify(made ? `“${made.name}” is in your presets now.` : `Your preset book is full (${MAX_PRESETS}). Delete a few first.`, made ? "info" : "error");
  };

  const drop = async (p: SharedPreset) => {
    seq.current += 1; // a list that is still loading would bring the row back
    try {
      await unsendPreset(p.id, userId);
      setSent((list) => list.filter((x) => x.id !== p.id));
    } catch (e) {
      studio.notify(errText(e, "Couldn’t remove that preset."), "error");
    }
  };

  const sharedRow = (p: SharedPreset, mine: boolean) => (
    <div key={`${mine ? "s" : "l"}-${p.id}`} className="dw-preset-row">
      <button type="button" role="option" aria-selected={fx.preset === userPresetRef(p.id)} className={`dw-pick${fx.preset === userPresetRef(p.id) ? " is-on" : ""}`} onClick={() => setRack(applyPreset(p))}>
        <strong>{p.name}</strong>
        <span>{p.ownerId === STUDIO_OWNER.id ? (STUDIO_LIBRARY_BLURBS[p.id] ?? modulesLine(p.fx)) : `By ${p.ownerId === userId ? "you" : p.ownerName}. ${modulesLine(p.fx)}`}</span>
      </button>
      {p.ownerId !== userId ? (
        <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => keep(p)} aria-label={`Save ${p.name} to my presets`} title="Save to my presets">
          <Plus size={16} />
        </button>
      ) : null}
      {p.ownerId !== userId && p.ownerId !== STUDIO_OWNER.id ? (
        <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => setAbout({ preset: p, sent: mine })} aria-label={`${p.name}: ${mine ? "remove, " : ""}report or block`} title={mine ? "Remove, report or block" : "Report or block"} data-preset-more={p.name}>
          <Ellipsis size={16} />
        </button>
      ) : null}
    </div>
  );

  return (
    <aside className="dw-side dw-rack-presets">
      <Seg<Source> value={source} options={SOURCES} onChange={setSource} label="Which presets to show" />

      {source === "builtin" ? (
        <>
          <label className="dw-field">
            <span>Presets for</span>
            <select className="dw-input" value={category} onChange={(e) => setCategory(e.target.value as FxCategory)}>
              {FX_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <div className="dw-preset-list" role="listbox" aria-label="Effect presets">
            <button type="button" role="option" aria-selected={!fx.preset && clean} className={`dw-pick${!fx.preset && clean ? " is-on" : ""}`} onClick={() => setRack(fxFromPreset(""))}>
              <strong>No effects</strong>
              <span>A clean, dry channel.</span>
            </button>
            {FX_PRESETS.filter((p) => p.category === category).map((p) => (
              <button key={p.id} type="button" role="option" aria-selected={fx.preset === p.id} className={`dw-pick${fx.preset === p.id ? " is-on" : ""}`} onClick={() => setRack(fxFromPreset(p.id))}>
                <strong>{p.name}</strong>
                <span>{p.blurb}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      {source === "mine" ? (
        <>
          <div className="dw-preset-acts">
            <button type="button" className="dw-btn dw-btn-primary dw-preset-save" onClick={() => setSaving(true)}>
              <Save size={15} /> Save this chain as a preset
            </button>
            <button type="button" className="dw-btn dw-preset-save" onClick={() => setImporting(true)} data-preset-import="">
              <Download size={15} /> Bring one in from BandLab or another app
            </button>
          </div>
          {presets.mine.length === 0 ? (
            <p className="dw-dim dw-preset-empty">Dial in a sound, then save it here. A preset keeps the whole rack{track.kind === "audio" ? ": AutoPitch, EQ and every effect" : ": EQ and every effect"}.</p>
          ) : (
            <div className="dw-preset-list" role="listbox" aria-label="My presets">
              {presets.mine.map((p) => (
                <div key={p.id} className="dw-preset-row">
                  <button type="button" role="option" aria-selected={fx.preset === userPresetRef(p.id)} className={`dw-pick${fx.preset === userPresetRef(p.id) ? " is-on" : ""}`} onClick={() => setRack(applyPreset(p))}>
                    <strong>{p.name}</strong>
                    <span>{modulesLine(p.fx)}</span>
                  </button>
                  <button type="button" className="dw-ibtn dw-ibtn-sm" onClick={() => setEditId(p.id)} aria-label={`${p.name}: rename, share or delete`} title="Rename, share or delete">
                    <Ellipsis size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="dw-hint dw-preset-where">{presets.cloud === "synced" ? "Saved to your Nexus account." : presets.cloud === "offline" ? "Kept on this device until Nexus answers again." : "Kept on this device."}</p>
        </>
      ) : null}

      {source === "shared" ? (
        <>
          <label className="dw-search dw-preset-search">
            <Search size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the library" aria-label="Search the preset library" />
          </label>
          <div className="dw-preset-list" role="listbox" aria-label="Shared presets">
            {status === "on" && sent.length > 0 && !query ? <p className="dw-side-title">Sent to you</p> : null}
            {status === "on" && !query ? sent.map((p) => sharedRow(p, true)) : null}
            <p className="dw-side-title">Library</p>
            {/* The studio's own shelf: in the app itself, so it is there before anyone has published and without the cloud. */}
            {studioLibrary(query).map((p) => sharedRow(p, false))}
            {status === "on" ? library.map((p) => sharedRow(p, false)) : null}
            {studioLibrary(query).length === 0 && (status !== "on" || library.length === 0) ? <p className="dw-dim dw-preset-empty">{status === "on" || status === "checking" ? "No preset in the library matches that." : "Nothing on the studio’s shelf matches that."}</p> : null}
          </div>
          {status === "checking" ? <p className="dw-hint dw-preset-where">Checking for presets from other people…</p> : null}
          {status === "on" && !query ? <p className="dw-hint dw-preset-where">Publish one of yours from Mine and it is listed here for everyone.</p> : null}
          {status === "off" ? (
            studio.guest ? (
              <SignInNote what="Presets from other people need a Nexus account. The studio’s own shelf works without one." onSignIn={studio.signIn} />
            ) : (
              <p className="dw-hint dw-preset-where">{SHARING_OFF} The studio’s own shelf and your presets work without it.</p>
            )
          ) : null}
          {status === "unreachable" ? <p className="dw-hint dw-preset-where">{SHARING_OFFLINE} The studio’s own shelf is still here.</p> : null}
          {loadError ? <p className="dw-error">{loadError}</p> : null}
        </>
      ) : null}

      {saving ? (
        <PresetSaveSheet
          studio={studio}
          track={track}
          onClose={() => setSaving(false)}
          onSaved={(p) => {
            setSaving(false);
            studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, preset: userPresetRef(p.id) } }));
            studio.notify(`Saved “${p.name}” to your presets.`);
          }}
        />
      ) : null}
      {importing ? (
        <PresetImportSheet
          studio={studio}
          track={track}
          onClose={() => setImporting(false)}
          onSaved={(p) => {
            setImporting(false);
            studio.updateTrack(track.id, (t) => ({ ...t, fx: applyPreset(p) }));
            studio.notify(`“${p.name}” is in your presets and on ${track.name}. Tune it by ear from here.`);
          }}
        />
      ) : null}
      {editing ? <PresetSheet studio={studio} preset={editing} track={track} onClose={() => setEditId(null)} /> : null}
      {about ? (
        <SafetySheet
          target={{ kind: "preset", ref: about.preset.id, name: about.preset.name, ownerId: about.preset.ownerId, ownerName: about.preset.ownerName }}
          userId={userId}
          onClose={() => setAbout(null)}
          onBlocked={(id) => {
            seq.current += 1; // a list still loading was asked for before the block
            setSent((l) => l.filter((x) => x.ownerId !== id));
            setLibrary((l) => l.filter((x) => x.ownerId !== id));
            studio.notify(`${about.preset.ownerName} is blocked. Their presets are hidden.`);
          }}
          more={
            about.sent ? (
              <button
                type="button"
                onClick={() => {
                  void drop(about.preset);
                  setAbout(null);
                }}
              >
                <X size={17} /> Remove from this list
              </button>
            ) : null
          }
        />
      ) : null}
    </aside>
  );
}

const IMPORT_EXAMPLE = "AutoPitch Modern Rap\nNoise gate\nEQ bright, high-pass 120 Hz\nDe-esser\nCompressor heavy\nReverb plate 25%\nDelay 1/8 20%";

/**
 * Bring a preset in from another app by its recipe. Nothing is fetched: a
 * link pasted here is recognised and explained, not opened.
 */
function PresetImportSheet({ studio, track, onClose, onSaved }: { studio: Studio; track: DawTrack; onClose: () => void; onSaved: (p: UserPreset) => void }) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const result = useMemo(() => readChain(text), [text]);
  const save = () => {
    if (result.used === 0) return;
    const p = studio.presets.save(name.trim() || "Imported preset", KIND_CATEGORY[track.kind], result.fx);
    if (p) onSaved(p);
    else setError(`Your preset book is full (${MAX_PRESETS}). Delete a few presets first.`);
  };
  return (
    <Sheet title="Bring in a preset" onClose={onClose}>
      <form
        className="dw-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="dw-dim">
          Other apps keep their presets to themselves. A BandLab preset link only opens inside BandLab, and BandLab has no way to export one. What you can bring is the recipe: open your preset there, then list its effects here, one per line, with a
          setting where you know it. 999 Studio builds the closest chain from its own effects. It is a starting point to tune by ear, not a copy.
        </p>
        <label className="dw-field">
          <span>The effects in your preset</span>
          <textarea className="dw-input dw-import-text" rows={7} value={text} maxLength={CHAIN_TEXT_MAX} onChange={(e) => setText(e.target.value)} placeholder={IMPORT_EXAMPLE} autoFocus data-import-text="" />
        </label>
        {result.link ? (
          <p className="dw-error" role="status" data-import-link="">
            {result.link === "that site" ? "999 Studio can’t read a preset from a link." : `999 Studio can’t read a ${result.link} link: the page behind it holds no settings, only a button that opens ${result.link}.`} List the preset’s effects above instead.
          </p>
        ) : null}
        {result.lines.length > 0 ? (
          <ul className="dw-import-lines" aria-label="What each line becomes" data-import-lines="">
            {result.lines.map((l, i) => (
              <li key={`${i}-${l.text}`} className={l.module ? "" : "is-out"}>
                <span className="dw-import-src">{l.text}</span>
                <span className="dw-import-to">{l.module ? `${l.module}: ${l.note}` : l.note}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <label className="dw-field">
          <span>Name</span>
          <input className="dw-input" value={name} maxLength={PRESET_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Imported preset" data-import-name="" />
        </label>
        {error ? <p className="dw-error">{error}</p> : null}
        <button type="submit" className="dw-btn dw-btn-primary dw-btn-big" disabled={result.used === 0} data-import-save="">
          {result.used === 0 ? "List at least one effect" : `Save and put on ${track.name}`}
        </button>
      </form>
    </Sheet>
  );
}

function PresetSaveSheet({ studio, track, onClose, onSaved }: { studio: Studio; track: DawTrack; onClose: () => void; onSaved: (p: UserPreset) => void }) {
  const from = FX_PRESETS.find((p) => p.id === track.fx.preset);
  const [name, setName] = useState(from ? `My ${from.name}` : `${track.name} rack`.slice(0, PRESET_NAME_MAX));
  const [category, setCategory] = useState<FxCategory>(from?.category ?? KIND_CATEGORY[track.kind]);
  const [error, setError] = useState<string | null>(null);
  const modules = rackModules(track.fx);
  const save = () => {
    const p = studio.presets.save(name, category, track.fx);
    if (p) onSaved(p);
    else setError(`Your preset book is full (${MAX_PRESETS}). Delete a few presets first.`);
  };
  return (
    <Sheet title="Save as preset" onClose={onClose}>
      <form
        className="dw-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="dw-field">
          <span>Name</span>
          <input className="dw-input" value={name} maxLength={PRESET_NAME_MAX} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="dw-field">
          <span>For</span>
          <select className="dw-input" value={category} onChange={(e) => setCategory(e.target.value as FxCategory)}>
            {FX_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <p className="dw-dim">{modules.length ? `Saves every knob of this rack. In use now: ${modules.join(", ")}.` : "This rack is clean right now. Turn on an effect first if you want the preset to do something."}</p>
        {error ? <p className="dw-error">{error}</p> : null}
        <button type="submit" className="dw-btn dw-btn-primary dw-btn-big" disabled={!name.trim()}>
          Save preset
        </button>
      </form>
    </Sheet>
  );
}

/** One of my presets: rename, update from the rack, share (send, library, link), delete. */
function PresetSheet({ studio, preset, track, onClose }: { studio: Studio; preset: UserPreset; track: DawTrack; onClose: () => void }) {
  const { presets, userId } = studio;
  const [name, setName] = useState(preset.name);
  const [status, setStatus] = useState<CloudProbe | "checking">("checking");
  const [sharing, setSharing] = useState<PresetSharing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const presetRef = useRef(preset);
  presetRef.current = preset;

  useEffect(() => {
    let dead = false;
    (async () => {
      const s = await sharingStatus(true);
      if (dead) return;
      setStatus(s);
      if (s !== "on") return;
      try {
        const info = await presetSharing(userId, presetRef.current);
        if (!dead) setSharing(info);
      } catch (e) {
        if (!dead) setError(errText(e, "Couldn’t load how this preset is shared."));
      }
    })();
    return () => {
      dead = true;
    };
  }, [userId, preset.id]);

  const commitName = async () => {
    const next = cleanPresetName(name);
    if (!next || next === preset.name) return setName(preset.name);
    const seen = sharing && (sharing.isPublic || sharing.token || sharing.people.length > 0);
    if (seen) {
      try {
        await checkPublicName(next);
      } catch (e) {
        setError(errText(e, "That name can’t be used."));
        return setName(preset.name);
      }
    }
    presets.update(preset.id, { name: next });
  };

  /** Run a sharing change, then show how the preset is shared now. */
  const act = async (job: () => Promise<void>, shows = false) => {
    setBusy(true);
    setError(null);
    try {
      if (shows) await checkPublicName(presetRef.current.name); // from here on other people read it
      await job();
      setSharing(await presetSharing(userId, presetRef.current));
    } catch (e) {
      setError(errText(e, "That didn’t work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const link = sharing?.token ? studioLink(window.location.origin, "preset", sharing.token) : null;

  return (
    <Sheet title="Preset" onClose={onClose} wide>
      <div className="dw-share">
        <label className="dw-field">
          <span>Name</span>
          <input
            className="dw-input"
            value={name}
            maxLength={PRESET_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void commitName()}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        </label>
        <label className="dw-field">
          <span>For</span>
          <select className="dw-input" value={preset.category} onChange={(e) => presets.update(preset.id, { category: e.target.value as FxCategory })}>
            {FX_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <p className="dw-dim">{modulesLine(preset.fx)}.</p>
        <button
          type="button"
          className="dw-btn"
          onClick={() => {
            presets.update(preset.id, { fx: track.fx });
            studio.updateTrack(track.id, (t) => ({ ...t, fx: { ...t.fx, preset: userPresetRef(preset.id) } }));
            studio.notify(`“${preset.name}” now holds the rack of ${track.name}.`);
          }}
        >
          <Save size={15} /> Replace with the rack of {track.name}
        </button>

        <section className="dw-share-block" aria-label="Share this preset">
          <h3>
            <Users size={15} /> Share
          </h3>
          {status === "checking" ? <p className="dw-dim">Checking…</p> : null}
          {status === "off" ? studio.guest ? <SignInNote what="Sharing a preset needs a Nexus account." onSignIn={studio.signIn} /> : <p className="dw-notice">{SHARING_OFF} The preset works and stays on this device.</p> : null}
          {status === "unreachable" ? <p className="dw-notice">{SHARING_OFFLINE}</p> : null}
          {status === "on" && sharing ? (
            <>
              <div className="dw-share-row">
                <div>
                  <strong>In the library</strong>
                  <p className="dw-dim">Every Nexus user can find it under Shared and use it.</p>
                </div>
                <Switch on={sharing.isPublic} label="Show this preset in the library" onChange={(on) => void act(() => setPresetPublic(preset.id, on), on)} />
              </div>

              <div className="dw-share-sub">
                <strong>Send to a Nexus user</strong>
                {sharing.people.length > 0 ? (
                  <ul className="dw-people-list">
                    {sharing.people.map((u) => (
                      <li key={u.id}>
                        <Avatar id={u.id} name={u.name} />
                        <span className="dw-people-name">
                          <strong>{u.name}</strong>
                          {u.username ? <small>@{u.username}</small> : null}
                        </span>
                        <button type="button" className="dw-ibtn dw-ibtn-sm" disabled={busy} onClick={() => void act(() => unsendPreset(preset.id, u.id))} aria-label={`Take the preset back from ${u.name}`}>
                          <X size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <PeoplePicker exclude={[userId, ...sharing.people.map((u) => u.id)]} action="Send" disabled={busy} onPick={(u) => act(() => sendPreset(preset.id, u.id), true)} />
              </div>

              <div className="dw-share-sub">
                <strong>Link</strong>
                {link ? (
                  <>
                    <LinkRow link={link} label="Preset link" title={`“${preset.name}”, a 999 Studio preset`} />
                    <p className="dw-dim">Anyone who opens it can add the preset to their own. Switching it off stops the link; copies people already saved stay theirs.</p>
                    <button type="button" className="dw-btn dw-btn-sm" disabled={busy} onClick={() => void act(async () => void (await setPresetLink(preset.id, false)))}>
                      Switch the link off
                    </button>
                  </>
                ) : (
                  <button type="button" className="dw-btn" disabled={busy} onClick={() => void act(async () => void (await setPresetLink(preset.id, true)), true)}>
                    <Link2 size={15} /> Create link
                  </button>
                )}
              </div>
            </>
          ) : null}
          {error ? <p className="dw-error">{error}</p> : null}
        </section>

        <div className="dw-menu-list">
          {confirm ? (
            <div className="dw-confirm">
              <p>Delete “{preset.name}”? Tracks that use it keep their sound. People you sent it to lose it; copies they saved stay.</p>
              <button
                type="button"
                className="dw-btn dw-btn-danger"
                onClick={() => {
                  presets.remove(preset.id);
                  onClose();
                }}
              >
                Delete preset
              </button>
              <button type="button" className="dw-btn" onClick={() => setConfirm(false)}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" className="is-danger" onClick={() => setConfirm(true)}>
              <Trash2 size={17} /> Delete…
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** A preset that arrived by link, shown on the projects screen. */
export function LinkedPresetSheet({ preset, presets, onClose }: { preset: SharedPreset; presets: PresetsApi; onClose: (note?: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const modules = rackModules(preset.fx);
  return (
    <Sheet title="A preset for you" onClose={() => onClose()}>
      <div className="dw-share">
        <div className="dw-linked">
          <strong>{preset.name}</strong>
          <span>
            By {preset.ownerName}, for {preset.category.toLowerCase()}
          </span>
          <span>{modules.length ? modules.join(", ") : "A clean, dry channel"}</span>
        </div>
        {error ? <p className="dw-error">{error}</p> : null}
        <button
          type="button"
          className="dw-btn dw-btn-primary dw-btn-big"
          onClick={() => {
            const made = presets.save(preset.name, preset.category, preset.fx);
            if (made) onClose(`“${made.name}” is in your presets. Open a song, pick a track and look under Effects, Mine.`);
            else setError(`Your preset book is full (${MAX_PRESETS}). Delete a few presets first.`);
          }}
        >
          <Plus size={16} /> Add to my presets
        </button>
        <button type="button" className="dw-btn" onClick={() => onClose()}>
          Not now
        </button>
      </div>
    </Sheet>
  );
}
