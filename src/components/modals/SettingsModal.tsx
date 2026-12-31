"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Accessibility, Bell, Camera, ChevronLeft, ChevronRight, Construction, Crown, Database, Disc3, Keyboard, Languages, Link2, Lock, MapPin, MonitorSmartphone, ShieldCheck, LogOut, Mic, Palette, Shield, Smile, Sparkles, Upload, User, Wifi, X } from "lucide-react";
import { searchSettings } from "@/lib/settingsSearch";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { LIVE_STYLES, TYPING_STYLES, setChatFx, useChatFx } from "@/lib/chatFx";
import { LiveText, TypingAnim } from "@/components/chat/TypingBubbles";
import { useApp, closeModal, openModal, toast } from "@/store/app";
import { detectPush, disablePush, enablePush, getPushDiagnostics, sendTestNotification, usePush, type PushDiagnostics } from "@/lib/push";
import { isNativeApp } from "@/lib/useMobile";
import { useDistributionPanelEnabled } from "@/lib/distributionPanel";
import { useStaffSurfacesHidden } from "@/lib/useDemoGate";
import { UNDO_DELAY_KEY, readUndoDelay } from "@/lib/pendingSends";
import { UNDO_SEND_DELAYS, sanitizeUndoDelay } from "@/lib/undoSend";
import { openMicrophone, micFailure, preferredMicDevice, type MicDevice } from "@/lib/microphone";
import { useAudioInputs } from "@/lib/useAudioInputs";
import { describeInput, formatTrackInfo, lastGoodMicId } from "@/lib/inputDetect";
import { CAMERA_QUALITY_OPTIONS, effectiveCameraQuality, pickCameraQuality, useCall, leaveCall, micConstraints, setMicProfile, setVocalPreset, setVoiceFxModel, updateSettings, type NoiseMode, type ScreenQuality, type VoiceQuality } from "@/lib/call";
import { VOICE_FX_MODELS } from "@/lib/voiceFxModels";
import { MIC_PROFILES, VOCAL_PRESETS, canUseVocalPreset, detectMicProfile, effectiveMicProfile, micProfileLabel, resolveVocalChain, type MicProfileChoice } from "@/lib/vocalPresets";
import { buildVocalTail, type BuiltVocalTail } from "@/lib/voiceChain";
import { ensureVoiceFxWorklet } from "@/lib/voiceChanger";
import { lazyHub } from "@/components/ui/lazyHub";
import ErrorBoundary from "@/components/ErrorBoundary";
import { updateMyProfile, uploadAvatar } from "@/lib/data";
import { bannerBackground, normalizeHex } from "@/lib/profileLook";
import ColorPick from "@/components/ui/ColorPick";
import { DECORATIONS, roleRank } from "@/lib/theme";
import LanguagePicker from "@/components/LanguagePicker";
import { useT } from "@/lib/i18n/store";
import { ArtistAlertsBlock, DeleteAccountBlock, MyDataBlock, NotificationPrefsBlock } from "./ExtraSettings";
import ProfileExtras from "./ProfileExtras";
import ProfileBackground from "@/components/profile/ProfileBackground";
import NameTag from "@/components/ui/NameTag";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { H, Label, Select, Slider, Toggle } from "./settingsUi";
import NetworkSection from "./NetworkSection";
import { AccessibilitySection, AdvancedSection, ChatPrefsBlock, ConnectionsSection, PrivacySection, UsernamesField } from "./MoreSettings";
import TwoFactorSection from "./TwoFactorSection";
const AvatarStudio = lazyHub(() => import("@/components/vavatar/AvatarStudio"));
const DevelopmentModePanel = lazyHub(() => import("@/components/admin/DevelopmentModePanel"));
const AppearanceSection = lazyHub(() => import("./AppearanceSection"));
const NameStyleSection = lazyHub(() => import("./NameStyleSection"));
const AdminPanel = lazyHub(() => import("./AdminPanel"));
const EmojiManager = lazyHub(() => import("@/components/space/EmojiManager"));

type Section = "account" | "connections" | "emojis" | "privacy" | "network" | "language" | "appearance" | "accessibility" | "chat" | "voice" | "vavatar" | "notifications" | "advanced" | "admin" | "devmode";
const ALL: Section[] = ["account", "connections", "emojis", "privacy", "network", "language", "appearance", "accessibility", "chat", "voice", "vavatar", "notifications", "advanced", "admin", "devmode"];
const SECTION_LABEL: Record<Section, string> = {
  account: "My Account",
  connections: "Connections",
  emojis: "Custom emojis",
  privacy: "Privacy & Safety",
  network: "Network & Ad blocking",
  language: "Language",
  appearance: "Appearance & fonts",
  accessibility: "Accessibility",
  chat: "Chat & Typing",
  voice: "Voice & Video",
  vavatar: "V-Avatar",
  notifications: "Notifications",
  advanced: "Data & Advanced",
  admin: "Admin Panel",
  devmode: "Dev / updating",
};

const MOBILE_GROUPS: { title: string; items: [Section, string, React.ReactNode, string][] }[] = [
  {
    title: "Your account",
    items: [
      ["account", "My Account", <User key="a" className="size-[18px]" />, "#5865f2"],
      ["connections", "Connections", <Link2 key="c" className="size-[18px]" />, "#1DB954"],
      ["privacy", "Privacy & Safety", <ShieldCheck key="p" className="size-[18px]" />, "#23a55a"],
      ["network", "Network & Ad blocking", <Wifi key="n" className="size-[18px]" />, "#00a8fc"],
    ],
  },
  {
    title: "App",
    items: [
      ["language", "Language", <Languages key="la" className="size-[18px]" />, "#5eead4"],
      ["appearance", "Appearance & fonts", <Palette key="ap" className="size-[18px]" />, "#9b59b6"],
      ["accessibility", "Accessibility", <Accessibility key="ac" className="size-[18px]" />, "#f0b232"],
      ["chat", "Chat & Typing", <Keyboard key="ch" className="size-[18px]" />, "#eb459e"],
      ["emojis", "Custom emojis", <Smile key="em" className="size-[18px]" />, "#f0b232"],
      ["voice", "Voice & Video", <Mic key="v" className="size-[18px]" />, "#23a55a"],
      ["vavatar", "V-Avatar", <Sparkles key="va" className="size-[18px]" />, "#ff73fa"],
      ["notifications", "Notifications & release alerts", <Bell key="no" className="size-[18px]" />, "#f23f43"],
      ["advanced", "Data & Advanced", <Database key="d" className="size-[18px]" />, "#4e5058"],
    ],
  },
];

