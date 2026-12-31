"use client";

// 999 Studio (1.111.0) — Privacy and security: what the studio keeps and where,
// who can see it, and the switches and buttons that change that, down to
// deleting the account. Reached from the sign-in screen, the projects
// screen and the studio menu. What it says has to stay true: when the studio
// starts keeping something new, it belongs here and in /privacy.

import { useCallback, useEffect, useState } from "react";
import { Ban, Database, Eye, ExternalLink, LogOut, Mic, MonitorSmartphone, Smartphone, Trash2, UserX } from "lucide-react";
import { setSyncAllowed, syncAllowed } from "@/lib/dawCloud";
import { type AccountUsage, CONTACT, accountUsage, clearAccount, deleteNexusAccount, deletionCheck, removeUnused } from "@/lib/dawPrivacy";
import { formatBytes } from "@/lib/dawProjectFile";
import { type Blocked, listBlocked, unblockPerson } from "@/lib/dawSafety";
import { type DeviceUsage, deviceUsage, wipeAccount } from "@/lib/dawStore";
import { supabase } from "@/lib/supabase";
import { Sheet } from "./DawDialogs";
import { AppLockSection } from "./DawLocks";
import { Switch } from "./Knob";

const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (songs: number, recordings: number, bytes: number) => (songs === 0 && recordings === 0 ? "Nothing" : `${count(songs, "song")} and ${count(recordings, "recording")}${bytes ? `, ${formatBytes(bytes)}` : ""}`);

/** The links Apple and everyone else should be able to find: on the sign-in screen, the projects screen and in the sheet. */
export function PrivacyLinks({ onOpen }: { onOpen?: () => void }) {
  return (
    <span className="dw-links">
      {onOpen ? (
        <button type="button" onClick={onOpen} data-open-privacy>
          Privacy and security
        </button>
      ) : null}
      {/* a new window: in the iPhone app that is Safari, so the studio is not replaced by a page without a way back */}
      <a href="/privacy" target="_blank" rel="noopener">
        Privacy policy
      </a>
      <a href="/guidelines" target="_blank" rel="noopener">
        Community guidelines
      </a>
    </span>
  );
}

/** A lost phone, a borrowed computer: every other sign-in of this account ends (1.111.0). */
function OtherSignIns() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const go = async () => {
    setState("busy");
    const { error } = await supabase.auth.signOut({ scope: "others" });
    setState(error ? "failed" : "done");
  };
  return (
    <section>
      <h3>
        <MonitorSmartphone size={17} /> Your other devices
      </h3>
      <p>Lost a phone, or signed in on someone else’s computer? Sign out everywhere else at once. This device stays signed in.</p>
      {state === "done" ? (
        <p className="dw-privacy-now" role="status">
          Done. Your other devices have to sign in again, at the latest in about an hour.
        </p>
      ) : (
        <button type="button" className="dw-btn dw-btn-sm" onClick={() => void go()} disabled={state === "busy"} data-sign-out-others>
          <LogOut size={15} /> {state === "busy" ? "Signing them out…" : "Sign out everywhere else"}
        </button>
      )}
      {state === "failed" ? <p className="dw-error">That didn’t go through. Check your connection and try again.</p> : null}
    </section>
  );
}

type Danger = "device" | "studio" | "account";

