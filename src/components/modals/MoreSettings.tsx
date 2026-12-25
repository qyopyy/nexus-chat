"use client";

import { ChatLockSettings } from "../ChatDeviceLock";

import { useEffect, useState } from "react";
import { useApp, toast } from "@/store/app";
import { schemaNotReady } from "@/lib/callAccess";
import { supabase } from "@/lib/supabase";
import { setPref, usePrefs, PREF_DEFAULTS, fmtClock, fmtDateShort, type MessageSoundId } from "@/lib/prefs";
import { connectSpotify, disconnectSpotify, setShare, startSpotifySync, syncNow, refreshLink, useSpotifyUser } from "@/lib/spotifyUser";
import { NowPlayingCard, SpotifyMark, liveNow } from "@/components/profile/NowPlaying";
import { download } from "@/lib/dsp";
import { roleRank } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { UserStatus } from "@/lib/types";
import { H, Label, Select, Slider, Toggle } from "./settingsUi";
import { CarModeSetting } from "@/components/car/CarChrome";
import TeslaConnect from "@/components/tesla/TeslaConnect";
import EncryptionSection from "./EncryptionSection";
import { claimUsername, loadAliases, makePrimary, releaseUsername, useAliases, usernameTaken } from "@/lib/usernames";
import { validateNewUsername } from "@/lib/friendFind";
import { NexusCredit, copyNexusAppLink } from "@/components/ui/NexusCredit";
import { setChatFx, useChatFx } from "@/lib/chatFx";
import { shareAppUrl } from "@/lib/seo";
import { MESSAGE_SOUNDS, sfx } from "@/lib/sounds";
import SoundSettings from "./SoundSettings";
import MessageActionsEditor from "./MessageActionsEditor";
import { MSG_LIMIT_FREE, MSG_LIMIT_PREMIUM, NEED, gate, useMyTier } from "@/lib/premium";
import { CAMERA_QUALITY_OPTIONS, pickCameraQuality, useCall } from "@/lib/call";
import { BlockedPeople, DeleteAccountBlock, MoreConnections, MutedWords } from "./ExtraSettings";
import DeveloperSettings from "./DeveloperSettings";
import { fetchShield } from "@/lib/privileges";
import { VOICE_LANG_PREFS, dictationAvailable, dictationEngine, type VoiceLangPref } from "@/lib/voiceTyping";
import { isNativeApp } from "@/lib/useMobile";
import { STARTUP_PAGE_PREFS, type StartupPagePref } from "@/lib/prefs";
import { chatLockAutoLockMinutes, clearChatLockPin, hasChatLockPin, setChatLockAutoLockMinutes } from "@/lib/chatLock";
import { clearAllLocks } from "@/store/prefs";
import { parseSettingsBackup, serializeSettingsBackup } from "@/lib/nightly25Menu";
import { shieldIsOn } from "@/lib/trafficShield";

const Hr = () => <div className="my-8 h-px bg-line" />;

/* ───────────────────────── Connections ───────────────────────── */

