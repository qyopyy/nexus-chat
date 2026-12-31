"use client";

import ProfileBackground from "@/components/profile/ProfileBackground";
import { useRef } from "react";
import { AppWindow, Bell, ChevronRight, Copy, Crown, Disc3, Download, Flame, Gamepad2, Globe, Headphones, LayoutDashboard, Link2, LogOut, MapPin, Megaphone, Mic, Moon, Palette, Radio, Settings, Shield, Smartphone, Sparkles, Tv, UserPen, Users, Vault, Volume2, VolumeX, Gauge, Zap } from "lucide-react";
import { openDistributionHub } from "@/components/distribution/DistributionPanelHub";
import { useDistributionPanelEnabled } from "@/lib/distributionPanel";
import { useApp, openModal, toast } from "@/store/app";
import { useStudio } from "@/store/studio";
import { openUntitled } from "@/lib/untitled";
import { openRadio } from "@/lib/radio";
import { openLiveHub } from "@/lib/live";
import { openPulse } from "@/lib/pulse";
import { bumpIpaReleasesUrl, openBump } from "@/lib/bump";
import { browserIpaReleasesUrl, openBrowser } from "@/lib/browser";
import { NEXUS_IPA_RELEASES_URL, fetchLatestIpa, ipaReleasesUrl } from "@/lib/ipaDownloads";
import { isBrowserApp, isBumpApp, isDistroApp, isNativeApp, isUntitledApp } from "@/lib/useMobile";
import { openStaffDesk } from "@/lib/privileges";
import { leaveCall } from "@/lib/call";
import { supabase } from "@/lib/supabase";
import { roleRank } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import { setPref } from "@/lib/prefs";
import { setAppearance, useAppearance } from "@/store/appearance";
import { connectionHints, effectiveDataSaver, formatBytes } from "@/lib/dataSaver";
import { useDataUsage } from "@/lib/dataCounter";
import { effectiveFxSounds, profileCompleteness } from "@/lib/profileClean";
import { dayKey, readActivityStreak, streakNow } from "@/lib/activityStreak";
import Avatar from "@/components/ui/Avatar";
import NameTag, { Badges } from "@/components/ui/NameTag";
import LargeTitle from "./LargeTitle";
import NexusShareFooter from "@/components/ui/NexusCredit";
import MenuMusic from "@/components/layout/MenuMusic";
import type { UserStatus } from "@/lib/types";

const STATUSES: { id: UserStatus; label: string; dot: string }[] = [
  { id: "online", label: "Online", dot: "bg-ok" },
  { id: "idle", label: "Idle", dot: "bg-idle" },
  { id: "dnd", label: "Busy", dot: "bg-dnd" },
  { id: "invisible", label: "Invisible", dot: "bg-faint" },
];