/** phone settings home: every page in an iOS-style list */
function SettingsSearch({ onPick }: { onPick: (s: Section) => void }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const hits = searchSettings(query);
  return (
    <div className="mb-3">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("Search settings")}
        aria-label={t("Search settings")}
        className="h-11 w-full rounded-xl bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60"
      />
      {query.trim() && (
        <div className="mt-2 overflow-hidden rounded-lg bg-side ring-1 ring-white/5">
          {hits.length === 0 ? (
            <p className="px-3 py-2 text-sm text-sub">{t("No settings match")}</p>
          ) : (
            hits.map((hit) => (
              <button
                key={`${hit.section}:${hit.title}`}
                type="button"
                onClick={() => {
                  if (ALL.includes(hit.section as Section)) onPick(hit.section as Section);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <span>{t(hit.title)}</span>
                <span className="text-xs text-sub">{t(SECTION_LABEL[hit.section as Section] ?? hit.section)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function MobileSettingsHome({ isStaff, isAdmin, onPick }: { isStaff: boolean; isAdmin: boolean; onPick: (s: Section) => void }) {
  const t = useT();
  const panelOn = useDistributionPanelEnabled();
  const groups = isStaff
    ? [...MOBILE_GROUPS, { title: "Staff", items: [["admin", "Admin Panel", <Shield key="ad" className="size-[18px]" />, "#ed4245"], ...(isAdmin ? [["devmode", "Dev / updating", <Construction key="dv" className="size-[18px]" />, "#f0a020"]] : [])] as [Section, string, React.ReactNode, string][] }]
    : MOBILE_GROUPS;
  return (
    <div className="pb-safe-4 sm:hidden">
      <div className="sticky top-0 z-10 flex items-center gap-2 bg-chat/95 px-4 pt-safe-3 pb-2 backdrop-blur">
        <h1 className="flex-1 text-[28px] font-bold tracking-tight">{t("Settings")}</h1>
        <button onClick={closeModal} className="grid size-9 place-items-center rounded-full bg-hover text-sub" aria-label="Close settings">
          <X className="size-5" />
        </button>
      </div>
      <div className="mt-2 px-4">
        <SettingsSearch onPick={onPick} />
        <div className="rounded-2xl bg-side p-3">
          <LanguagePicker />
        </div>
      </div>
      {groups.map((g) => (
        <div key={g.title} className="mt-3 px-4">
          <div className="mb-1.5 px-1 text-xs font-bold tracking-wide text-sub uppercase">{t(g.title)}</div>
          <div className="overflow-hidden rounded-2xl bg-side">
            {g.items.map(([id, label, icon, color], i) => (
              <button key={id} onClick={() => onPick(id)} className={cn("flex min-h-[52px] w-full items-center gap-3 px-3.5 text-left active:bg-white/[.06]", i > 0 && "border-t border-white/[.05]")}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: color }}>
                  {icon}
                </span>
                <span className="min-w-0 flex-1 truncate text-[16px]">{t(label)}</span>
                <ChevronRight className="size-4 text-sub" />
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="mt-4 px-4 space-y-2">
        <a href="/locator" className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-side px-3.5 text-left font-semibold active:bg-white/[.06]">
          <MapPin className="size-5" /> {t("Locator")}
        </a>
        <a href="/phone" className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-side px-3.5 text-left font-semibold active:bg-white/[.06]">
          <MonitorSmartphone className="size-5" /> {t("Phone Link")}
        </a>
        {panelOn && (
          <a href="/panel" className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-side px-3.5 text-left font-semibold active:bg-white/[.06]">
            <Disc3 className="size-5" /> {t("Panel")}
          </a>
        )}
        <button onClick={() => openModal("premium")} className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-side px-3.5 text-left font-semibold text-[#f0b232] active:bg-white/[.06]">
          <Crown className="size-5" /> {t("Nexus Premium")}
        </button>
      </div>
      <div className="mt-4 px-4">
        <button
          onClick={async () => {
            closeModal();
            await leaveCall();
            await supabase.auth.signOut({ scope: "local" });
          }}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-side font-semibold text-[#ff6b6b] active:bg-white/[.06]"
        >
          <LogOut className="size-[18px]" /> {t("Log out")}
        </button>
      </div>
    </div>
  );
}

export default function SettingsModal({ initial }: { initial: string | null }) {
  const panelOn = useDistributionPanelEnabled();
  const [section, setSection] = useState<Section>(() => {
    const base = (initial ?? "account").split(":")[0];
    return ALL.includes(base as Section) ? (base as Section) : "account";
  });
  // phones: a list of every settings page first (openModal("settings") or "home"), then the page
  const [home, setHome] = useState(() => !initial || initial === "home");
  const go = (s: Section) => {
    setSection(s);
    setHome(false);
  };
  const focusUser = initial?.startsWith("admin:") ? initial.slice(6) : null;
  // Demo-account safety (1.106.0): the published review/demo account
  // never sees staff surfaces, whatever role its profile carries.
  const demoHidden = useStaffSurfacesHidden();
  const isStaff = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 2) && !demoHidden;
  const isAdmin = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 3) && !demoHidden;
  const t = useT();

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closeModal();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const nav = (id: Section, label: string, icon: React.ReactNode) => (
    <button
      onClick={() => setSection(id)}
      className={cn("flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition", section === id ? "bg-active text-white" : "text-sub hover:bg-hover hover:text-txt")}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex animate-fade bg-chat">
      <aside className="hidden w-[260px] shrink-0 justify-end bg-side py-14 pr-2 sm:flex">
        <div className="w-[200px] space-y-0.5 text-[15px]">
          <SettingsSearch onPick={setSection} />
          <p className="px-2.5 pb-1 text-xs font-bold tracking-wide text-sub uppercase">{t("User Settings")}</p>
          {nav("account", t("My Account"), <User className="size-4" />)}
          {nav("connections", t("Connections"), <Link2 className="size-4" />)}
          {nav("privacy", t("Privacy & Safety"), <ShieldCheck className="size-4" />)}
          {nav("network", t("Network & Ad blocking"), <Wifi className="size-4" />)}
          <p className="px-2.5 pt-4 pb-1 text-xs font-bold tracking-wide text-sub uppercase">{t("App Settings")}</p>
          {nav("language", t("Language"), <Languages className="size-4" />)}
          {nav("appearance", t("Appearance & fonts"), <Palette className="size-4" />)}
          {nav("accessibility", t("Accessibility"), <Accessibility className="size-4" />)}
          {nav("chat", t("Chat & Typing"), <Keyboard className="size-4" />)}
          {nav("emojis", t("Custom emojis"), <Smile className="size-4" />)}
          {nav("voice", t("Voice & Video"), <Mic className="size-4" />)}
          {nav("vavatar", t("V-Avatar"), <Sparkles className="size-4" />)}
          {nav("notifications", t("Notifications"), <Bell className="size-4" />)}
          {nav("advanced", t("Data & Advanced"), <Database className="size-4" />)}
          <a href="/locator" className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sub transition hover:bg-hover hover:text-txt">
            <MapPin className="size-4" /> {t("Locator")}
          </a>
          <a href="/phone" className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sub transition hover:bg-hover hover:text-txt">
            <MonitorSmartphone className="size-4" /> {t("Phone Link")}
          </a>
          {panelOn && (
            <a href="/panel" className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sub transition hover:bg-hover hover:text-txt">
              <Disc3 className="size-4" /> {t("Panel")}
            </a>
          )}
          <button onClick={() => openModal("premium")} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-semibold text-[#f0b232] transition hover:bg-hover">
            <Crown className="size-4" />
            {t("Nexus Premium")}
          </button>
          {isStaff && (
            <>
              <p className="px-2.5 pt-4 pb-1 text-xs font-bold tracking-wide text-sub uppercase">{t("Staff")}</p>
              {nav("admin", t("Admin Panel"), <Shield className="size-4 text-dnd" />)}
              {isAdmin && (
                <a href="/admin" className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sub transition hover:bg-hover hover:text-txt">
                  <Shield className="size-4 text-dnd" /> {t("Admin desk")}
                </a>
              )}
              {isAdmin && nav("devmode", t("Dev / updating"), <Construction className="size-4 text-amber-400" />)}
            </>
          )}
          <div className="my-2 h-px bg-line" />
          <button
            onClick={async () => {
              closeModal();
              await leaveCall();
              await supabase.auth.signOut({ scope: "local" });
            }}
            className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-dnd hover:bg-hover"
          >
            {t("Log Out")} <LogOut className="size-4" />
          </button>
        </div>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto">
        {home && <MobileSettingsHome isStaff={isStaff} isAdmin={isAdmin} onPick={go} />}
        <div className={cn("no-scrollbar sticky top-0 z-10 items-center gap-2 overflow-x-auto border-b border-line bg-chat/95 p-3 pt-safe-3 backdrop-blur sm:hidden", home ? "hidden" : "flex")}>
          <button onClick={() => setHome(true)} className="flex h-8 shrink-0 items-center gap-0.5 rounded-full bg-hover pr-3 pl-1.5 text-sm font-semibold" aria-label={t("All settings")}>
            <ChevronLeft className="size-4" /> {t("Settings")}
          </button>
          <button onClick={closeModal} className="grid size-8 shrink-0 place-items-center rounded-full bg-hover text-sub" aria-label="Close settings">
            <X className="size-4" />
          </button>
          {ALL.filter((x) => (x !== "admin" || isStaff) && (x !== "devmode" || isAdmin)).map((s) => (
            <button key={s} onClick={() => setSection(s)} className={cn("shrink-0 rounded-md px-3 py-1 text-sm capitalize", section === s ? "bg-active" : "text-sub")}>
              {t(SECTION_LABEL[s])}
            </button>
          ))}
        </div>
        <div className={cn("px-4 py-6 pb-safe-2 sm:block sm:px-10 sm:py-14", home && "hidden", section === "vavatar" ? "max-w-[1040px]" : "max-w-[740px]")}>
          {/* 1.58.0: per-section boundary — one broken section shows a
              retry card instead of taking Settings (and the app) down;
              switching section revives it via resetKey. */}
          <ErrorBoundary label={`Settings · ${SECTION_LABEL[section]}`} resetKey={section}>
          {section === "account" && (
            <>
              <AccountSection />
              <div className="mt-8">
                <H>About & legal</H>
                <div className="flex flex-wrap gap-2 text-sm">
                  <a href="/guidelines" target="_blank" rel="noreferrer" className="rounded-full bg-hover px-4 py-2 font-semibold hover:bg-white/15">
                    Terms & Community Guidelines
                  </a>
                  <a href="/privacy" target="_blank" rel="noreferrer" className="rounded-full bg-hover px-4 py-2 font-semibold hover:bg-white/15">
                    Privacy Policy
                  </a>
                  <a href="/contact" target="_blank" rel="noreferrer" className="rounded-full bg-hover px-4 py-2 font-semibold hover:bg-white/15">
                    Contact support
                  </a>
                </div>
                <p className="mt-2 text-xs text-sub">
                  Support: <span className="font-mono">owner@qyopy.hu</span> · Nexus web {NEXUS_RELEASE.version}
                </p>
              </div>
              <MyDataBlock />
              <DeleteAccountBlock />
            </>
          )}
          {section === "language" && (
            <>
              <H>{t("Change language")}</H>
              <p className="-mt-3 mb-5 text-sm text-sub">{t("English and Hungarian are written in. Every other language is translated by AI the first time you choose it, then kept on this device. The same choice is used in every app, including the assistant.")}</p>
              <div className="rounded-xl bg-white/5 p-3">
                <LanguagePicker />
              </div>
            </>
          )}
          {section === "appearance" && (
            <>
              <div className="mb-5 rounded-xl bg-white/5 p-3">
                <LanguagePicker />
              </div>
              <AppearanceSection />
            </>
          )}
          {section === "admin" && isStaff && <AdminPanel focusUser={focusUser} />}
          {section === "devmode" && isAdmin && (
            <>
              <H>{t("Development / updating mode")}</H>
              <p className="-mt-3 mb-5 text-sm text-sub">Admins only. Toggle this on while Nexus is updating — members see “we&apos;ll be back soon.”</p>
              <DevelopmentModePanel variant="settings" />
            </>
          )}
          {section === "chat" && <ChatSection />}
          {section === "emojis" && (
            <>
              <h2 className="mb-4 text-xl font-bold">{t("Custom emojis")}</h2>
              <EmojiManager spaceId={null} canEdit />
              <p className="mt-4 text-[12px] text-sub">Server owners and admins can add server emojis in Server hub → Emojis. Type :name: in any chat or pick them from the emoji picker.</p>
            </>
          )}
          {section === "voice" && <VoiceSection />}
          {section === "vavatar" && (
            <>
              <H>V-Avatar</H>
              <p className="-mt-3 mb-5 text-sm text-sub">Build your anime self. In a call, tap ✨ to show it instead of your camera — it copies your head, eyes and mouth live.</p>
              <AvatarStudio />
            </>
          )}
          {section === "notifications" && <NotificationSection />}
          {section === "connections" && <ConnectionsSection />}
          {section === "privacy" && <PrivacySection />}
          {section === "network" && <NetworkSection />}
          {section === "accessibility" && <AccessibilitySection />}
          {section === "advanced" && <AdvancedSection />}
          </ErrorBoundary>
        </div>
      </div>
      <div className="absolute top-14 right-10 hidden flex-col items-center gap-1 sm:flex">
        <button onClick={closeModal} className="grid size-9 place-items-center rounded-full border-2 border-sub text-sub hover:border-txt hover:text-txt" aria-label="Close settings">
          <X className="size-5" />
        </button>
        <span className="text-xs font-semibold text-sub">ESC</span>
      </div>
    </div>
  );
}

const COLORS = ["#5865F2", "#2AABEE", "#3BA55D", "#FAA61A", "#ED4245", "#EB459E", "#9B59B6", "#1ABC9C", "#E67E22", "#607D8B"];

const BANNERS = [
  "",
  "linear-gradient(135deg,#14532d,#e63946 55%,#f4c542)",
  "linear-gradient(135deg,#2aabee,#5865f2)",
  "linear-gradient(135deg,#eb459e,#ff8a5b)",
  "linear-gradient(135deg,#0f2027,#2c5364)",
  "linear-gradient(135deg,#7f00ff,#e100ff)",
  "linear-gradient(135deg,#f0b232,#ed4245)",
  "linear-gradient(135deg,#11998e,#38ef7d)",
  "linear-gradient(135deg,#000000,#434343)",
];

function AccountSection() {
  const t = useT();
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [name, setName] = useState(me?.display_name ?? "");
  const [status, setStatus] = useState(me?.custom_status ?? "");
  const [clearAfter, setClearAfter] = useState("keep");
  const [bio, setBio] = useState(me?.bio ?? "");
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  if (!me) return null;
  const dirty = name !== me.display_name || status !== (me.custom_status ?? "") || bio !== (me.bio ?? "") || clearAfter !== "keep";
  const untilFor = (v: string): string | null | undefined => {
    if (v === "keep") return undefined;
    if (v === "never") return null;
    const d = new Date();
    if (v === "today") d.setHours(23, 59, 0, 0);
    else if (v === "week") d.setDate(d.getDate() + 7);
    else d.setMinutes(d.getMinutes() + Number(v));
    return d.toISOString();
  };
  const animated = !!me.avatar_url && /\.(gif|webp|apng)(\?|$)/i.test(me.avatar_url);

  return (
    <>
      <H>My Account</H>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("nexus-whats-new"))}
        className="mb-4 w-full rounded-xl bg-rail px-4 py-3 text-left text-sm font-semibold hover:bg-hover"
      >
        {t("What's new in Nexus 1.18")}
      </button>
      <div className="overflow-hidden rounded-xl bg-rail">
        <ProfileBackground url={me.banner_url} color={me.banner_color} fallback={me.avatar_color} className="h-28" />
        <div className="flex flex-wrap items-end gap-4 px-4 pb-4">
          <div className="-mt-12">
            <Avatar userId={me.id} size={96} className="rounded-full ring-[6px] ring-rail" />
          </div>
          <div className="min-w-0 flex-1 basis-40 pb-1">
            <div className="truncate text-xl font-bold">
              <NameTag userId={me.id} badgeSize="md" />
            </div>
            <div className="text-sm text-sub">
              @{me.username}
              {me.member_no != null && <span className="ml-2 rounded bg-black/30 px-1.5 py-0.5 font-mono text-xs">UID #{me.member_no}</span>}
            </div>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/apng"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 1024 * 1024 * 1024) return alert("Avatars can be up to 1 GB.");
              setUploading(true);
              await uploadAvatar(f);
              setUploading(false);
            }}
          />
          <button onClick={() => file.current?.click()} disabled={uploading} className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-50 sm:w-auto">
            <Upload className="size-4" /> {uploading ? t("Uploading…") : t("Change avatar")}
          </button>
        </div>
        <div className="space-y-6 bg-side p-4">
          <p className="-mt-1 text-xs text-sub">
            Animated avatars supported — upload a <b className="text-txt">GIF</b> or animated <b className="text-txt">WebP</b> (up to 10 MB).
            {animated && <span className="ml-1 rounded bg-accent/20 px-1.5 py-0.5 font-semibold text-accent">Animated ✓</span>}
          </p>
          <UsernamesField />
          <div>
            <Label>Display name</Label>
            <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} className="w-full rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60" />
          </div>
          <div>
            <Label>Custom status</Label>
            <div className="flex gap-2">
              <input value={status} maxLength={80} onChange={(e) => setStatus(e.target.value)} placeholder="🎧 cooking beats" className="min-w-0 flex-1 rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60" />
              <select value={clearAfter} onChange={(e) => setClearAfter(e.target.value)} className="rounded-md bg-rail px-2 py-2 text-sm outline-none" aria-label="Clear status after">
                <option value="keep">{me.status_until ? `${t("Clears")} ${new Date(me.status_until).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : t("Don't clear")}</option>
                <option value="30">{t("Clear in 30 min")}</option>
                <option value="60">{t("Clear in 1 hour")}</option>
                <option value="240">{t("Clear in 4 hours")}</option>
                <option value="today">{t("Clear tonight")}</option>
                <option value="week">{t("Clear in a week")}</option>
                {me.status_until && <option value="never">{t("Don't clear")}</option>}
              </select>
            </div>
            {/* Status presets (v1.66.0): one tap, auto-expire built in. */}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(
                [
                  ["📞 In a call", 30],
                  ["🎧 Listening", 60],
                  ["🔕 Do not disturb", 240],
                  ["🎯 Focus", 120],
                ] as [string, number][]
              ).map(([label, mins]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setStatus(label);
                    void updateMyProfile({ custom_status: label, status_until: new Date(Date.now() + mins * 60_000).toISOString() });
                    toast(`Status set — clears in ${mins >= 60 ? `${mins / 60} h` : `${mins} min`}`, "success");
                  }}
                  className="rounded-full bg-rail px-2.5 py-1 text-xs font-semibold text-sub transition hover:text-txt"
                >
                  {label} · {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                </button>
              ))}
              {me.custom_status && (
                <button
                  type="button"
                  onClick={() => {
                    setStatus("");
                    void updateMyProfile({ custom_status: null, status_until: null });
                  }}
                  className="rounded-full bg-rail px-2.5 py-1 text-xs font-semibold text-sub transition hover:text-txt"
                >
                  Clear status
                </button>
              )}
            </div>
          </div>
          <div>
            <Label>About me</Label>
            <textarea value={bio} maxLength={190} rows={3} onChange={(e) => setBio(e.target.value)} placeholder="Tell people about yourself" className="w-full resize-none rounded-md bg-rail px-3 py-2 outline-none focus:ring-2 focus:ring-accent/60" />
            <div className="text-right text-xs text-faint">{bio.length}/190</div>
          </div>
          <div className="flex justify-end">
            <button
              disabled={!dirty || !name.trim()}
              onClick={() => {
                void (async () => {
                  // word-filter coverage for display name / status / bio — same
                  // list and whole-word rule as the message filter
                  const { loadBlockedWords, findBlockedWordInFields, BLOCKED_WORD_MESSAGE } = await import("@/lib/contentFilter");
                  const hit = findBlockedWordInFields(
                    [
                      { field: "Display name", text: name },
                      { field: "Status", text: status },
                      { field: "Bio", text: bio },
                    ],
                    await loadBlockedWords(),
                  );
                  if (hit) return toast(`${hit.field}: ${BLOCKED_WORD_MESSAGE}`, "error");
                  const until = untilFor(clearAfter);
                  void updateMyProfile({ display_name: name.trim(), custom_status: status.trim() || null, bio: bio.trim() || null, ...(until !== undefined || !status.trim() ? { status_until: status.trim() ? (until ?? null) : null } : {}) });
                  setClearAfter("keep");
                })();
              }}
              className="rounded-md bg-ok px-4 py-2 text-sm font-semibold text-white hover:bg-ok/85 disabled:opacity-40"
            >
              {t("Save Changes")}
            </button>
          </div>

          <div>
            <Label>Profile style ✨</Label>
            <p className="-mt-1 mb-3 text-xs text-sub">
              Background (color, gradient, GIF or MP4 up to 15 seconds), avatar decoration and colored / font / animated
              username — previewed live on your card above.
            </p>
            <ProfileExtras />
          </div>

          <div>
            <Label>Account security</Label>
            <TwoFactorSection />
          </div>

          <div>
            <Label>Avatar decoration</Label>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {DECORATIONS.map((d) => {
                const active = (me.avatar_decoration ?? "") === d.id;
                return (
                  <button
                    key={d.id || "none"}
                    onClick={() => void updateMyProfile({ avatar_decoration: d.id || null })}
                    className={cn("flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition", active ? "border-accent bg-accent/10" : "border-line hover:border-sub")}
                  >
                    <Avatar userId={me.id} size={48} decoration={d.id} />
                    <span className="text-xs">{d.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <NameStyleSection />

          <div>
            <Label>Banner color</Label>
            <div className="flex flex-wrap gap-2">
              {BANNERS.map((b) => (
                <button
                  key={b || "default"}
                  onClick={() => void updateMyProfile({ banner_color: b || null })}
                  className={cn("h-9 w-16 rounded-lg transition hover:scale-105", (me.banner_color ?? "") === b && "ring-2 ring-white ring-offset-2 ring-offset-side")}
                  style={{ background: bannerBackground(b || me.avatar_color, me.avatar_color) }}
                  aria-label={b || "Default banner"}
                />
              ))}
              <ColorPick value={normalizeHex(me.banner_color) ?? "#5865f2"} onCommit={(hex) => void updateMyProfile({ banner_color: hex })} />
            </div>
          </div>

          <div>
            <Label>Avatar color (when no image)</Label>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => void updateMyProfile({ avatar_color: c })}
                  className={cn("size-9 rounded-full transition hover:scale-110", me.avatar_color.toLowerCase() === c.toLowerCase() && "ring-2 ring-white ring-offset-2 ring-offset-side")}
                  style={{ background: c }}
                  aria-label={c}
                />
              ))}
              {me.avatar_url && (
                <button onClick={() => void updateMyProfile({ avatar_url: null })} className="rounded-md px-3 text-sm text-dnd hover:underline">
                  {t("Remove avatar image")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function useDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const reload = useCallback(() => {
    void navigator.mediaDevices?.enumerateDevices().then(setDevices).catch(() => {});
  }, []);
  useEffect(() => {
    reload();
    navigator.mediaDevices?.addEventListener("devicechange", reload);
    return () => navigator.mediaDevices?.removeEventListener("devicechange", reload);
  }, [reload]);
  return [devices, reload] as const;
}

function VoiceSection() {
  const t = useT();
  const s = useCall((st) => st.settings);
  const clearActive = useCall((st) => st.clearActive);
  const inCall = useCall((st) => st.status !== "idle");
  const callMicError = useCall(st => st.micError);
  const callMic = useCall(st => st.micLabel);
  const callTrackInfo = useCall(st => st.micTrackInfo);
  const callMicSilent = useCall(st => st.micSilent);
  const [testMic, setTestMic] = useState("");
  const [testTrackInfo, setTestTrackInfo] = useState<string | null>(null);
  const [testError, setTestError] = useState("");
  const callLevel = useCall((st) => st.inputLevel);
  const [devices, reloadDevices] = useDevices();
  const { inputs: micInputs, notice: micNotice, dismissNotice, reload: reloadMicInputs } = useAudioInputs();
  const [testing, setTesting] = useState(false);
  const [fxPreview, setFxPreview] = useState(false);
  const [testLevel, setTestLevel] = useState(0);
  const [recordingKey, setRecordingKey] = useState(false);
  const [camPreview, setCamPreview] = useState<MediaStream | null>(null);
  const camRef = useRef<HTMLVideoElement>(null);

  const inputs = devices.filter((d) => d.kind === "audioinput");
  const outputs = devices.filter((d) => d.kind === "audiooutput");
  const cams = devices.filter((d) => d.kind === "videoinput");
  const opts = (list: MediaDeviceInfo[], fallback: string) => [
    { value: "default", label: "Default" },
    ...list.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => ({ value: d.deviceId, label: d.label || `${fallback} ${i + 1}` })),
  ];

  const inputOptions = opts(inputs, "Microphone").map((o) => {
    if (o.value === "default") return { ...o, label: "Default (system)" };
    const cls = micInputs.find((m) => m.deviceId === o.value);
    if (!cls) return o;
    // tag each picker row with what the device actually is (1.44.0 detection)
    const kind = describeInput(cls.label, cls.deviceId).kind;
    return kind === "unknown" || kind === "default" ? { ...o, label: cls.displayName } : { ...o, label: `${cls.displayName} · ${describeInput(cls.label, cls.deviceId).kindLabel}` };
  });
  const savedMicMissing = s.inputDeviceId !== "default" && !inputs.some((d) => d.deviceId === s.inputDeviceId);
  const lastGoodId = lastGoodMicId();
  const lastGoodPresent = lastGoodId && lastGoodId !== s.inputDeviceId ? micInputs.find((m) => m.deviceId === lastGoodId) : undefined;
  if (s.inputDeviceId !== "default" && !inputOptions.some(o => o.value === s.inputDeviceId)) {
    inputOptions.push({ value: s.inputDeviceId, label: "Saved microphone (currently unlisted)" });
  }
  // Which mic will actually record: the saved pick, or the system
  // default route (Bluetooth when a headset is connected, built-in else).
  const detectedInput: MicDevice | null =
    s.inputDeviceId === "default"
      ? preferredMicDevice(micInputs)
      : (micInputs.find((m) => m.deviceId === s.inputDeviceId) ?? null);
  const outputSelectable = typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;

  // mic test (outside calls)
  useEffect(() => {
    if (!testing || inCall) return;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    let active = true;
    setTestError("");
    (async () => {
      try {
        stream = await openMicrophone(micConstraints(s), s.inputDeviceId);
        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }
        const track = stream.getAudioTracks()[0];
        setTestMic(track.label || "Microphone active");
        setTestTrackInfo(formatTrackInfo(track.getSettings?.()));
        track.onended = () => { if (active) { setTesting(false); setTestError("Microphone disconnected. Reconnect it and test again."); } };
        reloadDevices();
        void reloadMicInputs(); // labels/classification appear once permission is granted
        ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = s.inputVolume;
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(gain).connect(an);
        const buf = new Float32Array(512);
        const loop = () => {
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          setTestLevel(Math.sqrt(sum / buf.length));
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (e) {
        if (!active) return;
        setTestError(micFailure(e));
        setTesting(false);
      }
    })();
    return () => {
      active = false;
      setTestMic("");
      setTestTrackInfo(null);
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      setTestLevel(0);
    };
  }, [testing, inCall, s.inputDeviceId, s.inputVolume, s.stereoStudio, s.voiceQuality, s.noiseMode, s.echoCancellation, s.autoGainControl, reloadDevices, reloadMicInputs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voice FX preview (outside calls): mic → resolved FX/preset chain → speakers.
  // Use headphones — with speakers open this can feed back, like any live monitor.
  useEffect(() => {
    if (!fxPreview || inCall) return;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let tail: BuiltVocalTail | null = null;
    let active = true;
    (async () => {
      try {
        stream = await openMicrophone(micConstraints(s), s.inputDeviceId);
        if (!active) { stream.getTracks().forEach((tk) => tk.stop()); return; }
        const label = stream.getAudioTracks()[0]?.label ?? "";
        const profile = effectiveMicProfile(s.micProfile, detectMicProfile(label));
        const spec = resolveVocalChain(s.voiceFxModel, s.vocalPreset, profile);
        ctx = new AudioContext({ sampleRate: 48000 });
        const src = ctx.createMediaStreamSource(stream);
        let pitchNode: AudioWorkletNode | null = null;
        if ((spec.pitchRatio !== 1 || spec.robot) && (await ensureVoiceFxWorklet(ctx))) {
          try {
            pitchNode = new AudioWorkletNode(ctx, "nexus-voice-fx", {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [1],
              processorOptions: { ratio: spec.pitchRatio, wet: 1, robot: spec.robot },
            });
          } catch { /* preview without pitch */ }
        }
        if (!active) return;
        tail = buildVocalTail(ctx, spec, pitchNode);
        const out = ctx.createGain();
        out.gain.value = 0.9;
        src.connect(tail.input);
        tail.output.connect(out);
        out.connect(ctx.destination);
      } catch {
        if (active) setFxPreview(false);
      }
    })();
    return () => {
      active = false;
      tail?.dispose();
      stream?.getTracks().forEach((tk) => tk.stop());
      void ctx?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fxPreview, inCall, s.voiceFxModel, s.vocalPreset, s.micProfile, s.inputDeviceId]);

  // keybind capture
  useEffect(() => {
    if (!recordingKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape") void updateSettings({ pttKey: e.code });
      setRecordingKey(false);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [recordingKey]);

  // camera preview
  useEffect(() => {
    if (camRef.current) camRef.current.srcObject = camPreview;
    return () => camPreview?.getTracks().forEach((t) => t.stop());
  }, [camPreview]);

  const level = inCall ? callLevel : testLevel;
  const levelPct = Math.min(100, (level / 0.2) * 100);
  const thresholdPct = (s.vadThreshold / 0.2) * 100;
  const activeMicProfile = effectiveMicProfile(s.micProfile, detectMicProfile(detectedInput?.label ?? (inCall ? callMic : testMic)));

  return (
    <>
      <H>Voice Settings</H>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label>Input device</Label>
          <Select value={s.inputDeviceId} onChange={(v) => void updateSettings({ inputDeviceId: v })} options={inputOptions} />
          {detectedInput &&
            (() => {
              const desc = describeInput(detectedInput.label, detectedInput.deviceId);
              const trackInfo = inCall ? formatTrackInfo(callTrackInfo) : testTrackInfo;
              return (
                <p role="status" className="mt-2 text-sm text-sub">
                  Detected input: <span className="font-medium text-txt">{desc.title ?? detectedInput.displayName}</span>
                  {desc.kind !== "unknown" && <> · {desc.kindLabel}</>}
                  {trackInfo && <> · {trackInfo}</>}
                  {s.inputDeviceId === "default" && <> · follows your system default (Bluetooth headset when connected, built-in mic otherwise)</>}
                </p>
              );
            })()}
          <div className="mt-2 flex items-center gap-2" title="Live input level">
            <Mic className="size-3.5 shrink-0 text-sub" />
            <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-rail">
              <div className={cn("h-full rounded-full transition-[width] duration-75", level >= s.vadThreshold ? "bg-ok" : "bg-idle")} style={{ width: `${levelPct}%` }} />
            </div>
            <span className="shrink-0 text-[11px] text-sub">{inCall ? "Live in your call" : testing ? "Testing…" : "Mic test shows your level here"}</span>
          </div>
          {savedMicMissing && (
            <p role="status" className="mt-2 rounded-md bg-hover px-2 py-1 text-sm">
              Your saved microphone isn&apos;t connected right now — Nexus uses the default input until it returns. If it disappears mid-call, the call switches to the default automatically.
              {lastGoodPresent && (
                <>
                  {" "}
                  Last good microphone here: <span className="font-medium text-txt">{lastGoodPresent.displayName}</span>.
                </>
              )}
            </p>
          )}
          {micNotice && (
            <p role="status" className="mt-2 flex items-center gap-2 rounded-md bg-hover px-2 py-1 text-sm">
              <span className="min-w-0 flex-1">{micNotice}</span>
              <button type="button" onClick={dismissNotice} className="shrink-0 font-semibold text-accent">OK</button>
            </p>
          )}
          <p className="mt-2 text-xs text-sub">On iPhone the audio output route (Bluetooth speaker vs phone speaker) is chosen by iOS and can't be detected or changed from the web — Nexus shows the input side here.</p>
        </div>
        <div>
          <Label>Output device</Label>
          {outputSelectable ? <Select value={s.outputDeviceId} onChange={(v) => void updateSettings({ outputDeviceId: v })} options={opts(outputs, "Speaker")} /> : <p className="text-sm text-sub">Use your device’s audio output control to choose a speaker or headset.</p>}
        </div>
        <div>
          <Label>Input volume</Label>
          <Slider value={s.inputVolume} max={2} onChange={(v) => void updateSettings({ inputVolume: v })} format={(v) => `${Math.round(v * 100)}%`} />
        </div>
        <div>
          <Label>Output volume</Label>
          <Slider value={s.outputVolume} max={2} onChange={(v) => void updateSettings({ outputVolume: v })} format={(v) => `${Math.round(v * 100)}%`} />
        </div>
      </div>

      <div className="mt-6">
        <Label>Mic test</Label>
        <p className="mb-3 text-sm text-sub">Connect your headset, start the mic test, then choose its microphone under Input device. Default follows the system input.</p>
        {(inCall ? callMic : testMic) && <p role="status" className="mb-2 text-sm">Active input: {inCall ? callMic : testMic}</p>}
        {inCall && callMicSilent && <p role="status" className="mb-2 text-sm text-[#b45309]">Your mic is connected but Nexus hears almost nothing from it — check its hardware mute switch, or pick another input above.</p>}
        {(inCall ? callMicError : testError) && <p role="alert" className="mb-2 text-sm text-dnd">{inCall ? callMicError : testError}</p>}
        <div className="flex items-center gap-3">
          {inCall && !callMic && <button type="button" className="rounded-md bg-accent px-3 py-2 text-sm" onClick={() => void updateSettings({ inputDeviceId: s.inputDeviceId })}>Retry microphone</button>}
          {!inCall && (
            <button onClick={() => setTesting((v) => !v)} className={cn("rounded-md px-4 py-2 text-sm font-semibold text-white", testing ? "bg-dnd" : "bg-accent hover:bg-accent-2")}>
              {testing ? t("Stop Testing") : t("Let's Check")}
            </button>
          )}
          <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-rail">
            <div className={cn("h-full rounded-full transition-[width] duration-75", level >= s.vadThreshold ? "bg-ok" : "bg-idle")} style={{ width: `${levelPct}%` }} />
          </div>
        </div>
      </div>

      <div className="my-8 h-px bg-line" />

      <Label>Voice FX model</Label>
      <p className="mb-3 text-sm text-sub">
        A processing model on your outgoing mic in voice calls — EQ, compression, pitch, echo and reverb, applied live (the AudioLines button in a call opens the same list).
        Off by default; your pick is remembered per microphone.
      </p>
      <Select
        value={s.voiceFxModel || "off"}
        onChange={(v) => void setVoiceFxModel(v)}
        options={VOICE_FX_MODELS.map((m) => ({ value: m.id, label: m.label }))}
      />

      <div className="mt-6">
        <Label>Microphone profile</Label>
        <Select
          value={s.micProfile}
          onChange={(v) => void setMicProfile(v as MicProfileChoice)}
          options={[
            { value: "auto", label: `Auto${activeMicProfile ? ` — detected: ${micProfileLabel(activeMicProfile)}` : ""}` },
            ...MIC_PROFILES.map((p) => ({ value: p.id, label: p.label })),
          ]}
        />
        <p className="mt-2 text-xs text-sub">
          {activeMicProfile ? <>Active profile: <span className="font-medium text-txt">{micProfileLabel(activeMicProfile)}</span>. </> : "Connect a mic so Nexus can detect its model, or pick the profile by hand. "}
          The Grammy Award Master vocal preset unlocks only on the Shure SM7B profile.
        </p>
      </div>

      <div className="mt-6">
        <Label>Vocal preset</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {VOCAL_PRESETS.map((p) => {
            const gate = canUseVocalPreset(p, activeMicProfile);
            const selected = (s.vocalPreset || "natural") === p.id;
            return (
              <button
                key={p.id}
                disabled={!gate.ok}
                onClick={() => void setVocalPreset(p.id)}
                title={gate.ok ? p.blurb : gate.reason ?? p.blurb}
                className={cn(
                  "rounded-xl p-3 text-left ring-2 transition",
                  !gate.ok ? "cursor-not-allowed bg-side opacity-55 ring-transparent" : selected ? "bg-accent/15 ring-accent" : "bg-side ring-transparent hover:bg-hover",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {p.label}
                  {!gate.ok && <Lock className="size-3.5 shrink-0" />}
                  {p.requiresMic && gate.ok && <Crown className="size-3.5 shrink-0 text-[#f0b232]" />}
                </span>
                <span className="mt-0.5 block text-xs text-sub">{!gate.ok ? "Shure SM7B only" : p.blurb}</span>
              </button>
            );
          })}
        </div>
        {!inCall && (
          <button
            onClick={() => setFxPreview((v) => !v)}
            className={cn("mt-3 rounded-md px-4 py-2 text-sm font-semibold text-white", fxPreview ? "bg-dnd" : "bg-accent hover:bg-accent-2")}
          >
            {fxPreview ? "Stop FX preview" : "Preview FX in my headphones"}
          </button>
        )}
        {fxPreview && !inCall && <p className="mt-2 text-xs text-sub">Live monitor: your mic through the selected model + preset. Headphones recommended — open speakers can feed back.</p>}
        {inCall && <p className="mt-2 text-xs text-sub">In a call, model and preset changes apply to your mic live — no need to rejoin.</p>}
      </div>

      <div className="my-8 h-px bg-line" />

      <Label>Input mode</Label>
      <div className="space-y-2">
        {(["vad", "ptt"] as const).map((m) => (
          <label key={m} className={cn("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5", s.mode === m ? "bg-active" : "bg-side hover:bg-hover")}>
            <input type="radio" checked={s.mode === m} onChange={() => void updateSettings({ mode: m })} className="size-4 accent-accent" />
            {m === "vad" ? t("Voice Activity") : t("Push to Talk")}
          </label>
        ))}
      </div>

      {s.mode === "ptt" ? (
        <div className="mt-5">
          <Label>Shortcut</Label>
          <div className="flex items-center gap-3">
            <kbd className="min-w-28 rounded-md border border-line bg-rail px-3 py-2 text-center font-mono">{recordingKey ? "Press a key…" : s.pttKey.replace(/^Key|^Digit/, "")}</kbd>
            <button onClick={() => setRecordingKey(true)} className="rounded-md bg-side px-4 py-2 text-sm font-semibold hover:bg-hover">
              {recordingKey ? t("Recording…") : t("Edit Keybind")}
            </button>
          </div>
          <p className="mt-2 text-xs text-sub">Hold the key while the app is focused to talk. (Browsers can&apos;t capture keys when the tab is in the background.)</p>
        </div>
      ) : (
        <div className="mt-5">
          <Label>Input sensitivity</Label>
          <div className="relative">
            <div className="pointer-events-none absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ok/40" style={{ width: `${levelPct}%` }} />
            <Slider value={s.vadThreshold} max={0.2} onChange={(v) => void updateSettings({ vadThreshold: Math.max(0.002, v) })} format={() => `${Math.round(thresholdPct)}`} />
          </div>
          <p className="mt-1 text-xs text-sub">Your mic opens when the green bar passes the slider.</p>
        </div>
      )}

      <div className="my-8 h-px bg-line" />
      <Label>Noise cancellation</Label>
      <div className="grid gap-2 sm:grid-cols-3">
        {(
          [
            ["ai", "Nexus Clear ✨", "AI removes keyboards, fans, dogs, traffic — only your voice gets through."],
            ["standard", "Standard", "The browser's built-in filter. Lighter on old devices."],
            ["off", "Off", "Raw mic — for studio mics and music."],
          ] as [NoiseMode, string, string][]
        ).map(([id, label, hint]) => (
          <button key={id} onClick={() => void updateSettings({ noiseMode: id })} className={cn("rounded-xl p-3 text-left ring-2 transition", s.noiseMode === id ? "bg-accent/15 ring-accent" : "bg-side ring-transparent hover:bg-hover")}>
            <span className="block font-semibold">{t(label)}</span>
            <span className="mt-0.5 block text-xs text-sub">{t(hint)}</span>
          </button>
        ))}
      </div>
      {s.noiseMode === "ai" && clearActive === false && <p className="mt-2 text-xs text-[#f0b232]">Nexus Clear isn&apos;t supported on this device/browser — using standard filtering instead.</p>}
      {s.noiseMode === "ai" && (
        <div className="mt-4">
          <Label>Noise-suppression strength · {s.noiseStrength ?? 50}%</Label>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={s.noiseStrength ?? 50}
            onChange={(e) => void updateSettings({ noiseStrength: Number(e.target.value) })}
            className="w-full accent-[#5865f2]"
            aria-label="Noise-suppression strength"
          />
          <p className="mt-1 text-xs text-sub">How sure Nexus Clear must be that it&apos;s your voice before the mic opens. Lower = catches soft speech but lets more noise through; higher = cleaner, but very quiet speech may clip.</p>
        </div>
      )}

      <div className="mt-6">
        <Label>Voice quality</Label>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              [64, "Standard", "64 kbps · saves data"],
              [128, "High", "128 kbps"],
              [320, "Studio", "320 kbps stereo"],
              [510, "Ultra studio", "510 kbps · near Opus max"],
            ] as [VoiceQuality, string, string][]
          ).map(([q, label, hint]) => (
            <button key={q} onClick={() => void updateSettings({ voiceQuality: q, qualityV: 3 })} className={cn("rounded-xl p-3 text-left ring-2 transition", s.voiceQuality === q ? "bg-accent/15 ring-accent" : "bg-side ring-transparent hover:bg-hover")}>
              <span className="block font-semibold">{t(label)}</span>
              <span className="mt-0.5 block text-xs text-sub">{t(hint)}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-sub">Fullband 48 kHz Opus with FEC + no DTX. Ultra studio targets ~510 kbps stereo — best for music / production calls.</p>
      </div>

      <div className="mt-6">
        <Label>Soundboard volume</Label>
        <Slider value={s.soundboardVolume} max={1} onChange={(v) => void updateSettings({ soundboardVolume: v })} format={(v) => `${Math.round(v * 100)}%`} />
      </div>

      <div className="my-8 h-px bg-line" />
      <Label>Voice processing</Label>
      <Toggle label="Stereo studio capture" hint="Capture 2 channels when quality is Studio or Ultra (music calls)." checked={!!s.stereoStudio} onChange={(v) => void updateSettings({ stereoStudio: v })} />
      <Toggle label="Whisper mode" hint="Send at ~28% gain without hard-muting — soft asides in calls." checked={!!s.whisper} onChange={(v) => void updateSettings({ whisper: v })} />
      <Toggle label="Background call audio" hint="Keep hearing the call when Nexus is in the background: a silent keep-alive, OS media controls and automatic audio recovery after interruptions. Works in the installed app and most browsers — a fully closed iPhone Safari page can still be paused by iOS itself." checked={!!s.backgroundAudio} onChange={(v) => void updateSettings({ backgroundAudio: v })} />
      <Toggle label="Low-bandwidth mode" hint="For bad connections: audio keeps flowing and incoming video tiles pause on your screen (you'll see avatars instead). It only affects what your device renders — it doesn't change what anyone sends." checked={!!s.lowBandwidth} onChange={(v) => void updateSettings({ lowBandwidth: v })} />
      <Toggle label="Echo cancellation" hint="Stops others hearing themselves through your speakers." checked={s.echoCancellation} onChange={(v) => void updateSettings({ echoCancellation: v })} />
      <Toggle label="Automatic gain control" hint="Keeps your volume consistent." checked={s.autoGainControl} onChange={(v) => void updateSettings({ autoGainControl: v })} />

      <div className="my-8 h-px bg-line" />
      <H>Video Settings</H>
      <div className="mb-4 grid aspect-video max-w-md place-items-center overflow-hidden rounded-xl bg-rail">
        {camPreview ? (
          <video ref={camRef} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
        ) : (
          <button
            onClick={async () => {
              try {
                const st = await navigator.mediaDevices.getUserMedia({
                  video: s.cameraDeviceId !== "default" ? { deviceId: { exact: s.cameraDeviceId } } : true,
                });
                setCamPreview(st);
                reloadDevices();
              } catch {
                /* denied */
              }
            }}
            className="flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-2"
          >
            <Camera className="size-4" /> {t("Test Video")}
          </button>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label>Camera</Label>
          <Select
            value={s.cameraDeviceId}
            onChange={(v) => {
              setCamPreview(null);
              void updateSettings({ cameraDeviceId: v });
            }}
            options={opts(cams, "Camera")}
          />
        </div>
        <div>
          <Label>Camera quality</Label>
          <Select value={s.cameraQuality ?? "auto"} onChange={pickCameraQuality} options={CAMERA_QUALITY_OPTIONS} />
          <p className="mt-1 text-xs text-sub">Sending {effectiveCameraQuality().replace("p", "p · ").replace(/(\d+)$/, "$1fps")} · 1080p &amp; 60fps need ⚡ Lighting</p>
        </div>
        <div>
          <Label>Screen share quality</Label>
          <Select
            value={s.screenQuality}
            onChange={(v) => void updateSettings({ screenQuality: v as ScreenQuality })}
            options={[
              { value: "720p30", label: "720p · 30fps" },
              { value: "1080p30", label: "1080p · 30fps" },
              { value: "1080p60", label: "1080p · 60fps" },
              { value: "1440p30", label: "1440p · 30fps" },
              { value: "2160p30", label: "4K · 30fps" },
              { value: "source", label: "Source resolution" },
            ]}
          />
        </div>
      </div>
    </>
  );
}

/** 1.63.0: per-device notification health — support / permission / live subscription, plus a test banner. */
function PushDiagnosticsBlock() {
  const [diag, setDiag] = useState<PushDiagnostics | null>(null);
  const [testing, setTesting] = useState(false);
  const load = useCallback(() => {
    void getPushDiagnostics().then(setDiag).catch(() => {});
  }, []);
  useEffect(load, [load]);
  const row = (label: string, value: string, ok: boolean) => (
    <div className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-sub">{label}</span>
      <span className={ok ? "font-semibold text-ok" : "font-semibold text-dnd"}>{value}</span>
    </div>
  );
  return (
    <div className="mt-4 rounded-xl bg-side p-4">
      <div className="font-medium">Notification health on this device</div>
      {diag ? (
        <div className="mt-2">
          {row("Supported here", diag.supported ? "Yes" : "No", diag.supported)}
          {row("Permission", diag.permission === "granted" ? "Granted" : diag.permission === "denied" ? "Blocked" : diag.permission === "n/a" ? "—" : "Not granted yet", diag.permission === "granted")}
          {row("Subscription live", diag.subscribed ? "Yes" : "No", diag.subscribed)}
          <p className="mt-2 text-xs text-sub">{diag.detail}</p>
        </div>
      ) : (
        <div className="mt-2 h-16 animate-pulse rounded-lg bg-white/5" />
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            try {
              toast(await sendTestNotification(), "info");
            } catch (e) {
              toast(`Test failed: ${(e as Error).message}`, "error");
            } finally {
              setTesting(false);
              load();
            }
          }}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-60"
        >
          {testing ? "Sending…" : "Send test notification"}
        </button>
        <button onClick={load} className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/15">
          Re-check
        </button>
      </div>
      <p className="mt-2 text-xs text-sub">
        The test proves banners can display on this device. To prove fully-closed delivery, lock the phone and have someone message you.
      </p>
    </div>
  );
}

function NotificationSection() {
  const t = useT();
  const { state, busy } = usePush();
  const isOwner = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 4);
  const [status, setStatus] = useState<{ web: boolean; fcm: boolean; devices: number } | null>(null);
  const [json, setJson] = useState("");
  const [saving, setSaving] = useState(false);
  const loadStatus = useCallback(() => {
    void supabase.rpc("push_status").then(({ data }) => data && setStatus(data as { web: boolean; fcm: boolean; devices: number }));
  }, []);
  useEffect(() => {
    void detectPush().then((st) => usePush.setState({ state: st }));
    loadStatus();
  }, [loadStatus, state]);

  const on = state === "on" || state === "native-push" || state === "native-local";
  return (
    <>
      <H>Notifications</H>
      <div className="rounded-xl bg-side p-4">
        <div className="font-medium">{t("Push notifications on this device")}</div>
        <p className="mt-1 mb-3 text-sm text-sub">
          Get a notification for new messages and incoming calls — even when Nexus is closed. Muted chats and Do Not Disturb stay quiet; in spaces you only get @mentions.
        </p>
        {on ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-ok">On ✓</span>
            {state === "native-local" && (
              <span className="text-xs text-sub">
                Banners show on this phone while Nexus is open or backgrounded. The app icon badge counts unread messages like Telegram.
              </span>
            )}
            {state === "on" && (
              <button onClick={() => void disablePush()} className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/15">
                {t("Turn off")}
              </button>
            )}
          </div>
        ) : state === "ios-install" ? (
          <div className="space-y-2 text-sm">
            <div className="font-semibold">On iPhone, add Nexus to your Home Screen first:</div>
            <ol className="list-decimal space-y-1 pl-5 text-sub">
              <li>Open this site in Safari</li>
              <li>Tap Share → Add to Home Screen</li>
              <li>Open Nexus from the new icon, sign in, and come back here</li>
            </ol>
          </div>
        ) : state === "denied" ? (
          <span className="text-sm text-dnd">Blocked — allow notifications for Nexus in your {isNativeApp() ? "phone settings" : "browser / phone settings"}, then reopen.</span>
        ) : state === "unsupported" ? (
          <span className="text-sm text-sub">Not supported here. Use Chrome, Edge, Firefox or Safari (on iPhone: the Home Screen app).</span>
        ) : (
          <button disabled={busy} onClick={() => void enablePush()} className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-60">
            {busy ? t("Turning on…") : t("Turn on notifications")}
          </button>
        )}
        {status && <div className="mt-3 text-xs text-sub">Devices receiving your notifications: {status.devices}</div>}
      </div>
      <PushDiagnosticsBlock />
      <NotificationPrefsBlock />
      <ArtistAlertsBlock />

      {isOwner && (
        <div className="mt-4 rounded-xl bg-side p-4">
          <div className="font-medium">Android app push (Firebase)</div>
          <p className="mt-1 mb-3 text-sm text-sub">
            Web push is {status?.web ? "ready ✓" : "not set up"}. For notifications in the Android APK while it's fully closed, paste a Firebase service-account key (Firebase console →
            Project settings → Service accounts → Generate new private key). Status: {status?.fcm ? <b className="text-ok">connected ✓</b> : "not connected"}
          </p>
          <textarea
            value={json}
            onChange={(e) => setJson(e.target.value)}
            rows={4}
            placeholder='{"type": "service_account", ...}'
            className="w-full rounded-md bg-black/30 p-2 font-mono text-xs outline-none"
          />
          <div className="mt-2 flex gap-2">
            <button
              disabled={saving || !json.trim()}
              onClick={async () => {
                setSaving(true);
                const { error } = await supabase.rpc("set_fcm_service_account", { p_json: json.trim() });
                setSaving(false);
                if (error) toast(error.message, "error");
                else {
                  setJson("");
                  toast("Firebase connected", "success");
                  loadStatus();
                }
              }}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              Save
            </button>
            {status?.fcm && (
              <button
                onClick={async () => {
                  await supabase.rpc("set_fcm_service_account", { p_json: "" });
                  loadStatus();
                }}
                className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      )}
      {isOwner && <ApnsBlock />}
    </>
  );
}

/** Owner: APNs auth key so iPhone apps (Nexus / Wump IPAs) get notifications while closed. */
function ApnsBlock() {
  const [st, setSt] = useState<{ key_id: string | null; team_id: string | null; has_key: boolean; sandbox: boolean; ios_devices: number } | null>(null);
  const [keyId, setKeyId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [p8, setP8] = useState("");
  const [sandbox, setSandbox] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void supabase.rpc("admin_apns_status").then(({ data }) => {
      if (!data) return;
      const d = data as NonNullable<typeof st>;
      setSt(d);
      setKeyId(d.key_id ?? "");
      setTeamId(d.team_id ?? "");
      setSandbox(d.sandbox);
    });
  }, []);
  return (
    <div className="mt-4 rounded-xl bg-side p-4">
      <div className="font-medium">iPhone app push (APNs)</div>
      <p className="mt-1 mb-3 text-sm text-sub">
        For notifications in the Nexus and Wump iPhone apps while they're closed: developer.apple.com → Keys → + → Apple Push Notifications service → download the .p8 once. Also turn on
        Push Notifications for both App IDs and regenerate their App Store profiles. Status:{" "}
        {st?.has_key ? <b className="text-ok">key saved ✓ · {st.ios_devices} iPhone{st.ios_devices === 1 ? "" : "s"} registered</b> : "not set up"}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={keyId} onChange={(e) => setKeyId(e.target.value.toUpperCase().slice(0, 10))} placeholder="Key ID (10 chars)" autoComplete="off" className="rounded-md bg-black/30 px-2 py-2 font-mono text-sm outline-none" />
        <input value={teamId} onChange={(e) => setTeamId(e.target.value.toUpperCase().slice(0, 10))} placeholder="Team ID (10 chars)" autoComplete="off" className="rounded-md bg-black/30 px-2 py-2 font-mono text-sm outline-none" />
      </div>
      <textarea
        value={p8}
        onChange={(e) => setP8(e.target.value)}
        rows={3}
        placeholder={st?.has_key ? "Key saved — paste a new .p8 to replace" : "-----BEGIN PRIVATE KEY----- …"}
        autoComplete="off"
        spellCheck={false}
        className="mt-2 w-full rounded-md bg-black/30 p-2 font-mono text-xs outline-none"
      />
      <label className="mt-2 flex items-center gap-2 text-xs text-sub">
        <input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} /> Sandbox (Xcode debug builds only — leave off for TestFlight / App Store)
      </label>
      <button
        disabled={saving || keyId.length !== 10 || teamId.length !== 10 || (!st?.has_key && !p8.trim())}
        onClick={async () => {
          setSaving(true);
          const { data, error } = await supabase.rpc("admin_set_apns", { p_key_id: keyId, p_team_id: teamId, p_key_p8: p8.trim() || null, p_sandbox: sandbox });
          setSaving(false);
          if (error) toast(error.message, "error");
          else {
            setP8("");
            setSt(data as NonNullable<typeof st>);
            toast("APNs saved", "success");
          }
        }}
        className="mt-2 rounded-md bg-accent px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        Save
      </button>
    </div>
  );
}

function ChatSection() {
  const fx = useChatFx();
  const [demo, setDemo] = useState("");
  // Undo send (1.106.0): device-local delay choice, read by the Composer.
  const [undoDelay, setUndoDelay] = useState<number>(() => sanitizeUndoDelay(readUndoDelay()));
  const pickUndoDelay = (v: number) => {
    setUndoDelay(v);
    try {
      localStorage.setItem(UNDO_DELAY_KEY, String(v));
    } catch {
      /* private mode */
    }
  };
  useEffect(() => {
    const full = "this is how my live typing looks ✨";
    let i = 0;
    const id = setInterval(() => {
      i = i > full.length + 12 ? 0 : i + 1;
      setDemo(full.slice(0, Math.min(i, full.length)));
    }, 110);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <H>Chat &amp; Typing</H>
      <Label>Privacy</Label>
      <Toggle label="Show when I'm typing" hint="Others see a typing animation while you write. Turn off to type invisibly." checked={fx.showTyping} onChange={(v) => setChatFx({ showTyping: v })} />
      <Toggle
        label="Live typing (share my words as I type)"
        hint="Your friends see your message appear letter by letter before you send it — only in the chat you're typing in. Off by default."
        checked={fx.liveTyping && fx.showTyping}
        onChange={(v) => setChatFx({ liveTyping: v, ...(v ? { showTyping: true } : {}) })}
      />

      <div className="my-8 h-px bg-line" />
      <Label>Undo send</Label>
      <p className="mb-3 text-sm text-sub">Text messages wait this long before they really send, with an Undo button counting down. Attachments, effects and commands always send immediately.</p>
      <div className="flex flex-wrap gap-2">
        {UNDO_SEND_DELAYS.map((d) => (
          <button
            key={d}
            onClick={() => pickUndoDelay(d)}
            aria-pressed={undoDelay === d}
            className={cn("rounded-full px-4 py-2 text-sm font-semibold ring-2 transition", undoDelay === d ? "bg-accent/15 text-txt ring-accent" : "bg-side text-sub ring-transparent hover:bg-hover")}
          >
            {d === 0 ? "Off" : `${d} seconds`}
          </button>
        ))}
      </div>

      <div className="my-8 h-px bg-line" />
      <Label>Typing animation</Label>
      <p className="mb-3 text-sm text-sub">How other people&apos;s typing looks to you.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TYPING_STYLES.map(([id, name]) => (
          <button key={id} onClick={() => setChatFx({ style: id })} className={cn("flex flex-col items-center gap-2 rounded-xl p-3 ring-2 transition", fx.style === id ? "bg-accent/15 ring-accent" : "bg-side ring-transparent hover:bg-hover")}>
            <span className="grid h-8 place-items-center text-sub">
              <TypingAnim style={id} />
            </span>
            <span className="text-sm font-semibold">{name}</span>
          </button>
        ))}
      </div>

      <div className="my-8 h-px bg-line" />
      <Label>Live typing animation</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {LIVE_STYLES.map(([id, name]) => (
          <button key={id} onClick={() => setChatFx({ liveStyle: id })} className={cn("rounded-xl p-3 text-left ring-2 transition", fx.liveStyle === id ? "bg-accent/15 ring-accent" : "bg-side ring-transparent hover:bg-hover")}>
            <div className="text-xs font-bold tracking-wide text-sub uppercase">{name}</div>
            <div className="mt-1 min-h-6 text-[15px]">
              <LiveText text={demo} style={id} />
            </div>
          </button>
        ))}
      </div>
      <ChatPrefsBlock />
    </>
  );
}
