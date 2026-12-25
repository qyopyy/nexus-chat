"use client";

import { useRef, useState } from "react";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import { useApp, toast, openModal } from "@/store/app";
import { NEED, gate, useMyTier } from "@/lib/premium";
import { updateMyProfile, uploadProfileBackground } from "@/lib/data";
import ProfileBackground from "@/components/profile/ProfileBackground";
import { PROFILE_BG_GRADIENTS } from "@/lib/soundFx";
import { MUSIC_PLATFORMS, PLATFORMS, audienceWord, fmtCount, linkLabel, normalizeLink, parseCount, platformById, spotifyEmbed } from "@/lib/links";
import { supportsLiveFollowers } from "@/lib/followers";
import type { ProfileBorder, ProfileEffect, ProfileLink, ProfileTheme } from "@/lib/types";
import { cn } from "@/lib/utils";
import SpotifyConnect from "@/components/music/SpotifyConnect";
import CustomDomain from "./CustomDomain";
import NightlyProfileTools from "./NightlyProfileTools";
import ProfileCompletion from "./ProfileCompletion";
import GeniusEditor from "./GeniusEditor";
import { BORDERS, BorderRing, EFFECTS, EffectCanvas, THEMES, themeBg } from "@/components/profile/ProfileFx";

const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">{children}</div>;

