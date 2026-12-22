"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Aperture, Award, Ban, Copy, Download, ExternalLink, Eye, Flag, Gavel, Globe, Heart, MessageCircle, Phone, QrCode, Share2, ShieldCheck } from "lucide-react";
import { blockUser, loadBlocks, unblockUser, useIsBlocked } from "@/lib/blocks";
import { openReport } from "@/lib/adminTools";
import { openGram, publicProfileUrl } from "@/lib/gram";
import { useApp, openModal, toast } from "@/store/app";
import { openDM } from "@/lib/data";
import { prepareCallCapture, releaseCallCapture, startCall } from "@/lib/call";
import { supabase } from "@/lib/supabase";
import { isBanned, isMuted, myRank } from "@/lib/admin";
import { ProfileMutuals, ReleaseCountdown } from "./ProfileMutuals";
import ProfileVerifiedServers from "./ProfileVerifiedServers";
import { audienceWord, fmtCount, linkLabel, platformById, spotifyArtistId, spotifyEmbed } from "@/lib/links";
import { fetchLiveFollowers, followersCacheKey, supportsLiveFollowers } from "@/lib/followers";
import { sanitizeDownloadName } from "@/lib/fileSafety";
import type { ProfileLink } from "@/lib/types";
import { BadgeToggles, ModerationControls } from "@/components/admin/ModTools";
import { ROLE_INFO, roleRank, type SiteRole } from "@/lib/theme";
import RoleTip from "@/components/ui/RoleTip";
import Avatar, { statusLabel } from "./Avatar";
import NameTag, { VerifiedCheck } from "./NameTag";
import BadgeIcon from "./BadgeIcon";
import Sheet from "./Sheet";
import { useIsMobile } from "@/lib/useMobile";
import ProfileBackground from "@/components/profile/ProfileBackground";
import { cn } from "@/lib/utils";
import { BorderRing, EffectCanvas, themeBg } from "@/components/profile/ProfileFx";
import { NowPlayingCard, liveNow } from "@/components/profile/NowPlaying";
import ProfileSound from "@/components/profile/ProfileSound";
import GeniusPanel from "./GeniusPanel";
import { geniusFromAppearance } from "@/lib/genius";
import { loadCreations, type Creation } from "@/lib/creations";
import { usePrefs } from "@/lib/prefs";
import { aliasSummary, clampCardPosition, collapseList, dedupeBadges, profileCompleteness } from "@/lib/profileClean";
import { noteFor, useFriendNotes } from "@/lib/friendNotes";
import { loadAliases, useAliases } from "@/lib/usernames";
import { loadTeamsForUser } from "@/lib/teamsClient";
import type { Team } from "@/lib/teams";
const NO_ALIASES: string[] = [];

const EMPTY: string[] = [];