export function ConnectionsSection() {
  const { connected, link, loaded, share } = useSpotifyUser();
  const np = useApp((s) => liveNow(s.userId ? s.profiles[s.userId]?.now_playing : null));
  const staff = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 3);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    startSpotifySync();
    void refreshLink();
  }, []);

  return (
    <>
      <H>Connections</H>
      <p className="-mt-3 mb-6 text-sm text-sub">Link your accounts to show what you&apos;re up to. Only you can connect or remove them.</p>

      <div className="overflow-hidden rounded-2xl bg-side ring-1 ring-line">
        <div className="flex items-center gap-3 p-4" style={{ background: "linear-gradient(135deg,#1DB95433,transparent)" }}>
          <SpotifyMark className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold">Spotify</div>
            <div className="text-sm text-sub">
              {connected ? (
                <>
                  Connected as <b className="text-txt">{link?.name ?? "you"}</b>
                  {link?.product && <span> · {link.product === "premium" ? "Premium" : "Free"}</span>}
                </>
              ) : (
                "Show “Listening to” on your profile with the song, artist, album and cover."
              )}
            </div>
          </div>
          {connected && link?.avatar && <img src={link.avatar} alt="" className="size-10 rounded-full object-cover" />}
        </div>

        <div className="space-y-1 p-4 pt-2">
          {!loaded ? (
            <div className="h-11 animate-pulse rounded-full bg-hover" />
          ) : !connected ? (
            <>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await connectSpotify();
                  } catch (e) {
                    toast((e as Error).message, "error");
                    setBusy(false);
                  }
                }}
                className="w-full rounded-full bg-[#1DB954] py-3 font-bold text-black transition hover:brightness-110 active:scale-[.99] disabled:opacity-60"
              >
                {busy ? "Opening Spotify…" : "Connect Spotify"}
              </button>
              <ul className="mt-3 space-y-1 text-sm text-sub">
                <li>🎧 Your profile, member list and friends list show what you&apos;re playing — live, with a progress bar</li>
                <li>🔄 Keeps updating every minute even when Nexus is closed</li>
                <li>📚 Unlocks your Spotify library in Music</li>
                <li>🔒 We only read what you&apos;re playing and your library — never your password</li>
              </ul>
            </>
          ) : (
            <>
              <Toggle label="Display “Listening to” on my profile" hint="Shows the track, artists, album and cover to everyone who opens your profile." checked={share} onChange={(v) => void setShare(v)} />
              {share && (
                <div className="pt-3">
                  <Label>Preview</Label>
                  {np ? (
                    <NowPlayingCard np={np} />
                  ) : (
                    <div className="rounded-xl bg-black/20 p-4 text-sm text-sub">Nothing playing right now. Start a song on Spotify — it shows up here within a few seconds.</div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-3">
                <button
                  onClick={async () => {
                    await syncNow(true);
                    toast("Synced with Spotify", "success");
                  }}
                  className="rounded-full bg-hover px-4 py-2 text-sm font-semibold"
                >
                  Sync now
                </button>
                <button
                  onClick={async () => {
                    if (confirm("Disconnect Spotify? Your “Listening to” disappears from your profile.")) await disconnectSpotify();
                  }}
                  className="rounded-full px-4 py-2 text-sm font-semibold text-dnd hover:bg-dnd/10"
                >
                  Disconnect
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {staff && (
        <p className="mt-3 rounded-lg bg-idle/10 p-3 text-xs text-idle">
          Admin note: while the Spotify app is in Development Mode, Spotify only lets accounts listed under User Management in the Spotify developer dashboard sign in. Request extended access there to open it to everyone.
        </p>
      )}
      <TeslaConnect />
      <MoreConnections />
    </>
  );
}

/* ───────────────────────── Privacy & Safety ───────────────────────── */

type Privacy = {
  dm_from: "everyone" | "servers" | "friends" | "nobody";
  friend_requests: "everyone" | "mutuals" | "nobody";
  pin_calls_enabled: boolean;
  server_call_join: boolean;
  game_invites: boolean;
  show_stats: boolean;
  show_online: boolean;
  read_receipts: boolean;
  profile_discoverable: boolean;
  wump_default_visible: "friends" | "family" | "everyone";
  wump_precision: "exact" | "approx" | "city";
  wump_allow_background: boolean;
  wump_allow_nearby_alerts: boolean;
  wump_who_can_invite: "everyone" | "friends" | "nobody";
  wump_share_enabled: boolean;
};
const PRIVACY_BASE =
  "dm_from,friend_requests,game_invites,show_stats,show_online,read_receipts,profile_discoverable,wump_default_visible,wump_precision,wump_allow_background,wump_allow_nearby_alerts,wump_who_can_invite,wump_share_enabled";
const PRIVACY_PIN = "pin_calls_enabled,server_call_join";

const PRIV_DEF: Privacy = {
  dm_from: "servers",
  friend_requests: "everyone",
  pin_calls_enabled: false,
  server_call_join: false,
  game_invites: true,
  show_stats: true,
  show_online: true,
  read_receipts: true,
  profile_discoverable: true,
  wump_default_visible: "friends",
  wump_precision: "approx",
  wump_allow_background: true,
  wump_allow_nearby_alerts: true,
  wump_who_can_invite: "friends",
  wump_share_enabled: true,
};

function StreamerToggle() {
  const on = usePrefs((s) => s.streamerMode);
  return (
    <>
      <Label>Streamer mode</Label>
      <Toggle label="Hide personal info on screen" hint="Blurs chat previews in your chat list and personal details until you hover them — handy when streaming or sharing your screen." checked={on} onChange={(v) => setPref("streamerMode", v)} />
    </>
  );
}

function DevicePrivacy() {
  const sealPhotos = usePrefs((s) => s.sealPhotos);
  const friendsOnlyCalls = usePrefs((s) => s.friendsOnlyCalls);
  const hideListening = usePrefs((s) => s.hideListening);
  const confirmDownloads = usePrefs((s) => s.confirmDownloads);
  return (
    <>
      <Toggle label="Seal photos until I tap" hint="Chat photos stay blurred until you open them." checked={sealPhotos} onChange={(v) => setPref("sealPhotos", v)} />
      <Toggle label="Calls from friends only" hint="A direct call from someone who is not a friend is declined on this device." checked={friendsOnlyCalls} onChange={(v) => setPref("friendsOnlyCalls", v)} />
      <Toggle label="Hide what I'm listening to" hint="Turns off the Spotify line on your profile for other people, and hides it on this device." checked={hideListening} onChange={(v) => { setPref("hideListening", v); void setShare(!v); }} />
      <Toggle label="Ask before a download" hint="Chat files ask before they save to this device." checked={confirmDownloads} onChange={(v) => setPref("confirmDownloads", v)} />
    </>
  );
}

export function ContentIdToggle() {
  const on = usePrefs((s) => s.contentId);
  return (
    <Toggle
      label="Content ID checking"
      hint="When on, music in audio and video you send can be blocked if it matches a copyrighted recording. Screenshots and quiet screen recordings are not treated as music. Turn this off to send attachments without a Content ID check."
      checked={on !== false}
      onChange={(v) => setPref("contentId", v)}
    />
  );
}

/** Typing-indicator privacy (v1.70.0) — the same chatFx switch as in Chat
 *  settings, surfaced here in Privacy where people look for it. When off,
 *  this client never broadcasts typing state (see realtime.sendTyping). */
function TypingPrivacyToggle() {
  const showTyping = useChatFx((s) => s.showTyping);
  return (
    <Toggle
      label="Typing indicator"
      hint="When on, people see “typing…” while you write. Turn it off to type invisibly — your client simply never sends typing state."
      checked={showTyping}
      onChange={(v) => setChatFx({ showTyping: v, ...(v ? {} : { liveTyping: false }) })}
    />
  );
}

export function PrivacySection() {
  const me = useApp((s) => s.userId);
  const myStatus = useApp((s) => s.myStatus);
  const [p, setP] = useState<Privacy | null>(null);
  const [pinColumns, setPinColumns] = useState(false);
  const sp = useSpotifyUser();
  useEffect(() => {
    if (!me) return;
    void (async () => {
      const full = await supabase.from("user_privacy").select(`${PRIVACY_BASE},${PRIVACY_PIN}`).eq("user_id", me).maybeSingle();
      let row = (full.data as Privacy | null) ?? null;
      let pins = !full.error;
      if (full.error && schemaNotReady(full.error)) {
        pins = false;
        const base = await supabase.from("user_privacy").select(PRIVACY_BASE).eq("user_id", me).maybeSingle();
        if (base.error) return;
        row = (base.data as Privacy | null) ?? null;
      } else if (full.error) return;
      const raw = (row as Privacy | null) ?? null;
      const dm =
        raw?.dm_from === "everyone" || raw?.dm_from === "servers" || raw?.dm_from === "friends" || raw?.dm_from === "nobody"
          ? raw.dm_from
          : PRIV_DEF.dm_from;
      setPinColumns(pins);
      setP({ ...PRIV_DEF, ...raw, dm_from: dm });
    })();
    startSpotifySync();
  }, [me]);

  const save = async (patch: Partial<Privacy>) => {
    if (!me || !p) return;
    const next = { ...p, ...patch };
    setP(next);
    const payload: Record<string, unknown> = { user_id: me, ...next, updated_at: new Date().toISOString() };
    if (!pinColumns) {
      delete payload.pin_calls_enabled;
      delete payload.server_call_join;
    }
    const { error } = await supabase.from("user_privacy").upsert(payload, { onConflict: "user_id" });
    if (error) {
      setP(p);
      toast(schemaNotReady(error) ? "That setting isn't available on this account yet." : "Couldn't save that setting. Try again.", "error");
    } else {
      try {
        const { loadWumpPrivacyLocal, saveWumpPrivacyLocal } = await import("@/lib/wumpPrivacy");
        saveWumpPrivacyLocal({
          ...loadWumpPrivacyLocal(),
          wump_default_visible: next.wump_default_visible,
          wump_precision: next.wump_precision,
          wump_allow_background: next.wump_allow_background,
          wump_allow_nearby_alerts: next.wump_allow_nearby_alerts,
          wump_who_can_invite: next.wump_who_can_invite,
          wump_share_enabled: next.wump_share_enabled,
        });
      } catch {
        /* ignore */
      }
      toast("Saved", "success");
    }
  };

  return (
    <>
      <H>Privacy &amp; Safety</H>
      <TypingPrivacyToggle />
      <div className="h-6" />
      <Label>Content ID</Label>
      <ContentIdToggle />
      <div className="h-6" />
      <EncryptionSection />
      {me && <ChatLockSettings key={me} user={me} />}
      {!p ? (
        <div className="h-40 animate-pulse rounded-xl bg-side" />
      ) : (
        <>
          <Label>Who can start a DM with you</Label>
          <p className="mb-2 text-sm text-sub">Applies to new chats only — existing conversations stay open.</p>
          <Select
            value={p.dm_from}
            onChange={(v) => void save({ dm_from: v as Privacy["dm_from"] })}
            options={[
              { value: "everyone", label: "Everyone on Nexus" },
              { value: "servers", label: "Friends and people in my servers" },
              { value: "friends", label: "Friends only" },
              { value: "nobody", label: "Nobody (no new DMs)" },
            ]}
          />
          <div className="h-6" />
          <Label>Friend requests</Label>
          <Select
            value={p.friend_requests}
            onChange={(v) => void save({ friend_requests: v as Privacy["friend_requests"] })}
            options={[
              { value: "everyone", label: "Everyone" },
              { value: "mutuals", label: "Friends of friends and server members" },
              { value: "nobody", label: "Nobody" },
            ]}
          />
          <div className="h-4" />
          {pinColumns ? (
            <>
              <Toggle label="PIN-protected calls" hint="Off until you turn this on. Then you can create, receive, and join call rooms that need a four-digit PIN." checked={p.pin_calls_enabled} onChange={(v) => void save({ pin_calls_enabled: v })} />
              {p.pin_calls_enabled && (
                <Toggle label="Connected server calls" hint="Also list and join PIN calls in your servers. Off until you turn this on." checked={p.server_call_join} onChange={(v) => void save({ server_call_join: v })} />
              )}
            </>
          ) : (
            <p className="mb-3 text-sm text-sub">PIN call rooms aren't available on this account yet.</p>
          )}
          <Toggle label="Allow game invites" hint="Friends can send you a “join my game” popup." checked={p.game_invites} onChange={(v) => void save({ game_invites: v })} />
          <Toggle label="Show my profile views and likes" hint="When off, other people can still like your profile but won't see the numbers." checked={p.show_stats} onChange={(v) => void save({ show_stats: v })} />
          <Toggle label="Show when I'm online" hint="Off hides your green/idle/busy status from other people." checked={p.show_online} onChange={(v) => void save({ show_online: v })} />
          <Toggle label="Send read receipts" hint="When off, others won't see that you've read their DMs." checked={p.read_receipts} onChange={(v) => void save({ read_receipts: v })} />
          <Toggle label="Discoverable in search" hint="When off, your profile is harder to find from People search." checked={p.profile_discoverable} onChange={(v) => void save({ profile_discoverable: v })} />
          <Hr />
          <Label>On this device</Label>
          <p className="mb-2 text-sm text-sub">These stay on this phone or browser. They are not stored on your account.</p>
          <DevicePrivacy />

          <Hr />
          <Label>Wump location</Label>
          <p className="mb-2 text-sm text-sub">Live map in Nexus Apps and the standalone Wump iOS app. Same account.</p>
          <Toggle label="Allow Wump location sharing" hint="Master switch for Live / publish." checked={p.wump_share_enabled} onChange={(v) => void save({ wump_share_enabled: v })} />
          <div className="h-2" />
          <Label>Default Live audience</Label>
          <Select
            value={p.wump_default_visible}
            onChange={(v) => void save({ wump_default_visible: v as Privacy["wump_default_visible"] })}
            options={[
              { value: "friends", label: "Friends only" },
              { value: "family", label: "Family circle" },
              { value: "everyone", label: "Everyone nearby" },
            ]}
          />
          <div className="h-3" />
          <Label>Location precision</Label>
          <Select
            value={p.wump_precision}
            onChange={(v) => void save({ wump_precision: v as Privacy["wump_precision"] })}
            options={[
              { value: "exact", label: "Exact (~1 m)" },
              { value: "approx", label: "Approximate (~100 m)" },
              { value: "city", label: "City (~1 km)" },
            ]}
          />
          <div className="h-2" />
          <Toggle label="Background Live" hint="Refresh your pin while Wump is in the background." checked={p.wump_allow_background} onChange={(v) => void save({ wump_allow_background: v })} />
          <Toggle label="Nearby alerts" hint="Alerts when friends enter your Live radius." checked={p.wump_allow_nearby_alerts} onChange={(v) => void save({ wump_allow_nearby_alerts: v })} />
          <div className="h-2" />
          <Label>Who can redeem your Wump invites</Label>
          <Select
            value={p.wump_who_can_invite}
            onChange={(v) => void save({ wump_who_can_invite: v as Privacy["wump_who_can_invite"] })}
            options={[
              { value: "everyone", label: "Anyone with the link" },
              { value: "friends", label: "Open (creates friend request)" },
              { value: "nobody", label: "Nobody (links disabled)" },
            ]}
          />
        </>
      )}

      <Hr />
      <StreamerToggle />
      <Hr />
      <BlockedPeople />
      <p className="mt-2 text-xs leading-relaxed text-sub">
        Nexus also checks messages, usernames, display names, statuses and bios against a staff-managed list of banned words — anything on the list can&apos;t be sent or saved. Reports and blocking are covered by the{" "}
        <a href="/guidelines" target="_blank" rel="noreferrer" className="underline">
          Community Guidelines
        </a>
        .
      </p>
      <Hr />
      <MutedWords />
      <Hr />
      <Label>Activity</Label>
      <div className="mb-2">
        <Select
          value={myStatus}
          onChange={(v) => useApp.setState({ myStatus: v as UserStatus })}
          options={[
            { value: "online", label: "🟢 Online" },
            { value: "idle", label: "🌙 Idle" },
            { value: "dnd", label: "⛔ Do not disturb" },
            { value: "invisible", label: "👻 Invisible (appear offline)" },
          ]}
        />
      </div>
      {sp.connected ? (
        <Toggle label="Share what I'm listening to on Spotify" checked={sp.share} onChange={(v) => void setShare(v)} />
      ) : (
        <p className="py-2 text-sm text-sub">Connect Spotify in Connections to show what you&apos;re listening to.</p>
      )}
      <p className="pt-3 text-sm text-sub">Typing indicators and live typing are in Chat &amp; Typing.</p>
    </>
  );
}

/* ─────────────── Settings backup (v1.87.0) ─────────────── */

function SettingsBackupBlock() {
  const p = usePrefs();
  const [msg, setMsg] = useState("");
  const exportBackup = () => {
    const text = serializeSettingsBackup(p as unknown as Record<string, unknown>);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "nexus-settings-backup.json";
    a.click();
    URL.revokeObjectURL(url);
    setMsg("Backup downloaded.");
  };
  const importBackup = (file: File) => {
    void file.text().then((text) => {
      const result = parseSettingsBackup(text);
      if (!result.ok) {
        setMsg(result.error);
        return;
      }
      for (const [k, v] of Object.entries(result.prefs)) {
        setPref(k as keyof typeof PREF_DEFAULTS, v as never);
      }
      setMsg(`Restored ${Object.keys(result.prefs).length} settings from the backup.`);
      toast("Settings restored");
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <button type="button" onClick={exportBackup} className="rounded-full bg-side px-4 py-2 text-sm font-semibold">Export settings</button>
      <label className="cursor-pointer rounded-full bg-side px-4 py-2 text-sm font-semibold">
        Import settings
        <input
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importBackup(f);
            e.target.value = "";
          }}
        />
      </label>
      {msg && <span className="text-xs text-sub">{msg}</span>}
    </div>
  );
}

/* ───────────────────────── Accessibility ───────────────────────── */

export function AccessibilitySection() {
  const p = usePrefs();
  return (
    <>
      <H>Accessibility</H>
      <CarModeSetting />
      <Label>Motion</Label>
      <Toggle label="Reduce motion" hint="Turns off animations, transitions and moving effects across the app." checked={p.reduceMotion} onChange={(v) => setPref("reduceMotion", v)} />
      <Toggle label="Haptic feedback" hint="Little vibrations when you tap, send and react (phones)." checked={p.haptics} onChange={(v) => setPref("haptics", v)} />
      <Toggle label="Play chat effects" hint="Fireworks, confetti and other full-screen message effects." checked={p.chatEffects} onChange={(v) => setPref("chatEffects", v)} />
      <Toggle label="Show animated profile effects" hint="Effects on other people's profiles (yours always shows for you)." checked={p.othersProfileFx} onChange={(v) => setPref("othersProfileFx", v)} />
      <Hr />
      <Label>Visibility</Label>
      <Label>Color vision</Label>
      <p className="mb-2 text-xs text-sub">Picks a blue and orange palette that stays distinct. It applies in every app, including Riftforge teams.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {([
          ["off", "Off"],
          ["redgreen", "Red–green"],
          ["blueyellow", "Blue–yellow"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setPref("colorBlind", id)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", p.colorBlind === id ? "bg-accent text-white" : "bg-side")}>{label}</button>
        ))}
      </div>
      <Toggle label="High contrast" hint="Brighter text and borders, strong focus outlines." checked={p.highContrast} onChange={(v) => setPref("highContrast", v)} />
      <Toggle label="Captions" hint="Larger text for what a game is doing, for low vision and sound-off play." checked={p.captions} onChange={(v) => setPref("captions", v)} />
      <Toggle label="Reconnect automatically" hint="After a drop, Nexus waits and tries again. It will not hammer the server." checked={p.autoReconnect} onChange={(v) => setPref("autoReconnect", v)} />
      <Toggle label="Always underline links" checked={p.underlineLinks} onChange={(v) => setPref("underlineLinks", v)} />
      <Toggle label="Larger buttons" hint="Bigger tap targets for touch and motor accessibility." checked={p.bigTargets} onChange={(v) => setPref("bigTargets", v)} />
      <Hr />
      <Label>Readable Font pack</Label>
      <p className="mb-2 text-xs text-sub">A dyslexia-friendly typeface and extra spacing, across the whole app. (The toggles above already cover tap targets, focus outlines and link underlines.)</p>
      <Toggle label="Readable font" hint="Atkinson Hyperlegible-style letterforms that keep b/d and I/l apart." checked={p.readableFont === "readable"} onChange={(v) => setPref("readableFont", v ? "readable" : "default")} />
      <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
        <span>
          <span className="block font-medium">Text spacing</span>
          <span className="block text-sm text-sub">Wider letter and word spacing can make long chats easier to scan.</span>
        </span>
        <div className="flex shrink-0 gap-1.5">
          {(["normal", "wide", "wider"] as const).map((level) => (
            <button key={level} type="button" onClick={() => setPref("textSpacing", level)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold capitalize", p.textSpacing === level ? "bg-accent text-white" : "bg-side")}>
              {level}
            </button>
          ))}
        </div>
      </div>
      <Hr />
      <Label>Settings backup</Label>
      <p className="mb-2 text-xs text-sub">Export this device&apos;s settings (accessibility, chat and appearance prefs — never account data) to a JSON file, or restore them on another device.</p>
      <SettingsBackupBlock />
      <div className="py-3">
        <div className="mb-1 font-medium">Color saturation</div>
        <Slider value={p.saturation - 40} max={60} onChange={(v) => setPref("saturation", Math.round(40 + v))} format={(v) => `${Math.round(40 + v)}%`} />
      </div>
    </>
  );
}

/* ───────────────────── Chat behaviour (inside Chat & Typing) ───────────────────── */

/** ⚡ Lighting perks for chat & calls: original-quality media, HD/Studio voice, 1080p camera, long messages */
function PremiumQualityBlock() {
  const p = usePrefs();
  const tier = useMyTier();
  const hd = tier >= NEED.hdMedia;
  const cam = useCall((s) => s.settings.cameraQuality ?? "auto");
  return (
    <>
      <Label>⚡ Premium quality</Label>
      {!hd ? (
        <button onClick={() => gate(NEED.hdMedia, "Premium quality")} className="mb-1 flex w-full items-center gap-3 rounded-xl bg-[#ffd400]/10 p-3 text-left ring-1 ring-[#ffd400]/30 transition hover:bg-[#ffd400]/15">
          <span className="text-2xl">⚡</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Unlock with Nexus Lighting</span>
            <span className="block text-sm text-sub">Original-quality photos &amp; videos, HD &amp; Studio voice messages, a 1080p60 camera and {MSG_LIMIT_PREMIUM.toLocaleString()}-character messages.</span>
          </span>
        </button>
      ) : (
        <p className="mb-1 text-sm text-sub">
          Your plan includes these — messages up to {MSG_LIMIT_PREMIUM.toLocaleString()} characters (free: {MSG_LIMIT_FREE.toLocaleString()}). Chat files are 1 GB for everyone, and admins are not limited.
        </p>
      )}
      <Toggle
        label="Send media in original quality"
        hint="Photos, videos and voice go out exactly as you took them — no compression. iPhone .mov and HEIC are still converted (1440p MP4 / full-size JPEG) so everyone can open them."
        checked={hd && p.hdUploads !== false}
        onChange={(v) => {
          if (gate(NEED.hdMedia, "Original-quality uploads")) setPref("hdUploads", v);
        }}
      />
      <Toggle
        label="Studio voice messages"
        hint="Records stereo at 320 kbps with noise suppression and echo cancel off — for singing, beats and instruments. Off = HD voice at 256 kbps."
        checked={tier >= NEED.hdVoice && p.studioVoice}
        onChange={(v) => {
          if (gate(NEED.hdVoice, "Studio voice messages")) setPref("studioVoice", v);
        }}
      />
      <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
        <span>
          <span className="block font-medium">Camera quality in calls</span>
          <span className="block text-sm text-sub">{tier >= NEED.hdCalls ? "Automatic sends 1080p · 30fps. Pick 60fps for smoother motion." : "Free calls send 720p. Lighting unlocks 1080p and 60fps."}</span>
        </span>
        <div className="w-44 shrink-0">
          <Select value={tier >= NEED.hdCalls ? cam : "720p30"} onChange={(v) => pickCameraQuality(v)} options={CAMERA_QUALITY_OPTIONS} />
        </div>
      </div>
    </>
  );
}

export function ChatPrefsBlock() {
  const p = usePrefs();
  const now = new Date();
  const [lockPinSet, setLockPinSet] = useState(() => hasChatLockPin());
  const [autoLockMin, setAutoLockMin] = useState(() => chatLockAutoLockMinutes());
  return (
    <>
      <Hr />
      <Label>Content ID</Label>
      <ContentIdToggle />
      <Hr />
      <Label>Messages</Label>
      <Toggle label="Enter sends the message" hint={p.enterToSend ? "Shift + Enter makes a new line." : "Enter makes a new line — press Ctrl/⌘ + Enter to send."} checked={p.enterToSend} onChange={(v) => setPref("enterToSend", v)} />
      <Toggle
        label="Voice typing"
        hint="A second mic beside the voice-message mic: speak and your words are typed into the message box (never sent automatically). On by default."
        checked={p.voiceTyping}
        onChange={(v) => setPref("voiceTyping", v)}
      />
      {p.voiceTyping &&
        (dictationAvailable(typeof window !== "undefined" ? window : null) ? (
          <>
          <p className="border-b border-line/60 py-3 text-sm text-sub">
            <span className="font-medium text-txt">Dictation engine: </span>
            {dictationEngine(typeof window !== "undefined" ? window : null) === "native"
              ? "Native (in-app). Dictation runs on iOS's own speech recognition — Nexus is listed under iOS Settings → Privacy & Security → Speech Recognition, where you can allow or revoke it any time."
              : "Web Speech (browser). Dictation runs through this browser's speech recognition."}
          </p>
          <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
            <span>
              <span className="block font-medium">Voice typing language</span>
              <span className="block text-sm text-sub">Speech recognition can&apos;t detect the language by itself, so it listens in the one you pick. Auto follows your device language; you can also switch EN/HU from the listening popover while you dictate.</span>
            </span>
            <div className="w-44 shrink-0">
              <Select
                value={p.voiceLang}
                onChange={(v) => setPref("voiceLang", v as VoiceLangPref)}
                options={VOICE_LANG_PREFS.map((l) => ({ value: l.id, label: l.name }))}
              />
            </div>
          </div>
          </>
        ) : (
          <p className="border-b border-line/60 py-3 text-sm text-sub">
            {isNativeApp()
              ? "Voice typing isn't available in this Nexus app build — this shell predates the native speech-recognition plugin, so the dictation mic stays hidden here. It works in Safari, and the current app build enables it here (the first dictation tap asks for speech permission natively, which also lists Nexus under iOS Settings → Privacy & Security → Speech Recognition)."
              : "Voice typing isn't available in this browser — it doesn't provide speech recognition, so the dictation mic stays hidden here. Try Nexus in Chrome, Edge or Safari instead."}
          </p>
        ))}
      <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
        <span>
          <span className="block font-medium">Startup page</span>
          <span className="block text-sm text-sub">Where Nexus opens on a fresh load when no link brought you here. Last place reopens the hub you left.</span>
        </span>
        <div className="w-44 shrink-0">
          <Select
            value={p.startupPage}
            onChange={(v) => setPref("startupPage", v as StartupPagePref)}
            options={STARTUP_PAGE_PREFS.map((l) => ({ value: l.id, label: l.name }))}
          />
        </div>
      </div>
      {lockPinSet && (
        <>
          <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
            <span>
              <span className="block font-medium">Chat lock PIN</span>
              <span className="block text-sm text-sub">Forgot the PIN for locked chats? Removing it unlocks every locked chat on this device.</span>
            </span>
            <button
              type="button"
              className="shrink-0 rounded-full bg-side px-3 py-1.5 text-xs font-bold"
              onClick={() => {
                clearChatLockPin();
                clearAllLocks();
                setLockPinSet(false);
              }}
            >
              Remove PIN & unlock all
            </button>
          </div>
          <div className="flex items-center justify-between gap-4 border-b border-line/60 py-3">
            <span>
              <span className="block font-medium">Re-lock locked chats</span>
              <span className="block text-sm text-sub">After you unlock the Locked filter with your PIN, hide the chats again automatically. Session only keeps them visible until the app fully reloads.</span>
            </span>
            <div className="w-44 shrink-0">
              <Select
                value={String(autoLockMin)}
                onChange={(v) => {
                  const n = Number(v);
                  setChatLockAutoLockMinutes(n);
                  setAutoLockMin(chatLockAutoLockMinutes());
                }}
                options={[
                  { value: "0", label: "Session only" },
                  { value: "1", label: "After 1 minute" },
                  { value: "5", label: "After 5 minutes" },
                  { value: "15", label: "After 15 minutes" },
                ]}
              />
            </div>
          </div>
        </>
      )}
      <Toggle label="Compact messages" hint="Less space between chat bubbles so more of the conversation fits on screen." checked={p.chatDensity === "compact"} onChange={(v) => setPref("chatDensity", v ? "compact" : "cozy")} />
      <div className="py-3">
        <div className="mb-1 text-sm font-medium">Message text size</div>
        <p className="mb-2 text-sm text-sub">Small, default, or large text in chat bubbles.</p>
        <div className="flex flex-wrap gap-2">
          {([
            ["small", "Small"],
            ["default", "Default"],
            ["large", "Large"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setPref("chatTextSize", id)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", p.chatTextSize === id ? "bg-accent text-white" : "bg-side")}>{label}</button>
          ))}
        </div>
      </div>
      <Toggle label="Big emoji" hint="Messages with only emoji show large." checked={p.jumboEmoji} onChange={(v) => setPref("jumboEmoji", v)} />
      <Toggle label="Always reveal spoilers" hint="Text wrapped in ||double bars|| is hidden until clicked." checked={p.spoilersAutoReveal} onChange={(v) => setPref("spoilersAutoReveal", v)} />
      <Toggle label="Play message effects" checked={p.chatEffects} onChange={(v) => setPref("chatEffects", v)} />
      <Toggle label="Show link previews" hint="Cards for links in DMs and groups. Off saves data." checked={p.linkPreviews} onChange={(v) => setPref("linkPreviews", v)} />
      <Toggle label="Ask before opening links" hint="Asks before opening a link to a site outside Nexus. Tricky-looking links always ask, even when this is off." checked={p.askBeforeLinks} onChange={(v) => setPref("askBeforeLinks", v)} />
      <Toggle label="Ask before deleting a message" checked={p.confirmDelete} onChange={(v) => setPref("confirmDelete", v)} />
      <MessageActionsEditor />
      <Hr />
      <PremiumQualityBlock />
      <Hr />
      <Label>Time &amp; date</Label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-sm text-sub">Clock</div>
          <Select
            value={p.clock}
            onChange={(v) => setPref("clock", v as typeof p.clock)}
            options={[
              { value: "auto", label: "Automatic" },
              { value: "24", label: "24-hour (14:05)" },
              { value: "12", label: "12-hour (2:05 PM)" },
            ]}
          />
        </div>
        <div>
          <div className="mb-1 text-sm text-sub">Date</div>
          <Select
            value={p.dateFormat}
            onChange={(v) => setPref("dateFormat", v as typeof p.dateFormat)}
            options={[
              { value: "auto", label: "Automatic" },
              { value: "dmy", label: "Day / month / year" },
              { value: "mdy", label: "Month / day / year" },
              { value: "ymd", label: "Year-month-day" },
            ]}
          />
        </div>
      </div>
      <Toggle label="Show seconds" hint="Message times include seconds, like 14:05:09." checked={p.showSeconds} onChange={(v) => setPref("showSeconds", v)} />
      <p className="mt-2 text-sm text-sub">
        Preview: {fmtClock(now)} · {fmtDateShort(now)}
      </p>
      <Hr />
      <Label>Sounds</Label>
      <SoundSettings />
      <Toggle label="App sounds" hint="Message, join/leave, mute and screen-share sounds." checked={p.uiSounds} onChange={(v) => setPref("uiSounds", v)} />
      <Toggle
        label="Button FX"
        hint="Soft click sound when you tap buttons and links. Toggle on or off anytime."
        checked={p.buttonFx !== false}
        onChange={(v) => setPref("buttonFx", v)}
      />
      <Toggle
        label="Welcome screen"
        hint="Discord-style splash with a soft chime when Nexus opens. On by default — also in Appearance."
        checked={p.welcomeSplash !== false}
        onChange={(v) => setPref("welcomeSplash", v)}
      />
      <Toggle label="Call ringtone" checked={p.ringtone} onChange={(v) => setPref("ringtone", v)} />
      <Toggle
        label="Incoming message sound"
        hint="Plays when someone messages you (respects Do Not Disturb and mute)."
        checked={p.messageSounds !== false}
        onChange={(v) => setPref("messageSounds", v)}
      />
      <Toggle
        label="Send sound"
        hint="Short click when you send a message."
        checked={p.sendSounds !== false}
        onChange={(v) => setPref("sendSounds", v)}
      />
      <div className={cn("space-y-4 py-2", !p.uiSounds && "pointer-events-none opacity-50")}>
        <SoundPicker
          label="Incoming sound"
          value={p.messageSound ?? "ping"}
          onChange={(v) => {
            setPref("messageSound", v);
            sfx.previewMessage(v, "recv");
          }}
          onPreview={() => sfx.previewMessage(p.messageSound ?? "ping", "recv")}
        />
        <SoundPicker
          label="Send sound"
          value={p.sendSound ?? "pop"}
          onChange={(v) => {
            setPref("sendSound", v);
            sfx.previewMessage(v, "send");
          }}
          onPreview={() => sfx.previewMessage(p.sendSound ?? "pop", "send")}
        />
      </div>
      <div className={cn("py-3", !p.uiSounds && p.buttonFx === false && p.welcomeSplash === false && "pointer-events-none opacity-50")}>
        <div className="mb-1 font-medium">Sound volume</div>
        <Slider value={p.uiVolume} max={1} onChange={(v) => setPref("uiVolume", v)} format={(v) => `${Math.round(v * 100)}%`} />
      </div>
    </>
  );
}

function SoundPicker({
  label,
  value,
  onChange,
  onPreview,
}: {
  label: string;
  value: MessageSoundId;
  onChange: (v: MessageSoundId) => void;
  onPreview: () => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="text-sm text-sub">{label}</div>
        <button
          type="button"
          onClick={onPreview}
          className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/10"
        >
          Preview
        </button>
      </div>
      <Select
        value={value}
        onChange={(v) => onChange(v as MessageSoundId)}
        options={MESSAGE_SOUNDS.map((s) => ({ value: s.id, label: s.label }))}
      />
      <p className="mt-1 text-[11px] text-faint">{MESSAGE_SOUNDS.find((s) => s.id === value)?.hint}</p>
    </div>
  );
}

/* ───────────────────────── Data & Advanced ───────────────────────── */

const KEYS: [string, string][] = [
  ["Enter", "Send message"],
  ["Shift + Enter", "New line"],
  ["Ctrl/⌘ + Enter", "Send (when Enter makes a new line)"],
  ["↑ in an empty box", "Edit your last message"],
  ["Esc", "Cancel reply / close a window"],
  ["Ctrl/⌘ + K", "Jump to a chat, channel, or friend"],
  ["Ctrl/⌘ + F", "Find in the open chat"],
  ["**bold** / __underline__ / ~~strike~~", "Discord-style formatting"],
  ["||spoiler||", "Spoiler (click to reveal)"],
  ["{c:blue}text{/c}", "Colored text"],
  ["{v:30s}secret{/v}", "Vanish selection after duration"],
  ["{rainbow}wow{/rainbow}", "Rainbow text"],
];

export function AdvancedSection() {
  const me = useApp((s) => s.userId);
  const [busy, setBusy] = useState(false);

  const exportData = async () => {
    if (!me) return;
    setBusy(true);
    try {
      const [profile, msgs, friends, spaces, privacy] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", me).maybeSingle(),
        supabase.from("messages").select("*").eq("author_id", me).order("created_at", { ascending: false }).limit(10000),
        supabase.from("friendships").select("requester_id,addressee_id,status,created_at"),
        supabase.from("space_members").select("*").eq("user_id", me),
        supabase.from("user_privacy").select("*").eq("user_id", me).maybeSingle(),
      ]);
      const out = {
        exported_at: new Date().toISOString(),
        profile: profile.data,
        privacy: privacy.data,
        device_settings: usePrefs.getState(),
        friendships: friends.data ?? [],
        servers: spaces.data ?? [],
        messages: msgs.data ?? [],
      };
      download(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), `nexus-data-${new Date().toISOString().slice(0, 10)}.json`);
      toast(`Exported ${(msgs.data ?? []).length.toLocaleString()} messages`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  };

  return (
    <>
      <H>Data &amp; Advanced</H>
      <Label>Your data</Label>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void exportData()} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
          {busy ? "Preparing…" : "Download my data (JSON)"}
        </button>
        <button
          onClick={async () => {
            if (!confirm("Sign out of Nexus on every device, including this one?")) return;
            await supabase.auth.signOut({ scope: "global" });
          }}
          className="rounded-full bg-hover px-4 py-2 text-sm font-semibold"
        >
          Sign out everywhere
        </button>
        <button
          onClick={() => {
            if (!confirm("Reset all settings on this device (theme, sounds, accessibility, typing)? You stay signed in.")) return;
            try {
              for (const k of Object.keys(localStorage)) if (k.startsWith("nexus")) localStorage.removeItem(k);
            } catch {
              /* storage unavailable */
            }
            usePrefs.setState({ ...PREF_DEFAULTS });
            location.reload();
          }}
          className="rounded-full px-4 py-2 text-sm font-semibold text-dnd hover:bg-dnd/10"
        >
          Reset device settings
        </button>
      </div>
      <DeleteAccountBlock />
      <Hr />
      <Label>Keyboard shortcuts</Label>
      <div className="divide-y divide-line/60 rounded-xl bg-side">
        {KEYS.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="text-sub">{d}</span>
            <kbd className="rounded-md bg-rail px-2 py-0.5 font-mono text-xs">{k}</kbd>
          </div>
        ))}
      </div>
      <Hr />
      <Label>Share Nexus</Label>
      <p className="mb-2 text-sm text-sub">Invite friends with the app link. Works on web and when Nexus is installed as an app.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void copyNexusAppLink()} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
          Share / copy app link
        </button>
        <code className="rounded-lg bg-side px-3 py-2 text-xs break-all text-sub">{shareAppUrl()}</code>
      </div>
      <NexusCredit className="mt-4" />
      <Hr />
      <DeveloperSettings />
      <EveryoneStatus />
    </>
  );
}

/* ───────────────────────── For everyone ───────────────────────── */

function EveryoneStatus() {
  const [on, setOn] = useState(false);
  const [until, setUntil] = useState<string | null>(null);
  useEffect(() => {
    void fetchShield().then((n) => {
      setOn(shieldIsOn(!!n?.active, n?.expires_at));
      setUntil(n?.expires_at ? new Date(n.expires_at).toLocaleString() : null);
    });
  }, []);
  return (
    <>
      <Hr />
      <Label>For everyone</Label>
      <div className="rounded-xl bg-side p-3 text-sm">
        <p className="font-semibold">{on ? "Protection mode is on" : "Nexus is open"}</p>
        <p className="mt-1 text-sub">
          {on
            ? until
              ? `Heavy pages are paused until ${until}. Chat and calls resume when the shield lifts.`
              : "Heavy pages are paused until an admin turns protection off."
            : "Chat, calls, and public pages are running as usual. If something feels slow, close the app and open it again."}
        </p>
      </div>
    </>
  );
}

/* ───────────────────────── Usernames (inside My Account) ───────────────────────── */

export function UsernamesField() {
  const me = useApp((s) => s.userId);
  const main = useApp((s) => (s.userId ? s.profiles[s.userId]?.username : "") ?? "");
  const list = useAliases((s) => (me ? s.byUser[me] : undefined));
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<{ state: "idle" | "invalid" | "checking" | "available" | "taken" | "own"; reason?: string }>({ state: "idle" });
  useEffect(() => {
    if (me) void loadAliases(me);
  }, [me]);
  // Live availability: validate the shape locally, then ask the server
  // whether the handle is free (covers main names, aliases and artist pages).
  useEffect(() => {
    const v = val.trim().toLowerCase().replace(/^@/, "");
    if (!v) return setCheck({ state: "idle" });
    if (v === main || (list ?? []).includes(v)) return setCheck({ state: "own" });
    const verdict = validateNewUsername(v);
    if (!verdict.ok) return setCheck({ state: "invalid", reason: verdict.reason });
    setCheck({ state: "checking" });
    const t = setTimeout(() => {
      void usernameTaken(v).then((taken) => setCheck(taken ? { state: "taken" } : { state: "available" }));
    }, 300);
    return () => clearTimeout(t);
  }, [val, main, list]);
  /** Up to 10 extra usernames per account (plus your main). */
  const limit = 10;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  };
  const clean = (s: string) => s.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_.]/g, "").slice(0, 24);
  return (
    <div>
      <Label>Usernames</Label>
      <p className="-mt-1 mb-2 text-xs text-sub">People can add you, find you and message you with any of these. Your main one shows on your profile. Add up to 10 extras under this account.</p>
      <div className="flex flex-wrap gap-1.5">
        <span className="flex items-center gap-1.5 rounded-full bg-accent/20 px-3 py-1.5 text-sm font-bold text-accent">
          @{main} <span className="rounded bg-accent px-1 text-[10px] text-white">MAIN</span>
        </span>
        {(list ?? []).map((u) => (
          <span key={u} className="group flex items-center gap-1 rounded-full bg-rail py-1 pr-1 pl-3 text-sm font-semibold">
            @{u}
            <button disabled={busy} onClick={() => void run(() => makePrimary(u), `@${u} is now your main username`)} className="rounded-full px-2 py-0.5 text-[11px] text-sub hover:bg-hover hover:text-txt" title="Make this my main username">
              Make main
            </button>
            <button
              disabled={busy}
              onClick={() => confirm(`Release @${u}? Someone else could claim it.`) && void run(() => releaseUsername(u), `Released @${u}`)}
              className="grid size-6 place-items-center rounded-full text-sub hover:bg-dnd/20 hover:text-dnd"
              aria-label={`Remove @${u}`}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const v = clean(val);
          if (v.length < 1) return toast("Type a username", "error");
          void run(async () => {
            // word-filter coverage for username claims (same list/rule as messages)
            const { loadBlockedWords, findBlockedWord, BLOCKED_WORD_MESSAGE } = await import("@/lib/contentFilter");
            if (findBlockedWord(v, await loadBlockedWords())) throw new Error(BLOCKED_WORD_MESSAGE);
            await claimUsername(v);
            setVal("");
          }, `@${v} is yours`);
        }}
      >
        <div className="flex flex-1 items-center rounded-md bg-rail px-3 focus-within:ring-2 focus-within:ring-accent/60">
          <span className="text-sub">@</span>
          <input value={val} onChange={(e) => setVal(clean(e.target.value))} placeholder="another username" className="w-full bg-transparent px-1 py-2 outline-none" />
        </div>
        <button disabled={busy || !val || check.state === "taken" || check.state === "invalid" || check.state === "own" || (list?.length ?? 0) >= limit} className="rounded-md bg-accent px-4 font-bold text-white disabled:opacity-50">
          Save
        </button>
      </form>
      {val.trim() && (
        <p className={cn("mt-1.5 text-xs font-semibold", check.state === "available" ? "text-ok" : check.state === "checking" || check.state === "idle" ? "text-sub" : "text-dnd")}>
          {check.state === "checking" && "Checking availability…"}
          {check.state === "available" && `✓ @${val.trim().toLowerCase().replace(/^@/, "")} is available — people will be able to add and message you by this name too.`}
          {check.state === "taken" && "That username is taken by another account."}
          {check.state === "own" && "That's already one of your usernames."}
          {check.state === "invalid" && check.reason}
        </p>
      )}
      <div className="mt-1 text-right text-xs text-faint">
        {list?.length ?? 0}/{limit} extra usernames
      </div>
    </div>
  );
}