/** Banner image, social link rows, Spotify profile song, forum name — part of My Account */
export default function ProfileExtras() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const bannerInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [plat, setPlat] = useState("x");
  const [linkText, setLinkText] = useState("");
  const [song, setSong] = useState(me?.profile_song ?? "");
  const [forum, setForum] = useState(me?.forum_name ?? "");
  if (!me) return null;
  const links = me.links ?? [];

  const addLink = async () => {
    const l = normalizeLink(linkText, plat);
    if (!l) return toast("That link doesn't look right", "error");
    if (links.length >= 30) return toast("Up to 30 links", "error");
    await updateMyProfile({ links: [...links, l] });
    setLinkText("");
  };
  const removeLink = (i: number) => void updateMyProfile({ links: links.filter((_, j) => j !== i) });
  const move = (i: number, d: number) => {
    const next = [...links];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    void updateMyProfile({ links: next }, true);
  };

  return (
    <div className="space-y-6">
      <ProfileCompletion />
      <ProfileStyle />
      <NightlyProfileTools />
      {/* profile background: color / gradient / GIF / MP4 (<= 15s) */}
      <div>
        <Label>Profile background</Label>
        <div className="relative h-28 overflow-hidden rounded-xl bg-rail">
          <ProfileBackground url={me.banner_url} color={me.banner_color} fallback={me.avatar_color} className="absolute inset-0" />
          {!me.banner_url && (
            <div className="absolute inset-0 grid place-items-center text-sm text-white/85 drop-shadow">
              Gradient / color background
            </div>
          )}
          <div className="absolute right-2 bottom-2 flex gap-2">
            {me.banner_url && (
              <button disabled={busy} onClick={() => void updateMyProfile({ banner_url: null })} className="rounded-md bg-black/60 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-black/75">
                Remove
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => bannerInput.current?.click()}
              className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-2 disabled:opacity-50"
            >
              <ImagePlus className="size-3.5" /> {busy ? "Uploading…" : me.banner_url ? "Change" : "Upload GIF / MP4"}
            </button>
          </div>
        </div>
        <input
          ref={bannerInput}
          type="file"
          hidden
          accept="image/*,.gif,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            try {
              await uploadProfileBackground(f);
            } finally {
              setBusy(false);
            }
          }}
        />
        <p className="mt-1 text-xs text-sub">
          Wide media looks best (e.g. 1500×500). GIFs stay animated (up to 8 MB). MP4/WebM video backgrounds up to{" "}
          <b className="text-txt">15 seconds</b> / 25 MB — longer videos are rejected before upload. Video plays muted on
          loop on your profile and respects Reduce motion.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PROFILE_BG_GRADIENTS.map((g) => (
            <button
              key={g.name}
              type="button"
              title={g.name}
              aria-label={g.name}
              onClick={() => void updateMyProfile({ banner_color: g.value, banner_url: null })}
              className={
                "h-9 w-16 rounded-lg transition hover:scale-105 " +
                ((me.banner_color ?? "") === g.value && !me.banner_url ? "ring-2 ring-white ring-offset-2 ring-offset-side" : "")
              }
              style={{ background: g.value }}
            />
          ))}
        </div>
        <p className="mt-1 text-xs text-sub">Gradient presets incl. Christmas 🎄 — picking one replaces the uploaded background.</p>
      </div>

      {/* social links */}
      <div>
        <Label>Links & artist profiles ({links.length}/30)</Label>
        <div className="space-y-1.5">
          {links.map((l, i) => (
            <LinkEditRow key={`${l.url}${i}`} link={l} onFollowers={(n) => void updateMyProfile({ links: links.map((x, j) => (j === i ? { ...x, followers: n } : x)) }, true)} onRemove={() => removeLink(i)} onUp={i > 0 ? () => move(i, -1) : undefined} onDown={i < links.length - 1 ? () => move(i, 1) : undefined} />
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select value={plat} onChange={(e) => setPlat(e.target.value)} className="rounded-md bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60">
            <optgroup label="Social">
              {PLATFORMS.filter((p) => !MUSIC_PLATFORMS.has(p.id)).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Music & artist profiles">
              {PLATFORMS.filter((p) => MUSIC_PLATFORMS.has(p.id)).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === "spotify" ? "Spotify (artist profile)" : p.label}
                </option>
              ))}
            </optgroup>
          </select>
          <input
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addLink()}
            placeholder={plat === "website" ? "yourdomain.com" : plat === "spotify" ? "open.spotify.com/artist/… (artist page)" : platformById(plat).fromHandle ? "@handle or full link" : "Paste the full link"}
            className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60"
          />
          <button onClick={() => void addLink()} disabled={!linkText.trim()} className="flex items-center justify-center gap-1 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-40">
            <Plus className="size-4" /> Add
          </button>
        </div>
      </div>

      <CustomDomain />

      {/* profile song */}
      <div>
        <Label>Spotify song on your profile</Label>
        <div className="flex gap-2">
          <input
            value={song}
            onChange={(e) => setSong(e.target.value)}
            placeholder="Paste a Spotify track, album or playlist link"
            className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60"
          />
          <button
            onClick={() => {
              const v = song.trim();
              if (v && !spotifyEmbed(v)) return toast("Paste an open.spotify.com link", "error");
              void updateMyProfile({ profile_song: v || null });
            }}
            disabled={song.trim() === (me.profile_song ?? "")}
            className="rounded-md bg-ok px-3 py-2 text-sm font-semibold text-white hover:bg-ok/85 disabled:opacity-40"
          >
            Save
          </button>
        </div>
        {spotifyEmbed(me.profile_song) && (
          <iframe src={spotifyEmbed(me.profile_song)!} title="Profile song" loading="lazy" allow="encrypted-media" className="mt-2 h-[80px] w-full rounded-xl border-0" />
        )}
      </div>

      {/* forum name */}
      <div>
        <Label>Music forum username</Label>
        <div className="flex gap-2">
          <input
            value={forum}
            onChange={(e) => setForum(e.target.value.replace(/[^a-zA-Z0-9_.]/g, "").slice(0, 24))}
            placeholder="Name shown on artist pages & posts"
            className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60"
          />
          <button
            onClick={() => {
              const v = forum.trim();
              if (v && v.length < 2) return toast("At least 2 characters", "error");
              void updateMyProfile({ forum_name: v || null });
            }}
            disabled={forum.trim() === (me.forum_name ?? "")}
            className="rounded-md bg-ok px-3 py-2 text-sm font-semibold text-white hover:bg-ok/85 disabled:opacity-40"
          >
            Save
          </button>
        </div>
        <p className="mt-1 text-xs text-sub">A separate identity for the music hub — artists use it next to their artist page.</p>
      </div>

      <div>
        <Label>Spotify account</Label>
        <SpotifyConnect />
      </div>

      {/* Genius page + profile extras (1.48.0) */}
      <GeniusEditor />
    </div>
  );
}