/** Discord-style user popout — opened via openProfileCard(userId, mouseEvent) */
export default function ProfileCard() {
  const card = useApp((s) => s.profileCard);
  const ref = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();

  useEffect(() => {
    if (!card || mobile) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && useApp.setState({ profileCard: null });
    const esc = (e: KeyboardEvent) => e.key === "Escape" && useApp.setState({ profileCard: null });
    const t = setTimeout(() => window.addEventListener("mousedown", close), 0);
    window.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [card, mobile]);

  if (mobile) {
    return (
      <Sheet open={!!card} onClose={() => useApp.setState({ profileCard: null })} className="bg-menu">
        {card && <CardBody userId={card.userId} inSheet />}
      </Sheet>
    );
  }
  if (!card || typeof document === "undefined") return null;
  const W = 340;
  const { left, top, maxHeight } = clampCardPosition(card.x, card.y, W, 720, window.innerWidth, window.innerHeight);
  return createPortal(
    <div
      ref={ref}
      className="fixed z-[75] animate-pop overflow-y-auto overscroll-contain rounded-3xl"
      style={{ left, top, width: `min(${W}px, calc(100vw - 16px))`, maxHeight }}
    >
      <CardBody userId={card.userId} />
    </div>,
    document.body,
  );
}

export function CardBody({ userId, inSheet = false }: { userId: string; inSheet?: boolean }) {
  const p = useApp((s) => s.profiles[userId]);
  const me = useApp((s) => s.userId);
  const status = useApp((s) => s.presence[userId]?.status);
  const ids = useApp((s) => s.userBadges[userId] ?? EMPTY);
  const catalog = useApp((s) => s.badges);
  const [modOpen, setModOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [badgeOpen, setBadgeOpen] = useState(false);
  const [liked, setLiked] = useState(false);
  const [statsHidden, setStatsHidden] = useState(false);
  const [domain, setDomain] = useState<string | null>(null);
  const aliases = useAliases((s) => s.byUser[userId] ?? NO_ALIASES);
  const othersFx = usePrefs((s) => s.othersProfileFx);
  const hideListening = usePrefs((s) => s.hideListening);
  const devMode = usePrefs((s) => s.devMode);
  const rawBadges = useMemo(() => ids.map((id) => catalog[id]).filter(Boolean).sort((a, b) => b.priority - a.priority), [ids, catalog]);
  const badges = useMemo(
    () => dedupeBadges(rawBadges, ROLE_INFO[((p?.site_role ?? "member") as SiteRole)]?.label),
    [rawBadges, p?.site_role],
  );
  // all-time profile views (one per visitor per day) + likes
  useEffect(() => {
    if (!me) return;
    if (userId !== me)
      void supabase.rpc("record_profile_view", { p_profile: userId }).then(({ data }) => {
        if (typeof data === "number") useApp.setState((s) => (s.profiles[userId] ? { profiles: { ...s.profiles, [userId]: { ...s.profiles[userId], view_count: data } } } : s));
      });
    void supabase
      .from("profile_likes")
      .select("active")
      .eq("profile_id", userId)
      .eq("user_id", me)
      .maybeSingle()
      .then(({ data }) => setLiked(!!data?.active));
    void supabase
      .from("user_privacy")
      .select("show_stats")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }) => setStatsHidden(data?.show_stats === false));
    void loadAliases(userId);
    setDomain(null);
    void supabase.rpc("profile_domain_of", { p_user: userId }).then(({ data }) => setDomain(typeof data === "string" && data ? data : null));
  }, [userId, me]);
  if (!p) return null;

  const role = ROLE_INFO[(p.site_role ?? "member") as SiteRole];
  const rank = myRank();
  const canModerate = userId !== me && rank >= 2 && roleRank(p.site_role) < rank;
  const canBadge = rank >= 3;
  const close = () => useApp.setState({ profileCard: null });
  const embed = spotifyEmbed(p.profile_song);
  const links = (p.links ?? []).filter((l) => l && l.url);
  const artistId = links.map((l) => spotifyArtistId(l.url)).find(Boolean) ?? null;
  const np = liveNow(p.now_playing);
  const showStats = userId === me || !statsHidden;

  async function call() {
    prepareCallCapture(false);
    const { data } = await supabase.rpc("get_or_create_dm", { p_user: userId });
    close();
    if (!data) {
      await releaseCallCapture();
      return;
    }
    await openDM(userId);
    void startCall(data as string);
  }

  const like = async () => {
    const { data, error } = await supabase.rpc("toggle_profile_like", { p_profile: userId });
    if (error) return toast(error.message, "error");
    const r = data as { liked: boolean; count: number };
    setLiked(r.liked);
    useApp.setState((s) => (s.profiles[userId] ? { profiles: { ...s.profiles, [userId]: { ...s.profiles[userId], like_count: r.count } } } : s));
  };
  const theme = themeBg(p.profile_theme);
  const bordered = !!p.profile_border && p.profile_border !== "none";
  const genius = geniusFromAppearance(p.appearance);
  const featuredBadges = genius.featuredBadges.map((id) => badges.find((b) => b.id === id)).filter(Boolean);

  return (
    <div className={cn("relative rounded-2xl shadow-2xl", bordered && "p-[2px]")}>
      <BorderRing border={p.profile_border} />
      <div className={cn("relative overflow-hidden rounded-2xl ring-1 ring-white/5", !theme && "bg-menu")} style={theme ? { background: theme } : undefined}>
        {(othersFx || userId === me) && <EffectCanvas effect={p.profile_effect} accent={p.avatar_color} seed={userId} />}
    <div className={cn("relative z-10", inSheet ? "" : "max-h-[min(86dvh,720px)] overflow-y-auto overscroll-contain md:max-h-[calc(100dvh-24px)]")}>
      <ProfileBackground url={p.banner_url} color={p.banner_color} fallback={p.avatar_color} className="relative h-28" />
      <div className="-mt-10 px-4">
        <Avatar userId={userId} size={80} showStatus ringClass="ring-[#12141a]" className="rounded-full ring-4 ring-[#12141a]" />
      </div>
      <div className="m-3 rounded-xl bg-side/70 p-3.5 backdrop-blur-[2px]">
        <NameTag userId={userId} wrap badgeSize="sm" maxBadges={4} className="w-full text-xl font-bold" />
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-sub">
          <button
            type="button"
            className="max-w-full truncate hover:underline"
            title="Copy username"
            onClick={() => {
              void navigator.clipboard?.writeText(`@${p.username}`);
              toast(`Copied @${p.username}`, "success");
            }}
          >
            @{p.username}
          </button>
          {aliases.length > 0 && (
            <span className="max-w-full truncate text-xs" title={`Also goes by ${aliases.map((x) => `@${x}`).join(" ")}`}>
              · also {aliasSummary(aliases)}
            </span>
          )}
          {p.member_no != null && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(String(p.member_no));
                toast(`Copied UID ${p.member_no}`, "success");
              }}
              className="rounded-full bg-black/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-white/80"
              title="Unique ID — order this account registered in"
            >
              UID {p.member_no}
            </button>
          )}
          {p.forum_name && p.forum_name.toLowerCase() !== p.username.toLowerCase() && <span className="text-xs">· forum: {p.forum_name}</span>}
          {devMode && (
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(userId);
                toast("User ID copied", "success");
              }}
              className="rounded bg-black/30 px-1.5 font-mono text-[10px] hover:bg-black/50"
              title={userId}
            >
              Copy ID
            </button>
          )}
        </div>
        {domain && (
          <a href={`https://${domain}`} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
            <Globe className="size-3.5" /> {domain}
          </a>
        )}
        {p.custom_status && <div className="mt-1 text-sm">{p.custom_status}</div>}
        {userId !== me && <FriendNoteLine userId={userId} />}
        {genius.statusSong && <div className="mt-0.5 truncate text-[13px] text-sub" title={genius.statusSong}>🎧 {genius.statusSong}</div>}
        <TeamBadges userId={userId} />
        {userId === me && <OwnCreations userId={userId} />}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {showStats && (
            <span className="flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1" title={statsHidden ? "Hidden from others (Settings → Privacy)" : "All-time profile views"}>
              <Eye className="size-4 text-sub" /> <b className="tabular-nums">{(p.view_count ?? 0).toLocaleString()}</b> <span className="text-sub">views</span>
            </span>
          )}
          <button
            disabled={userId === me}
            onClick={() => void like()}
            className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 transition active:scale-95", liked ? "bg-dnd/20 text-dnd" : "bg-black/25 hover:bg-black/40", userId === me && "cursor-default")}
            title={userId === me ? "Likes on your profile" : liked ? "Unlike" : "Like this profile"}
          >
            <Heart className={cn("size-4", liked && "fill-current")} /> {showStats ? <b className="tabular-nums">{(p.like_count ?? 0).toLocaleString()}</b> : <span>Like</span>}
          </button>
        </div>
        {userId === me &&
          (() => {
            const c = profileCompleteness({
              avatarUrl: p.avatar_url, bannerUrl: p.banner_url, bio: p.bio,
              customStatus: p.custom_status, links, profileSong: p.profile_song,
              decoration: p.avatar_decoration, nameStyle: p.name_style,
            });
            return (
              <div className="mt-3 rounded-lg bg-black/25 p-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Profile {c.percent}% complete</span>
                  <button type="button" className="text-accent hover:underline" onClick={() => { close(); openModal("settings", "account"); }}>
                    Edit profile
                  </button>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={c.percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${c.percent}%` }} />
                </div>
                {c.missing.length > 0 && <div className="mt-1.5 text-[11px] text-sub">Add: {c.missing.slice(0, 3).join(" · ")}{c.missing.length > 3 ? ` +${c.missing.length - 3} more` : ""}</div>}
              </div>
            );
          })()}
        {isBanned(p) && <div className="mt-2 rounded-md bg-dnd/20 px-2 py-1 text-xs text-dnd">Suspended{p.ban_reason ? `: ${p.ban_reason}` : ""}</div>}
        {isMuted(p) && rank >= 2 && <div className="mt-2 rounded-md bg-idle/15 px-2 py-1 text-xs text-idle">Messaging blocked{p.mute_reason ? `: ${p.mute_reason}` : ""}</div>}

        {np && !(userId === me && hideListening) && <NowPlayingCard np={np} className="mt-3" />}

        <div className="my-3 h-px bg-line" />
        {p.bio && (
          <>
            <div className="text-xs font-bold tracking-wide text-sub uppercase">About me</div>
            <p className="mt-1 mb-3 text-sm break-words whitespace-pre-wrap">{p.bio}</p>
          </>
        )}
        {userId !== me && <FriendNoteEditor userId={userId} />}

        {genius.aboutCards.length > 0 && (
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {genius.aboutCards.map((c, i) => (
              <div key={i} className="min-w-0 rounded-lg bg-black/25 px-2 py-1.5">
                <div className="truncate text-[10px] font-bold tracking-wide text-sub uppercase">{c.label}</div>
                <div className="truncate text-[13px] font-semibold" title={c.value}>{c.value}</div>
              </div>
            ))}
          </div>
        )}

        <ReleaseCountdown userId={userId} />

        {links.length > 0 && (
          <div className="mb-3">
            <div className="mb-1 text-xs font-bold tracking-wide text-sub uppercase">Links</div>
            <div className="space-y-1">
              {collapseList(links, 5, linksOpen).visible.map((l, i) => (
                <LinkRow key={i} link={l} />
              ))}
            </div>
            {links.length > 5 && (
              <button type="button" onClick={() => setLinksOpen((v) => !v)} className="mt-1 min-h-9 w-full rounded-lg bg-black/25 text-xs font-semibold text-sub hover:bg-black/40 hover:text-txt">
                {linksOpen ? "Show fewer links" : `Show ${links.length - 5} more links`}
              </button>
            )}
          </div>
        )}

        {artistId && (
          <div className="mb-3">
            <div className="mb-1 text-xs font-bold tracking-wide text-sub uppercase">Spotify artist</div>
            <iframe
              src={`https://open.spotify.com/embed/artist/${artistId}?utm_source=generator&theme=0`}
              title="Spotify artist"
              loading="lazy"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              className="h-[152px] w-full rounded-xl border-0"
            />
          </div>
        )}

        {embed && (
          <div className="mb-3">
            <div className="mb-1 text-xs font-bold tracking-wide text-sub uppercase">Profile song</div>
            <iframe
              src={embed}
              title="Spotify"
              loading="lazy"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              className="h-[80px] w-full rounded-xl border-0"
            />
          </div>
        )}

        <ProfileSound userId={userId} />

        <GeniusPanel userId={userId} />

        <ProfileMutuals userId={userId} />

        <ProfileVerifiedServers userId={userId} />

        {featuredBadges.length > 0 && (
          <div className="mb-3">
            <div className="text-xs font-bold tracking-wide text-sub uppercase">Featured badges</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {featuredBadges.map((b) => (
                <span key={b!.id} className="flex items-center gap-1.5 rounded-lg bg-black/35 px-2.5 py-1.5 text-sm font-semibold" title={b!.description ?? undefined}>
                  {b!.key === "verified" ? <VerifiedCheck size={16} /> : <BadgeIcon badge={b!} size={17} />}{" "}
                  <span style={{ color: b!.key === "verified" ? "#fff" : b!.color }}>{b!.name}</span>
                </span>
              ))}
            </div>
          </div>
        )}
        {(role.rank > 0 || badges.length > 0) && (
          <>
            <div className="text-xs font-bold tracking-wide text-sub uppercase">Roles & badges</div>
            <div className="mt-1.5 mb-3 flex flex-wrap gap-1">
              {role.rank > 0 && <RoleTip icon={role.icon} label={role.label} text={role.text} color={role.color} />}
              {collapseList(badges, 8, badgesOpen).visible.map((b) => (
                <span key={b.id} className="flex items-center gap-1 rounded-md bg-black/30 px-2 py-0.5 text-xs" title={b.description ?? undefined}>
                  {b.key === "verified" ? <VerifiedCheck size={12} /> : <BadgeIcon badge={b} size={13} />} <span style={{ color: b.key === "verified" ? "#fff" : b.color }}>{b.name}</span>
                </span>
              ))}
            </div>
            {badges.length > 8 && (
              <button type="button" onClick={() => setBadgesOpen((v) => !v)} className="mb-3 min-h-9 w-full rounded-lg bg-black/25 text-xs font-semibold text-sub hover:bg-black/40 hover:text-txt">
                {badgesOpen ? "Show fewer badges" : `Show ${badges.length - 8} more badges`}
              </button>
            )}
          </>
        )}
        <div className="text-xs font-bold tracking-wide text-sub uppercase">Member since</div>
        <div className="mt-1 text-sm">{new Date(p.created_at).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" })}</div>
        <div className="mt-1 text-xs text-sub">{statusLabel(status)}</div>

        <ProfileShare username={p.username} links={links} />

        <button
          onClick={() => {
            close();
            openGram({ view: "profile", username: p.username });
          }}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ff2bd6]/25 via-[#8b5cff]/25 to-[#00c2ff]/25 py-2.5 text-sm font-semibold hover:brightness-125 active:scale-[.98]"
        >
          <Aperture className="size-4" /> {userId === me ? "My NexusGram" : "NexusGram profile"}
        </button>
        {userId !== me && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                close();
                void openDM(userId);
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:bg-accent-2 active:scale-[.98]"
            >
              <MessageCircle className="size-4" /> Message
            </button>
            <button onClick={() => void call()} className="flex items-center justify-center gap-1.5 rounded-lg bg-hover py-2.5 text-sm font-semibold hover:bg-active active:scale-[.98]">
              <Phone className="size-4" /> Call
            </button>
          </div>
        )}
        {userId !== me && <SafetyRow userId={userId} name={p?.display_name ?? p?.username ?? "this person"} />}

        {canBadge && (
          <div className="mt-3 rounded-lg border border-white/10 p-2">
            <button onClick={() => setBadgeOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase">
              <Award className="size-3.5" /> Badges <span className="ml-auto font-normal normal-case">{badgeOpen ? "Done" : "Edit"}</span>
            </button>
            {badgeOpen && (
              <div className="mt-2">
                <BadgeToggles userId={userId} />
              </div>
            )}
          </div>
        )}

        {canModerate && (
          <div className="mt-2 rounded-lg border border-dnd/30 p-2">
            <button onClick={() => setModOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-xs font-bold tracking-wide text-dnd uppercase">
              <Gavel className="size-3.5" /> Moderation <span className="ml-auto font-normal text-sub normal-case">{modOpen ? "Hide" : "Open"}</span>
            </button>
            {modOpen && (
              <div className="mt-2">
                <ModerationControls userId={userId} />
                <button
                  onClick={() => {
                    close();
                    openModal("settings", `admin:${userId}`);
                  }}
                  className="mt-2 flex items-center gap-1 text-xs text-sub hover:text-txt"
                >
                  <ShieldCheck className="size-3.5" /> Open in admin panel
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
      </div>
    </div>
  );
}

/** Copy public /u/ link + expandable QR (png download). Shows Nexus Link if a /bio/ URL is on the profile. */
function ProfileShare({ username, links }: { username: string; links: ProfileLink[] }) {
  const [qrOpen, setQrOpen] = useState(false);
  const [qrData, setQrData] = useState<string | null>(null);
  const profileUrl = publicProfileUrl(username);
  const nexusLinkUrl = useMemo(() => links.find((l) => /\/bio\/[^/?#]+/i.test(l.url))?.url ?? null, [links]);

  useEffect(() => {
    if (!qrOpen) {
      setQrData(null);
      return;
    }
    let alive = true;
    void import("qrcode")
      .then((m) => ((m as unknown as { default?: typeof m }).default ?? m).toDataURL(profileUrl, { margin: 1, width: 200, color: { dark: "#111318", light: "#ffffff" } }))
      .then((url) => {
        if (alive) setQrData(url);
      })
      .catch(() => {
        if (alive) {
          setQrData(null);
          toast("Couldn't make QR", "error");
        }
      });
    return () => {
      alive = false;
    };
  }, [qrOpen, profileUrl]);

  return (
    <div className="mt-3 rounded-lg border border-white/10 p-2">
      <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase">
        <Share2 className="size-3.5" /> Share
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(profileUrl);
            toast("Profile link copied", "success");
          }}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-hover py-2 text-xs font-semibold hover:bg-active active:scale-[.98]"
          title={profileUrl}
        >
          <Copy className="size-3.5" /> Copy link
        </button>
        <button
          type="button"
          onClick={() => setQrOpen((v) => !v)}
          className={cn("flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold active:scale-[.98]", qrOpen ? "bg-accent/25 text-accent" : "bg-hover hover:bg-active")}
        >
          <QrCode className="size-3.5" /> {qrOpen ? "Hide QR" : "Show QR"}
        </button>
      </div>
      {nexusLinkUrl && (
        <a
          href={nexusLinkUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-2 flex items-center justify-center gap-1.5 rounded-lg bg-black/25 px-2 py-1.5 text-[11px] text-sub hover:bg-black/40 hover:text-txt"
        >
          <ExternalLink className="size-3" /> Nexus Link
        </a>
      )}
      {qrOpen && (
        <div className="mt-2 flex flex-col items-center gap-2 rounded-lg bg-black/25 p-3">
          {qrData ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrData} alt={`QR for @${username}`} className="size-[140px] rounded-md bg-white p-1" />
          ) : (
            <div className="grid size-[140px] place-items-center rounded-md bg-white/10 text-xs text-sub">Generating…</div>
          )}
          <button
            type="button"
            disabled={!qrData}
            onClick={() => {
              if (!qrData) return;
              const a = document.createElement("a");
              a.href = qrData;
              a.download = `${sanitizeDownloadName(username, "profile")}-qr.png`;
              a.click();
              toast("QR downloaded", "success");
            }}
            className="flex items-center gap-1.5 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold hover:bg-active disabled:opacity-50"
          >
            <Download className="size-3.5" /> Download PNG
          </button>
        </div>
      )}
    </div>
  );
}

/** Live audience counts for X / YouTube / TikTok / Twitch / GitHub / SoundCloud / Spotify */
function useLiveFollowers(link: ProfileLink) {
  const key = supportsLiveFollowers(link.type, link.url) ? followersCacheKey(link.type, link.url) ?? `${link.type}:${link.url}` : null;
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!key) {
      setN(null);
      return;
    }
    let alive = true;
    setN(null);
    void fetchLiveFollowers(link.type, link.url).then((v) => {
      if (alive) setN(v);
    });
    return () => {
      alive = false;
    };
  }, [key, link.type, link.url]);
  return n;
}

export function LinkRow({ link }: { link: ProfileLink }) {
  const plat = platformById(link.type);
  const live = useLiveFollowers(link);
  const count = live ?? link.followers ?? null;
  const liveOk = live != null && live > 0;
  return (
    <a href={link.url} target="_blank" rel="noreferrer noopener" className="flex min-h-11 items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-white/5 active:bg-white/10">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg text-[13px] font-bold text-white" style={{ background: plat.color }}>
        {plat.glyph}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{linkLabel(link)}</span>
        <span className="block text-[11px] text-sub">{plat.label}</span>
      </span>
      {count != null && count > 0 && (
        <span
          className="flex max-w-[42%] shrink-0 items-baseline gap-1 overflow-hidden rounded-full bg-gradient-to-r from-[#ffd400] via-[#ff8a00] to-[#ff2bd6] px-2.5 py-1 text-black shadow-[0_0_14px_rgba(255,138,0,.45)]"
          title={
            liveOk
              ? `${count.toLocaleString()} ${audienceWord(link.type)} (live)`
              : `${count.toLocaleString()} ${audienceWord(link.type)}`
          }
        >
          <b className="text-sm leading-none font-black tabular-nums">{fmtCount(count)}</b>
          <span className="truncate text-[10px] leading-none font-bold">{audienceWord(link.type)}</span>
        </span>
      )}
      <ExternalLink className="size-3.5 shrink-0 text-sub" />
    </a>
  );
}

/** Nexus Teams badges (up to 3) under the name — tapping one opens Apps → Teams. */
function TeamBadges({ userId }: { userId: string }) {
  const [teams, setTeams] = useState<Team[]>([]);
  useEffect(() => {
    let cancelled = false;
    void loadTeamsForUser(userId).then((t) => {
      if (!cancelled) setTeams(t.slice(0, 3));
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  if (!teams.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {teams.map((t) => (
        <button
          key={t.id}
          onClick={() => useApp.setState({ hub: "apps", appsTool: "teams", mobileTab: "apps" })}
          className="flex items-center gap-1.5 rounded-full bg-black/30 py-1 pr-2.5 pl-1 text-[11px] font-bold text-white/90 transition hover:bg-black/50"
          title={`${t.name} — Nexus Team ${t.code}`}
        >
          <span className="grid size-4.5 place-items-center rounded-full text-[10px]" style={{ background: t.iconColor }}>
            {t.iconEmoji}
          </span>
          {t.name}
        </button>
      ))}
    </div>
  );
}

/**
 * Your newest Community Creations on your own profile (1.48.0).
 * Creations are device-local by design, so this row only exists on your
 * own card — visitors see your Teams above instead.
 */
function OwnCreations({ userId }: { userId: string }) {
  const [items, setItems] = useState<Creation[]>([]);
  useEffect(() => {
    setItems(loadCreations().filter((c) => c.authorId === userId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 3));
  }, [userId]);
  if (!items.length) return null;
  return (
    <div className="mt-2">
      <div className="text-[10px] font-bold tracking-wide text-sub uppercase">My creations</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {items.map((c) => (
          <button
            key={c.id}
            onClick={() => useApp.setState({ hub: "apps", appsTool: "creations", mobileTab: "apps" })}
            className="rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-bold text-white/90 transition hover:bg-black/50"
            title={`${c.name} — Community Creation${c.official ? " · Official" : ""}`}
          >
            🧩 {c.name}
            {c.official ? " · Official" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

/** block / unblock + report, under the Message & Call buttons */
function SafetyRow({ userId, name }: { userId: string; name: string }) {
  const blocked = useIsBlocked(userId);
  const staff = useApp((s) => roleRank(s.profiles[userId]?.site_role) >= 2);
  useEffect(() => {
    void loadBlocks();
  }, []);
  return (
    <div className="mt-2 flex items-center justify-center gap-4 text-xs font-semibold text-sub">
      {!staff && (
        <button
          onClick={() => (blocked ? void unblockUser(userId, name) : confirm(`Block ${name}? They won't be able to DM you, call you or send friend requests, and you'll stop being friends.`) && void blockUser(userId, name))}
          className={cn("flex items-center gap-1 hover:text-txt", blocked && "text-dnd")}
        >
          <Ban className="size-3.5" /> {blocked ? "Unblock" : "Block"}
        </button>
      )}
      <button onClick={() => openReport({ userId, name })} className="flex items-center gap-1 hover:text-dnd">
        <Flag className="size-3.5" /> Report
      </button>
    </div>
  );
}

/** Your saved private note for this person, shown under their name (1.50.0). */
function FriendNoteLine({ userId }: { userId: string }) {
  const note = useFriendNotes((s) => noteFor(s.byUser, userId));
  if (!note) return null;
  return (
    <div className="mt-1 text-[13px] break-words whitespace-pre-wrap text-sub" title="Your private note — only you see this">
      📝 {note}
    </div>
  );
}

/** Private nickname + note editor for someone else's card — device-local only. */
function FriendNoteEditor({ userId }: { userId: string }) {
  const entry = useFriendNotes((s) => s.byUser[userId]);
  const setEntry = useFriendNotes((s) => s.setEntry);
  const [nickname, setNickname] = useState(entry?.nickname ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  useEffect(() => {
    setNickname(entry?.nickname ?? "");
    setNote(entry?.note ?? "");
    // resync when the card switches to a different person
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const save = () => setEntry(userId, { nickname, note });
  return (
    <div className="mb-3 rounded-lg bg-black/25 p-2.5">
      <div className="text-xs font-bold tracking-wide text-sub uppercase">Your private note</div>
      <input
        value={nickname}
        maxLength={32}
        onChange={(e) => setNickname(e.target.value)}
        onBlur={save}
        placeholder="Nickname (shown to you instead of their name)"
        className="mt-2 w-full rounded-md bg-black/30 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60"
        aria-label="Private nickname"
      />
      <textarea
        value={note}
        maxLength={500}
        rows={2}
        onChange={(e) => setNote(e.target.value)}
        onBlur={save}
        placeholder="Note to self about this person…"
        className="mt-2 w-full resize-none rounded-md bg-black/30 px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60"
        aria-label="Private note"
      />
      <div className="mt-1 text-[11px] text-faint">Only you see this · saved on this device</div>
    </div>
  );
}