export function PrivacySheet({
  userId,
  guest,
  manage,
  onSyncChange,
  onGone,
  onClose,
}: {
  /** null on the sign-in screen: only what the studio does, nothing to manage yet */
  userId: string | null;
  guest: boolean;
  /** false inside a song: it is being saved as one works, so data is deleted from the projects screen */
  manage: boolean;
  onSyncChange?: (on: boolean) => void;
  /** the device's data (and maybe more) is gone: start over */
  onGone?: (what: Danger) => void;
  onClose: () => void;
}) {
  const account = userId !== null && !guest;
  const [device, setDevice] = useState<DeviceUsage | null>(null);
  const [cloud, setCloud] = useState<AccountUsage | null | "unknown">(null);
  const [sync, setSync] = useState(() => (userId ? syncAllowed(userId) : true));
  const [blocked, setBlocked] = useState<Blocked[] | null>(null);
  const [danger, setDanger] = useState<Danger | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setDevice(await deviceUsage(userId));
    if (!account) return;
    setCloud(await accountUsage(userId).then((u) => u ?? "unknown", () => "unknown" as const));
  }, [account, userId]);
  useEffect(() => {
    void load();
  }, [load]);

  const showBlocked = async () => {
    if (!userId) return;
    setError(null);
    try {
      setBlocked(await listBlocked(userId));
    } catch (e) {
      setError(said(e, "Your block list couldn’t be loaded."));
    }
  };

  const tidy = async () => {
    if (!userId || busy || !cloud || cloud === "unknown") return;
    setBusy(true);
    setError(null);
    try {
      await removeUnused(userId, cloud.unused.ids);
      await load();
    } catch (e) {
      setError(said(e, "Those recordings couldn’t be removed. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Privacy and security" onClose={onClose} wide>
      <div className="dw-privacy" data-privacy>
        {userId ? <AppLockSection /> : null}
        <section>
          <h3>
            <Smartphone size={17} /> On this device
          </h3>
          <p>Your songs, recordings, presets and settings are kept in this browser or app. They work without a connection.</p>
          {userId ? <p className="dw-privacy-now" data-usage="device">{device ? `Here now: ${list(device.songs, device.recordings, device.bytes)}.` : "Counting…"}</p> : null}
        </section>

        <section>
          <h3>
            <Database size={17} /> In your Nexus account
          </h3>
          {account && userId ? (
            <>
              <p>Songs, recordings and presets are copied to your account, so they open on your other devices. Files you save to Nexus Drive are there until you delete them.</p>
              <p className="dw-privacy-now" data-usage="account">
                {cloud === null ? "Counting…" : cloud === "unknown" ? "Your account couldn’t be asked right now." : `In your account now: ${list(cloud.songs, cloud.recordings, cloud.bytes)}${cloud.presets ? `, and ${count(cloud.presets, "preset")}` : ""}.`}
              </p>
              <label className="dw-check">
                <Switch
                  on={sync}
                  label="Keep my songs in my Nexus account"
                  onChange={(on) => {
                    setSync(on);
                    setSyncAllowed(userId, on);
                    onSyncChange?.(on);
                  }}
                />
                <span>
                  Keep my songs in my Nexus account
                  <small>{sync ? "Switch it off and new changes stay on this device. A song you share is still sent, so the others can work on it." : "Off: changes stay on this device. What is in your account already stays there until you delete it."}</small>
                </span>
              </label>
              {cloud && cloud !== "unknown" && cloud.unused.ids.length > 0 ? (
                <div className="dw-privacy-row" data-unused>
                  <p>
                    {count(cloud.unused.ids.length, "recording")} ({formatBytes(cloud.unused.bytes)}) in your account {cloud.unused.ids.length === 1 ? "is" : "are"} in none of your songs any more.
                  </p>
                  <button type="button" className="dw-btn dw-btn-sm" onClick={() => void tidy()} disabled={busy}>
                    {busy ? "Removing…" : "Remove them"}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <p>{guest ? "Nothing. You are using the studio without an account, so your songs never leave this device unless you export them." : "Nothing until you sign in. You can use the studio without an account, and then your songs never leave the device unless you export them."}</p>
          )}
        </section>

        {account && userId ? <OtherSignIns /> : null}

        <section>
          <h3>
            <Mic size={17} /> Microphone
          </h3>
          <p>It is on while you record and while Hear myself is on, and at no other time. What you record becomes a take in your song. While you only hear yourself, nothing is kept. None of it goes anywhere else. You can take the permission back in your device’s settings.</p>
        </section>

        <section>
          <h3>
            <Eye size={17} /> Who sees what
          </h3>
          <p>Your songs are yours alone until you invite someone, show a join code, or send a link. People on a song see all of it and your Nexus name. A preset you put in the library shows your Nexus name to everyone.</p>
          <p>Nexus counts page views (the page, country, kind of device) without third-party cookies, and invite links are left out of it. There are no ads, no tracking across other apps, and nothing is sold.</p>
        </section>

        {account && userId ? (
          <section>
            <h3>
              <Ban size={17} /> Blocked people
            </h3>
            {blocked === null ? (
              <>
                <p>You don’t see each other’s presets or songs. It is the same list as in Nexus Chat. To block or report someone, use the ⋯ next to their preset, song or name.</p>
                <button type="button" className="dw-btn dw-btn-sm" onClick={() => void showBlocked()} data-show-blocked>
                  Show blocked people
                </button>
              </>
            ) : blocked.length === 0 ? (
              <p>Nobody is blocked.</p>
            ) : (
              <ul className="dw-people-list" aria-label="Blocked people">
                {blocked.map((b) => (
                  <li key={b.id}>
                    <span className="dw-people-name">
                      <strong>{b.name}</strong>
                    </span>
                    <button
                      type="button"
                      className="dw-btn dw-btn-sm"
                      onClick={() =>
                        void unblockPerson(userId, b.id).then(
                          () => setBlocked((l) => (l ?? []).filter((x) => x.id !== b.id)),
                          (e) => setError(said(e, "That person couldn’t be unblocked.")),
                        )
                      }
                    >
                      Unblock
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {error ? <p className="dw-error">{error}</p> : null}

        {userId ? (
          <section className="dw-privacy-delete">
            <h3>
              <Trash2 size={17} /> Delete
            </h3>
            {!manage ? (
              <p>Close this song first: your data is deleted from the projects screen.</p>
            ) : danger ? (
              <Delete what={danger} userId={userId} guest={guest} device={device} onCancel={() => setDanger(null)} onGone={(w) => onGone?.(w)} />
            ) : (
              <div className="dw-menu-list">
                <button type="button" className="is-danger" onClick={() => setDanger("device")} data-delete="device">
                  <Smartphone size={17} /> Everything on this device…
                </button>
                {account ? (
                  <>
                    <button type="button" className="is-danger" onClick={() => setDanger("studio")} data-delete="studio">
                      <Database size={17} /> Everything 999 Studio has, on all devices…
                    </button>
                    <button type="button" className="is-danger" onClick={() => setDanger("account")} data-delete="account">
                      <UserX size={17} /> My Nexus account…
                    </button>
                  </>
                ) : null}
              </div>
            )}
          </section>
        ) : null}

        <footer>
          <PrivacyLinks />
          <a href={`mailto:${CONTACT}?subject=999%20Studio%20privacy`}>
            <ExternalLink size={13} /> {CONTACT}
          </a>
        </footer>
      </div>
    </Sheet>
  );
}

/** The last step of each kind of deleting: what goes, what stays, and a confirmation that fits how final it is. */
function Delete({ what, userId, guest, device, onCancel, onGone }: { what: Danger; userId: string; guest: boolean; device: DeviceUsage | null; onCancel: () => void; onGone: (what: Danger) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [who, setWho] = useState<{ username: string; email: string; hasPassword: boolean } | null>(null);

  useEffect(() => {
    if (what !== "account") return;
    let dead = false;
    deletionCheck(userId).then(
      (w) => !dead && setWho(w),
      (e) => !dead && setError(said(e, "Your account couldn’t be checked. Try again.")),
    );
    return () => {
      dead = true;
    };
  }, [userId, what]);

  const go = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (what === "device") await wipeAccount(userId);
      else if (what === "studio") {
        await clearAccount(userId);
        await wipeAccount(userId);
      } else if (who) await deleteNexusAccount(userId, who, password);
      onGone(what);
    } catch (e) {
      setError(said(e, "That didn’t finish. Check your connection and try again."));
      setBusy(false);
    }
  };

  const word = typed.trim() === "DELETE";
  const ready = what === "device" ? true : what === "studio" ? word : word && !!who && name.trim().toLowerCase() === who.username.toLowerCase() && (!who.hasPassword || password.length > 0);
  return (
    <form
      className="dw-confirm dw-delete"
      data-confirm={what}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void go();
      }}
    >
      {what === "device" ? (
        <>
          <p>
            <strong>This removes {device ? list(device.songs, device.recordings, device.bytes).toLowerCase() : "your songs and recordings"} from this device</strong>, with their history and your presets.{" "}
            {guest ? "You are not signed in, so there is no other copy unless you exported one. This can’t be undone." : "You are signed out here as well. What is in your Nexus account stays there; a song that never synced is gone for good."}
          </p>
        </>
      ) : what === "studio" ? (
        <p>
          <strong>This deletes every song, recording and preset 999 Studio has</strong>, from your account and from each of your devices the next time it syncs. People you shared a song with lose it too. Files in Nexus Drive, songs in Cutroom and the rest of your Nexus account stay. This can’t be undone.
        </p>
      ) : (
        <p>
          <strong>This deletes your whole Nexus account</strong>, not only 999 Studio: your profile and sign-in, your songs, your Nexus Drive files and other uploads, and your access to your chats. You are signed out everywhere. This can’t be undone, so save what you want to keep first.
        </p>
      )}
      {what === "account" && who ? (
        <label className="dw-field">
          <span>
            Your username, <b>{who.username}</b>
          </span>
          <input className="dw-input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-delete-name />
        </label>
      ) : null}
      {what !== "device" ? (
        <label className="dw-field">
          <span>
            Type <b>DELETE</b>
          </span>
          <input className="dw-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} data-delete-word />
        </label>
      ) : null}
      {what === "account" && who?.hasPassword ? (
        <label className="dw-field">
          <span>Your password, so it can only be you</span>
          <input className="dw-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" data-delete-password />
        </label>
      ) : null}
      {error ? <p className="dw-error">{error}</p> : null}
      <button type="submit" className="dw-btn dw-btn-danger" disabled={busy || !ready} data-delete-go>
        {busy ? "Deleting…" : what === "device" ? "Delete from this device" : what === "studio" ? "Delete everything 999 Studio has" : "Delete my Nexus account"}
      </button>
      <button type="button" className="dw-btn" onClick={onCancel} disabled={busy}>
        Keep it
      </button>
    </form>
  );
}