function LinkEditRow({ link, onRemove, onUp, onDown, onFollowers }: { link: ProfileLink; onRemove: () => void; onUp?: () => void; onDown?: () => void; onFollowers: (n: number | null) => void }) {
  const p = platformById(link.type);
  const [fans, setFans] = useState(link.followers ? fmtCount(link.followers) : "");
  const autoLive = supportsLiveFollowers(link.type, link.url);
  const commit = () => {
    const n = fans.trim() ? parseCount(fans) : null;
    if (fans.trim() && n == null) return toast("Type a number like 12500, 12.5k or 1.2M", "error");
    if ((n ?? null) !== (link.followers ?? null)) onFollowers(n);
    if (n) setFans(fmtCount(n));
  };
  return (
    <div className="flex items-center gap-2.5 rounded-lg bg-rail px-2 py-1.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg text-[13px] font-bold text-white" style={{ background: p.color }}>
        {p.glyph}
      </span>
      <a href={link.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{linkLabel(link)}</span>
        <span className="block truncate text-[11px] text-sub">{link.url}</span>
      </a>
      {autoLive ? (
        <span
          className="shrink-0 rounded-full bg-accent/15 px-2 py-1 text-[10px] font-bold text-accent"
          title={`Live ${audienceWord(link.type)} are fetched automatically when someone opens your profile`}
        >
          LIVE COUNT
        </span>
      ) : (
        <label className="flex shrink-0 items-center gap-1 rounded-md bg-black/25 px-2 py-1" title={`Your ${audienceWord(link.type)} — shown highlighted on your profile`}>
          <input
            value={fans}
            onChange={(e) => setFans(e.target.value.slice(0, 9))}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            placeholder="0"
            inputMode="decimal"
            className="w-14 bg-transparent text-right text-sm font-bold tabular-nums outline-none placeholder:text-faint"
            aria-label={`${p.label} ${audienceWord(link.type)}`}
          />
          <span className="text-[10px] text-sub">{audienceWord(link.type)}</span>
        </label>
      )}
      <div className="flex shrink-0 items-center">
        <button onClick={onUp} disabled={!onUp} className={cn("px-1.5 text-sub", onUp ? "hover:text-txt" : "opacity-30")} aria-label="Move up">
          ↑
        </button>
        <button onClick={onDown} disabled={!onDown} className={cn("px-1.5 text-sub", onDown ? "hover:text-txt" : "opacity-30")} aria-label="Move down">
          ↓
        </button>
        <button onClick={onRemove} className="grid size-8 place-items-center rounded-md text-sub hover:bg-dnd/15 hover:text-dnd" aria-label="Remove link">
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** animated background, border and theme for your profile card */
function ProfileStyle() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [preview, setPreview] = useState(0);
  // free accounts can try a look in the preview; saving it needs Nexus Lighting
  const [pv, setPv] = useState<{ effect?: ProfileEffect; border?: ProfileBorder; theme?: ProfileTheme }>({});
  const tier = useMyTier();
  if (!me) return null;
  const locked = (id: string) => tier < NEED.flair && id !== "none";
  const tryPick = (id: string, fn: () => void, kind: "effect" | "border" | "theme") => {
    if (!locked(id)) {
      setPv((x) => ({ ...x, [kind]: undefined }));
      return fn();
    }
    setPv((x) => ({ ...x, [kind]: id }) as typeof x);
    if (kind === "effect") setPreview((n) => n + 1);
    toast("Previewing. Saving it needs Nexus Lighting.", "info");
  };
  const shownEffect = pv.effect ?? me.profile_effect;
  const shownBorder = pv.border ?? me.profile_border;
  const shownTheme = pv.theme ?? me.profile_theme;
  const pending = Object.values(pv).some(Boolean);
  const chip = (on: boolean) => cn("rounded-full px-3 py-1.5 text-sm font-semibold transition active:scale-95", on ? "bg-accent text-white" : "bg-rail hover:bg-hover");
  return (
    <div>
      <Label>Profile animation, border & theme</Label>
      {tier < NEED.flair && (
        <button onClick={() => openModal("premium", "lighting")} className="mb-3 flex w-full items-center gap-2 rounded-xl bg-[#ffd400]/10 px-3 py-2 text-left text-sm ring-1 ring-[#ffd400]/30">
          ⚡ <span className="flex-1">These are Nexus Lighting perks — tap to get Lighting ($3.99/mo). You can preview them for free.</span>
        </button>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 text-xs text-sub">Background animation — plays when someone opens your profile</div>
            <div className="flex flex-wrap gap-1.5">
              {EFFECTS.map((e) => (
                <button key={e.id} onClick={() => tryPick(e.id, () => (void updateMyProfile({ profile_effect: e.id === "none" ? null : e.id }, true), setPreview((n) => n + 1)), "effect")} className={chip((shownEffect ?? "none") === e.id)}>
                  {e.emoji} {e.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs text-sub">Animated border</div>
            <div className="flex flex-wrap gap-1.5">
              {BORDERS.map((b) => (
                <button key={b.id} onClick={() => tryPick(b.id, () => void updateMyProfile({ profile_border: b.id === "none" ? null : b.id }, true), "border")} className={chip((shownBorder ?? "none") === b.id)}>
                  {b.css && <span className="mr-1 inline-block size-3 rounded-full align-[-1px]" style={{ background: b.css }} />}
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs text-sub">Card theme</div>
            <div className="flex flex-wrap gap-1.5">
              {THEMES.map((t) => (
                <button key={t.id} onClick={() => tryPick(t.id, () => void updateMyProfile({ profile_theme: t.id === "none" ? null : t.id }, true), "theme")} className={chip((shownTheme ?? "none") === t.id)}>
                  {t.bg && <span className="mr-1 inline-block size-3 rounded-full align-[-1px] ring-1 ring-white/20" style={{ background: t.bg }} />}
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div>
          {pending && (
            <button onClick={() => gate(NEED.flair, "Profile animations, borders and themes")} className="mb-2 w-full rounded-lg bg-[#ffd400]/15 px-2 py-1.5 text-xs font-semibold text-[#ffd400]">
              Get Lighting to keep this look
            </button>
          )}
          <div className="mb-1.5 flex items-center justify-between text-xs text-sub">
            <span>Preview</span>
            <button onClick={() => setPreview((n) => n + 1)} className="font-semibold text-accent">
              Replay
            </button>
          </div>
          <div className={cn("relative rounded-2xl", shownBorder && shownBorder !== "none" && "p-[2px]")}>
            <BorderRing border={shownBorder} />
            <div className={cn("relative h-56 overflow-hidden rounded-2xl", !themeBg(shownTheme) && "bg-menu")} style={themeBg(shownTheme) ? { background: themeBg(shownTheme) } : undefined}>
              <EffectCanvas key={preview} effect={shownEffect} accent={me.avatar_color} seed={String(preview)} />
              <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 text-center">
                <div className="grid size-16 place-items-center rounded-full text-2xl font-bold text-white" style={{ background: me.avatar_color }}>
                  {me.avatar_url ? <img src={me.avatar_url} alt="" className="size-full rounded-full object-cover" /> : me.display_name.slice(0, 1)}
                </div>
                <div className="font-bold">{me.display_name}</div>
                <div className="text-xs text-sub">
                  👁 {(me.view_count ?? 0).toLocaleString()} views · ❤ {(me.like_count ?? 0).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