export default function MobileMe() {
  const t = useT();
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const myStatus = useApp((s) => s.myStatus);
  const friends = useApp((s) => s.friendships.filter((f) => f.status === "accepted").length);
  const spaces = useApp((s) => s.spaces.length);
  const chats = useApp((s) => s.chatList.length);
  const pending = useApp((s) => s.friendships.filter((f) => f.status === "pending" && f.addressee_id === s.userId).length);
  const fxOn = useAppearance((s) => effectiveFxSounds(s.fxSoundsChoice));
  const saverOn = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const usage = useDataUsage();
  const panelOn = useDistributionPanelEnabled();
  const scroller = useRef<HTMLDivElement>(null);
  if (!me) return null;
  const staff = roleRank(me.site_role) >= 2;
  const vipPlus = roleRank(me.site_role) >= 1;

  const row = (icon: React.ReactNode, tint: string, label: string, onClick: () => void, right?: React.ReactNode) => (
    <button onClick={onClick} className="flex w-full items-center gap-3.5 px-4 py-3 text-left active:bg-white/[.06]">
      <span className="grid size-8 place-items-center rounded-[9px] text-white" style={{ background: tint }}>
        {icon}
      </span>
      <span className="flex-1 text-[16px]">{t(label)}</span>
      {right}
      <ChevronRight className="size-5 text-sub/70" />
    </button>
  );

  return (
    <div ref={scroller} className="h-full overflow-y-auto overscroll-contain">
      <LargeTitle
        title={t("You")}
        scroller={scroller}
        right={
          <button onClick={() => openModal("settings")} className="grid size-10 place-items-center rounded-full text-accent active:bg-white/10" aria-label="Settings">
            <Settings className="size-[22px]" />
          </button>
        }
      />

      {/* profile hero */}
      <div className="mx-4 overflow-hidden rounded-3xl bg-side">
        <div className="relative h-28">
          <ProfileBackground url={me.banner_url} color={me.banner_color} fallback={me.avatar_color} className="absolute inset-0" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,255,255,.25),transparent_50%)]" />
        </div>
        <div className="-mt-12 flex items-end gap-3 px-4">
          <button onClick={() => openModal("settings", "account")} className="rounded-full active:scale-95">
            <Avatar userId={me.id} size={92} showStatus ringClass="ring-side" className="rounded-full ring-[5px] ring-side" />
          </button>
          <div className="flex flex-1 justify-end gap-2 pb-2">
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(me.username);
                haptic.success();
                toast("Username copied — send it to a friend", "success");
              }}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-semibold active:scale-95"
            >
              <Copy className="size-3.5" /> @{me.username}
            </button>
          </div>
        </div>
        <div className="px-4 pt-2 pb-4">
          <div className="text-[22px] font-extrabold">
            <NameTag userId={me.id} badges={false} />
          </div>
          <Badges userId={me.id} size="md" max={12} className="mt-1.5" />
          {me.custom_status && <div className="mt-2 text-[15px]">{me.custom_status}</div>}
          {me.bio && <p className="mt-1.5 text-[14px] whitespace-pre-wrap text-sub">{me.bio}</p>}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              [friends, "Friends"],
              [chats, "Chats"],
              [spaces, "Spaces"],
            ].map(([n, l]) => (
              <div key={l as string} className="rounded-2xl bg-white/[.05] py-2.5">
                <div className="text-lg font-bold tabular-nums">{n}</div>
                <div className="text-[12px] text-sub">{t(String(l))}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Phone Link + Drop — always visible, one tap */}
      <a href="/share" onClick={() => haptic.select()} className="mx-4 mt-4 block overflow-hidden rounded-3xl p-4 active:scale-[0.99]" style={{ background: "linear-gradient(135deg,#312e81,#1e1b4b 55%,#4c1d95)" }}>
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-black/25 text-white ring-1 ring-white/10"><Smartphone className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[20px] font-extrabold text-white">{t("Phone Link & Drop")}</div>
            <div className="truncate text-[13px] text-white/70">{t("Send files between devices · link your phone")}</div>
          </div>
          <ChevronRight className="size-5 shrink-0 text-white/60" />
        </div>
      </a>

      {/* Wump — first-class entry (web OTA, no new IPA/APK) */}
      <button
        type="button"
        onClick={() => {
          haptic.select();
          openBump();
        }}
        className="mx-4 mt-4 block w-[calc(100%-2rem)] overflow-hidden rounded-3xl text-left active:scale-[0.99]"
        style={{ background: "linear-gradient(135deg,#166534,#0b3d24 55%,#14532d)" }}
      >
        <div className="relative p-4">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_90%_10%,rgba(134,239,172,.28),transparent_45%)]" />
          <div className="relative flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-black/25 text-[#86efac] ring-1 ring-white/10"><MapPin className="size-6" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold tracking-[0.12em] text-[#86efac] uppercase">Live</span>
                <span className="size-1.5 rounded-full bg-[#86efac]" />
              </div>
              <div className="text-[20px] font-extrabold text-white">Wump</div>
              <div className="truncate text-[13px] text-white/70">{t("Nearby · friends · realtime DMs")}</div>
            </div>
            <MapPin className="size-5 shrink-0 text-[#86efac]" />
          </div>
        </div>
      </button>

      {/* status segmented control */}
      <div className="mx-4 mt-4 grid grid-cols-4 gap-1 rounded-2xl bg-side p-1">
        {STATUSES.map((s) => (
          <button
            key={s.id}
            onClick={() => {
              haptic.select();
              useApp.setState({ myStatus: s.id });
            }}
            className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2 text-[13px] font-semibold transition", myStatus === s.id ? "bg-white/[.12] text-txt" : "text-sub")}
          >
            <span className={cn("size-2 rounded-full", s.dot)} />
            {t(s.label)}
          </button>
        ))}
      </div>

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side [&>button+button]:border-t [&>button+button]:border-white/[.05]">
        {row(<Users className="size-[18px]" />, "#2aabee", "Friends", () => useApp.setState({ mobileTab: "friends" }), pending > 0 ? <span className="rounded-full bg-dnd px-2 text-xs font-bold text-white">{pending}</span> : undefined)}
        {row(<LayoutDashboard className="size-[18px]" />, "#eb459e", "Studio — videos & music releases", () => useApp.setState({ hub: "studio" }))}
        {row(<Link2 className="size-[18px]" />, "#7963c7", "Pre-save links — unlimited campaigns", () => window.location.assign("/presave/index.html"))}
        {row(<Radio className="size-[18px]" />, "#a78bfa", "Share & Drop — files between devices", () => window.location.assign("/share"))}
        {row(<Tv className="size-[18px]" />, "#9146ff", "Nexus Live — HD & 4K streams", () => openLiveHub())}
        {row(<Megaphone className="size-[18px]" />, "#1d9bf0", "Pulse — Twitter-style posts", () => openPulse())}
        {row(<Radio className="size-[18px]" />, "#ff2bd6", "Nexus Radio — listen & jam together", () => void openRadio())}
        {row(<Headphones className="size-[18px]" />, "#c4a574", "Cutroom — WIP music projects", () => openUntitled())}
        {row(<Gamepad2 className="size-[18px]" />, "#ff2bd6", "Games", () => useApp.setState({ mobileTab: "games" }))}
        {row(<AppWindow className="size-[18px]" />, "#00a8fc", "Apps — image studio & docs", () => useApp.setState({ mobileTab: "apps", hub: "apps", appsTool: null }))}
        {panelOn && row(<Disc3 className="size-[18px]" />, "#e4a15a", "Panel — music distribution", () => openDistributionHub())}
        {row(<Globe className="size-[18px]" />, "#60a5fa", "Browser — Google search", () => openBrowser())}
        {!isNativeApp() &&
          row(<Download className="size-[18px]" />, "#5865f2", "Download Nexus iOS app (IPA)", () => {
            void fetchLatestIpa("nexus").then((hit) => {
              window.open(hit?.url || NEXUS_IPA_RELEASES_URL, "_blank", "noopener,noreferrer");
            });
          })}
        {!isBrowserApp() &&
          row(<Download className="size-[18px]" />, "#2563eb", "Download Browser iOS app (IPA)", () => {
            window.open(browserIpaReleasesUrl(), "_blank", "noopener,noreferrer");
          })}
        {row(<MapPin className="size-[18px]" />, "#7c3aed", "Wump — map, places, music & friends", () => openBump())}
        {!isBumpApp() &&
          row(<Download className="size-[18px]" />, "#7c3aed", "Download Wump iOS app (IPA)", () => {
            window.open(bumpIpaReleasesUrl(), "_blank", "noopener,noreferrer");
          })}
        {!isDistroApp() &&
          row(<Download className="size-[18px]" />, "#27272a", "Download Distro iOS app (IPA)", () => {
            void fetchLatestIpa("distro").then((hit) => {
              window.open(hit?.url || ipaReleasesUrl("distro"), "_blank", "noopener,noreferrer");
            });
          })}
        {!isUntitledApp() &&
          row(<Download className="size-[18px]" />, "#c4a574", "Download Untitled iOS app (IPA)", () => {
            void fetchLatestIpa("untitled").then((hit) => {
              window.open(hit?.url || ipaReleasesUrl("untitled"), "_blank", "noopener,noreferrer");
            });
          })}
        {row(<Vault className="size-[18px]" />, "#5865f2", "My Vault — private files & share links", () => {
          useStudio.setState({ section: "vault", releaseId: null });
          useApp.setState({ hub: "studio" });
        })}
        {row(<Crown className="size-[18px]" />, "#f0b232", "Nexus Premium", () => openModal("premium"), <Zap className="size-4 text-[#f0b232]" />)}
      </div>

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side">
        {row(<Settings className="size-[18px]" />, "#4e5058", "Settings", () => openModal("settings"), <span className="mr-1 text-sm text-sub">{t("All settings")}</span>)}
      </div>

      {(() => {
        const c = profileCompleteness({
          avatarUrl: me.avatar_url, bannerUrl: me.banner_url, bio: me.bio,
          customStatus: me.custom_status, links: me.links, profileSong: me.profile_song,
          decoration: me.avatar_decoration, nameStyle: me.name_style,
        });
        return (
          <button onClick={() => openModal("settings", "account")} className="mx-4 mt-4 block w-[calc(100%-2rem)] rounded-2xl bg-side p-4 text-left active:bg-white/[.06]">
            <span className="flex items-center justify-between text-sm font-semibold">
              <span>Profile {c.percent}% complete</span>
              <span className="text-accent">Edit</span>
            </span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full rounded-full bg-accent" style={{ width: `${c.percent}%` }} />
            </span>
            {c.missing.length > 0 && <span className="mt-2 block truncate text-xs text-sub">Add: {c.missing.join(" · ")}</span>}
          </button>
        );
      })()}

      {(() => {
        const s = readActivityStreak();
        const now = streakNow(s, dayKey(new Date()));
        if (!now && !s.longest) return null;
        return (
          <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl bg-side p-4">
            <span className="grid size-9 place-items-center rounded-xl bg-[#f97316]/15 text-[#fb923c]"><Flame className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{now > 0 ? `${now}-day streak` : "Streak paused"}</span>
              <span className="block truncate text-xs text-sub">Open Nexus daily to keep it going · best {s.longest} {s.longest === 1 ? "day" : "days"}</span>
            </span>
          </div>
        );
      })()}

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side [&>button+button]:border-t [&>button+button]:border-white/[.05]">
        {row(<UserPen className="size-[18px]" />, "#5865f2", "Edit profile", () => openModal("settings", "account"))}
        {row(<Shield className="size-[18px]" />, "#10b981", "Nexus Guard — link shield & 24/7 watch", () => window.location.assign("/guard"), <span className="mr-1 text-sm text-sub">{t("Protect")}</span>)}
        {row(<Shield className="size-[18px]" />, "#fb7185", "Video converter — MOV and HEVC to MP4", () => window.location.assign("/convert"), <span className="mr-1 text-sm text-sub">{t("Convert")}</span>)}
        {row(<Shield className="size-[18px]" />, "#23a55a", "Security & 2FA", () => openModal("settings", "account"), <span className="mr-1 text-sm text-sub">{t("Authy · Flipper")}</span>)}
        {row(<Sparkles className="size-[18px]" />, "#eb459e", "Avatar & decorations", () => openModal("settings", "account"))}
        {row(<Palette className="size-[18px]" />, "#9b59b6", "Themes & appearance", () => openModal("settings", "appearance"))}
      </div>

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side p-2">
        <MenuMusic />
      </div>

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side [&>button+button]:border-t [&>button+button]:border-white/[.05]">
        {row(<Mic className="size-[18px]" />, "#23a55a", "Voice & video", () => openModal("settings", "voice"))}
        {row(<Bell className="size-[18px]" />, "#f23f43", "Notifications", () => openModal("settings", "notifications"))}
        {row(
          fxOn ? <Volume2 className="size-[18px]" /> : <VolumeX className="size-[18px]" />,
          "#5865f2",
          fxOn ? "FX sounds on" : "FX sounds off",
          () => {
            haptic.select();
            setAppearance({ fxSoundsChoice: !fxOn });
            setPref("buttonFx", !fxOn);
          },
          (
            <span className={cn("relative mr-1 h-[30px] w-[50px] rounded-full transition", fxOn ? "bg-ok" : "bg-white/15")}>
              <span className={cn("absolute top-[2px] size-[26px] rounded-full bg-white shadow transition-all", fxOn ? "left-[22px]" : "left-[2px]")} />
            </span>
          ),
        )}
        {row(
          <Gauge className="size-[18px]" />,
          "#0ea5e9",
          saverOn ? "Data Saver on" : "Data Saver off",
          () => {
            haptic.select();
            setAppearance({ dataSaverChoice: !saverOn });
          },
          (
            <span className="mr-1 flex items-center gap-2">
              <span className="text-[13px] text-sub">{formatBytes(usage.todayBytes)} today</span>
              <span className={cn("relative h-[30px] w-[50px] rounded-full transition", saverOn ? "bg-ok" : "bg-white/15")}>
                <span className={cn("absolute top-[2px] size-[26px] rounded-full bg-white shadow transition-all", saverOn ? "left-[22px]" : "left-[2px]")} />
              </span>
            </span>
          ),
        )}
        {row(<Moon className="size-[18px]" />, "#f0a020", "Do Not Disturb", () => useApp.setState({ myStatus: myStatus === "dnd" ? "online" : "dnd" }), (
          <span className={cn("relative mr-1 h-[30px] w-[50px] rounded-full transition", myStatus === "dnd" ? "bg-ok" : "bg-white/15")}>
            <span className={cn("absolute top-[2px] size-[26px] rounded-full bg-white shadow transition-all", myStatus === "dnd" ? "left-[22px]" : "left-[2px]")} />
          </span>
        ))}
      </div>

      {vipPlus && (
        <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side [&>button+button]:border-t [&>button+button]:border-white/[.05]">
          {row(<Crown className="size-[18px]" />, "#eb459e", "Staff Desk — VIP & staff perks", () => openStaffDesk())}
          {staff && row(<Shield className="size-[18px]" />, "#ed4245", "Admin Panel", () => openModal("settings", "admin"))}
        </div>
      )}

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side [&>a+a]:border-t [&>a+a]:border-white/[.05]">
        <a href="/iphone" className="flex w-full items-center px-4 py-3.5 text-[16px] font-semibold active:bg-white/[.06]">
          {t("iPhone tools")}
        </a>
        <a href="/locator" className="flex w-full items-center px-4 py-3.5 text-[16px] font-semibold active:bg-white/[.06]">
          {t("Locator")}
        </a>
        <a href="/share" className="flex w-full items-center px-4 py-3.5 text-[16px] font-semibold active:bg-white/[.06]">
          {t("Share & Link (Drop)")}
        </a>
        <a href="/phone" className="flex w-full items-center px-4 py-3.5 text-[16px] font-semibold active:bg-white/[.06]">
          {t("Phone Link")}
        </a>
      </div>

      <div className="mx-4 mt-4 overflow-hidden rounded-2xl bg-side">
        <button
          onClick={async () => {
            await leaveCall();
            await supabase.auth.signOut({ scope: "local" });
          }}
          className="flex w-full items-center justify-center gap-2 py-3.5 text-[16px] font-semibold text-[#ff6b6b] active:bg-white/[.06]"
        >
          <LogOut className="size-[18px]" /> {t("Log out")}
        </button>
      </div>

      <div className="mx-4 mt-4 mb-10">
        <NexusShareFooter />
      </div>
    </div>
  );
}
