"use client";

import { useEffect, useRef } from "react";
import { prefs } from "@/lib/prefs";
import { readLastHub, recordLastHub, resolveStartupHub } from "@/lib/startupPage";
import { supabase } from "@/lib/supabase";
import { useApp, openModal, toast } from "@/store/app";
import { useChat } from "@/store/chat";
import { initCallEngine } from "@/lib/call";
import { useRealtime } from "@/lib/realtime";
import { joinSpace, loadProfiles, openConversation, refreshChatList, refreshFriends, refreshSpaces, refreshUnread } from "@/lib/data";
import ChannelLockGate from "@/components/space/ChannelLockGate";
import { isBanned, refreshBadges } from "@/lib/admin";
import BannedScreen from "./BannedScreen";
import ProfileCard from "./ui/ProfileCard";
import { cn } from "@/lib/utils";
import ServerRail from "./layout/ServerRail";
import HomeSidebar from "./layout/HomeSidebar";
import SpaceSidebar from "./layout/SpaceSidebar";
import UserPanel from "./layout/UserPanel";
import MemberList from "./layout/MemberList";
import ChatView from "./chat/ChatView";
import QuickSwitcher from "./chat/QuickSwitcher";
import ShortcutsHub from "./ShortcutsHub";
import FriendsView from "./chat/FriendsView";
import IncomingCall from "./call/IncomingCall";
import PersistentCallBar from "./call/PersistentCallBar";
import InvitePopup from "./games/InvitePopup";
import Toasts from "./ui/Toasts";
import MessageBanner from "./ui/MessageBanner";
import Modals from "./modals/Modals";
import MobileShell from "./mobile/MobileShell";
import EffectsLayer from "./effects/EffectsLayer";
import ButtonFxBoot from "./ButtonFxBoot";
import WelcomeSplash from "./WelcomeSplash";
import ErrorBoundary from "./ErrorBoundary";
import { useCarMode, useCompactNav } from "@/lib/useCarMode";
import { useHandsetReporter } from "@/lib/handset";
import PhoneCommandHost from "@/components/phone/PhoneCommandHost";
import { startSpotifySync } from "@/lib/spotifyUser";
import { startMediaAudio } from "@/lib/mediaAudio";
import "@/lib/prefs";
import "@/lib/iphoneKit";
import { startPush } from "@/lib/push";
import { joinGame, openRiftforge } from "@/store/games";
import PartyDock from "./party/PartyDock";
import { GuideHost } from "./guide/GuideSheet";
import SiteNoticeBanner from "./staff/SiteNoticeBanner";
import ReportDialog from "./ui/ReportDialog";
import TermsGate from "./ui/TermsGate";
import UpdateReadyPill from "./ui/UpdateReadyPill";
import PushPrimer from "./mobile/PushPrimer";
import WhatsNew from "./ui/WhatsNew";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import MaintenanceGate from "./MaintenanceGate";
import ShieldGate from "./ShieldGate";
import { useStudio, videosGo } from "@/store/studio";
import { releaseByCode } from "@/lib/protect";
import { getPost, openGram, useGram } from "@/lib/gram";
import { openUntitled } from "@/lib/untitled";
import { loadMyEmojis } from "@/lib/customEmoji";
import { lazyHub } from "@/components/ui/lazyHub";
import BootScreen from "@/components/ui/BootScreen";
import EmptyState from "@/components/ui/EmptyState";
import { prefetchPrimaryHubs } from "@/lib/prefetchHubs";

const GamesHub = lazyHub(() => import("@/components/games/GamesHub"));
const AppsHub = lazyHub(() => import("@/components/apps/AppsHub"));
const DistributionPanelHub = lazyHub(() => import("@/components/distribution/DistributionPanelHub"));
const BumpHub = lazyHub(() => import("@/components/bump/BumpHub"));
const MusicHub = lazyHub(() => import("./music/MusicHub"));
const VideosHub = lazyHub(() => import("./videos/VideosHub"));
const Studio = lazyHub(() => import("./studio/Studio"));
const UntitledHub = lazyHub(() => import("./untitled/UntitledHub"));
const RadioHub = lazyHub(() => import("./radio/RadioHub"));
const LiveHub = lazyHub(() => import("./live/LiveHub"));
const PulseHub = lazyHub(() => import("./pulse/PulseHub"));
const StaffDesk = lazyHub(() => import("./staff/StaffDesk"));
const UpdatesHub = lazyHub(() => import("./UpdatesHub"));
const NexusGram = lazyHub(() => import("./gram/NexusGram"));


export default function AppShell({ userId, initialVideo, initialRelease, initialGram, initialGramPost, initialGramContent, initialUntitled }: { userId: string; initialVideo?: string; initialRelease?: string; initialGram?: string; initialGramPost?: string; initialGramContent?: string; initialUntitled?: string }) {
  const spaceId = useApp((s) => s.spaceId);
  const conversationId = useApp((s) => s.conversationId);
  const showMembers = useApp((s) => s.showMembers);
  const mobileSidebar = useApp((s) => s.mobileSidebar);
  const bootstrapped = useApp((s) => s.bootstrapped);
  const me = useApp((s) => s.profiles[userId]);
  const car = useCarMode();
  const mobile = useCompactNav();
  const hub = useApp((s) => s.hub);
  const spaceKey = useApp((s) => s.spaces.map((x) => x.id).join(","));

  // custom emojis you can use everywhere (personal + every server you're in)
  useEffect(() => {
    if (bootstrapped) void loadMyEmojis(true);
  }, [bootstrapped, spaceKey]);

  useEffect(() => {
    useApp.setState({ userId });
    initCallEngine(userId);
    (async () => {
      await supabase.realtime.setAuth();
      await Promise.all([loadProfiles([userId]), refreshFriends(), refreshChatList(), refreshSpaces(), refreshUnread(), refreshBadges()]);
      useApp.setState({ bootstrapped: true });
    })();
  }, [userId]);

  // lets the Nexus browser extension (clipboard sync, "send this tab", Pass autofill) talk to this tab
  useEffect(() => {
    if (!bootstrapped) return;
    let off = () => {};
    let gone = false;
    void import("@/lib/extBridge").then((m) => {
      if (!gone) off = m.installExtBridge();
    });
    return () => {
      gone = true;
      off();
    };
  }, [bootstrapped]);

  // Startup page (1.93.0): on a fresh load with no deep link, open the
  // hub the device's startup-page pref names (Home / Last place /
  // Music / Games). Runs once, after the deep-link effect above has
  // had its say; a deep link or an already-open chat always wins.
  const startupAppliedRef = useRef(false);
  useEffect(() => {
    if (!bootstrapped || startupAppliedRef.current) return;
    startupAppliedRef.current = true;
    const hasDeepLink = window.location.search !== "" || window.location.hash !== "";
    const target = resolveStartupHub(prefs().startupPage, readLastHub(), hasDeepLink);
    if (!target || target === "home") return;
    const t = setTimeout(() => {
      const s = useApp.getState();
      if (!s.hub && !s.conversationId) useApp.setState({ hub: target });
    }, 0);
    return () => clearTimeout(t);
  }, [bootstrapped]);

  // Keep the "Last place" record current as the user moves around.
  useEffect(() => {
    recordLastHub(hub ?? "home");
  }, [hub]);

  useRealtime(bootstrapped ? userId : null);
  useHandsetReporter(bootstrapped ? userId : null);
  // Emoji frequents/recents sync across devices (1.61.0), fail-soft.
  useEffect(() => {
    if (!bootstrapped) return;
    let stop = () => {};
    let gone = false;
    void import("@/lib/emojiSync").then((m) => {
      if (!gone) stop = m.startEmojiUsageSync(userId);
    });
    return () => {
      gone = true;
      stop();
    };
  }, [bootstrapped, userId]);
  useEffect(() => {
    if (!bootstrapped) return;
    return prefetchPrimaryHubs();
  }, [bootstrapped]);

  useEffect(() => {
    if (!bootstrapped) return;
    void import("@/lib/nexusCloud").then(({ syncCloudIfDue }) => syncCloudIfDue().catch(() => undefined));
    try {
      if (sessionStorage.getItem("nexus:open-settings") === "1") {
        sessionStorage.removeItem("nexus:open-settings");
        openModal("settings");
      }
      const tab = sessionStorage.getItem("nexus:open-tab");
      if (tab === "friends" || tab === "chats" || tab === "me") {
        sessionStorage.removeItem("nexus:open-tab");
        useApp.setState({ mobileTab: tab });
      }
      const conv = sessionStorage.getItem("nexus:open-conv");
      if (conv) {
        sessionStorage.removeItem("nexus:open-conv");
        openConversation(conv, null);
      }
    } catch {
      /* private mode */
    }
  }, [bootstrapped]);

  useEffect(() => {
    if (!bootstrapped || !userId) return;
    let stop: (() => void) | undefined;
    void import("@/lib/notifications").then(({ subscribeNotificationInbox }) => {
      stop = subscribeNotificationInbox(userId);
    });
    return () => stop?.();
  }, [bootstrapped, userId]);

  useEffect(() => {
    if (!bootstrapped) return;
    let stop: (() => void) | undefined;
    void import("@/lib/eventReminders").then(({ startEventReminderWatcher }) => {
      stop = startEventReminderWatcher();
    });
    return () => stop?.();
  }, [bootstrapped]);

  // opening any chat leaves the music hub; Spotify "now playing" sync
  useEffect(() => {
    if (conversationId && useApp.getState().hub !== "studio") useApp.setState({ hub: null });
  }, [conversationId]);
  // /v/<link> opens the video straight away
  useEffect(() => {
    if (!initialVideo) return;
    useApp.setState({ hub: "videos", mobileTab: "videos" });
    videosGo({ view: "watch", key: initialVideo });
  }, [initialVideo]);
  // /gram/<username> opens that NexusGram profile (from the public /u/ page)
  useEffect(() => {
    if (!bootstrapped || initialGram === undefined) return;
    window.history.replaceState(null, "", "/");
    openGram(initialGram ? { view: "profile", username: initialGram } : { view: "home" });
  }, [bootstrapped, initialGram]);
  // /gram/p/<id> or /g/<id> deep-link opens a post
  useEffect(() => {
    if (!bootstrapped || !initialGramPost) return;
    window.history.replaceState(null, "", "/");
    openGram({ view: "post", id: initialGramPost });
  }, [bootstrapped, initialGramPost]);
  // /n/<id> or /gram/c/<id> opens a post or story
  useEffect(() => {
    if (!bootstrapped || !initialGramContent) return;
    window.history.replaceState(null, "", "/");
    void (async () => {
      const post = await getPost(initialGramContent);
      if (post) {
        openGram(post.kind === "short" ? { view: "shorts", start: post.id } : { view: "post", id: post.id });
        return;
      }
      const { data } = await supabase.from("gram_stories").select("id, author_id").eq("id", initialGramContent).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (data) {
        openGram({ view: "home" });
        useGram.setState({ story: { authors: [data.author_id as string], index: 0 } });
        return;
      }
      toast("That NexusGram link wasn't found", "error");
    })();
  }, [bootstrapped, initialGramContent]);
  // /release/<code> opens that release in Studio (owner + reviewers)
  useEffect(() => {
    if (!bootstrapped || !initialRelease) return;
    void releaseByCode(initialRelease).then((id) => {
      window.history.replaceState(null, "", "/");
      if (!id) return toast("That release link isn't yours, or the release was removed", "error");
      useStudio.setState({ section: "releases", releaseId: id });
      useApp.setState({ hub: "studio" });
    });
  }, [bootstrapped, initialRelease]);
  // /m/<username> opens Untitled profile
  useEffect(() => {
    if (!bootstrapped || initialUntitled === undefined) return;
    window.history.replaceState(null, "", "/");
    // /untitled/<username> deep-link into Cutroom
    openUntitled(initialUntitled ? { view: "profile", username: initialUntitled } : { view: "home" });
  }, [bootstrapped, initialUntitled]);
  useEffect(() => {
    if (!bootstrapped) return;
    startSpotifySync();
    startMediaAudio();
    void startPush();
    const q = new URLSearchParams(window.location.search);
    const play = q.get("play");
    const g = q.get("g");
    const join = q.get("join");
    const teamjoin = q.get("teamjoin");
    const msgParam = q.get("msg");
    const beatSong = q.get("beat");
    const gift = q.get("gift");
    const addbot = q.get("addbot");
    const bump = q.get("bump");
    const yt = q.get("yt");
    const watchLiveId = q.get("watchLive");
    const tesla = q.get("tesla");
    if (tesla) {
      window.history.replaceState(null, "", "/");
      const reason = q.get("reason");
      const message = reason === "config" ? "Tesla isn't configured on this server." : reason === "denied" ? "Tesla connection was cancelled." : reason === "revoked" ? "Tesla access expired. Connect again." : "Couldn't connect Tesla.";
      if (tesla === "connected") toast("Tesla connected", "success");
      else toast(message, "error");
      openModal("settings", "connections");
    } else if (watchLiveId) {
      window.history.replaceState(null, "", "/");
      useApp.setState({ hub: "live", mobileTab: "videos" });
      void import("@/lib/live").then(({ watchLive }) => watchLive(watchLiveId).catch(() => toast("Couldn't open that live stream", "error")));
    } else if (yt === "linked") {
      window.history.replaceState(null, "", "/");
      toast("YouTube account linked — open Shorts → YouTube", "success");
      useApp.setState({ hub: "gram" });
      void import("@/lib/gram").then(({ gramHome }) => gramHome({ view: "shorts" }));
    } else if (bump) {
      window.history.replaceState(null, "", `/?bump=${encodeURIComponent(bump)}`);
      void import("@/lib/bump").then(({ openBump }) => openBump());
    } else if (q.get("game") === "riftforge") {
      window.history.replaceState(null, "", "/");
      openRiftforge();
    } else if (play && /^[A-Za-z2-9]{6}$/.test(play)) {
      joinGame(play, g === "geo" || g === "four" || g === "flappy" || g === "beat" || g === "heroes" || g === "classicstrike" || g === "globalstrike" ? g : "streets");
      window.history.replaceState(null, "", "/");
    } else if (beatSong && /^[0-9a-f-]{36}$/i.test(beatSong)) {
      window.history.replaceState(null, "", "/");
      void import("@/store/games").then(({ openBeatSongId }) => openBeatSongId(beatSong));
    } else if (gift) {
      window.history.replaceState(null, "", "/");
      void import("@/lib/premium").then(async ({ redeemPremiumGift, anyPlan }) => {
        try {
          const r = await redeemPremiumGift(gift);
          const name = anyPlan(r.tier)?.short ?? r.tier;
          toast(`Gift claimed — ${r.days} days of ${name}`, "success");
          // refresh my profile so premium UI unlocks immediately
          const me = useApp.getState().userId;
          if (me) {
            const { data } = await supabase.from("profiles").select("*").eq("id", me).maybeSingle();
            if (data) useApp.setState((s) => ({ profiles: { ...s.profiles, [me]: data } }));
          }
        } catch (e) {
          toast((e as Error).message || "Couldn't claim gift", "error");
        }
      });
    } else if (join) {
      window.history.replaceState(null, "", "/");
      void joinSpace(join).then((err) => {
        if (err) toast(err, "error");
        else toast("Joined the server", "success");
      });
    } else if (msgParam) {
      window.history.replaceState(null, "", "/");
      void import("@/lib/messageLink").then(({ parseMessageLinkParam }) => {
        const target = parseMessageLinkParam(msgParam);
        if (!target) return;
        const st = useApp.getState();
        const inChats = st.chatList.some((c) => c.id === target.conversationId);
        let spaceId: string | null = null;
        if (!inChats) {
          for (const [sid, list] of Object.entries(st.channels)) {
            if (list.some((c) => c.id === target.conversationId)) spaceId = sid;
          }
        }
        useApp.setState({ hub: null, mobileTab: spaceId ? "spaces" : "chats" });
        openConversation(target.conversationId, spaceId);
        window.setTimeout(() => useChat.setState({ jumpTo: target.messageId }), 350);
      });
    } else if (teamjoin && /^\d{4}$/.test(teamjoin)) {
      window.history.replaceState(null, "", "/");
      useApp.setState({ hub: "apps", appsTool: "teams", mobileTab: "apps" });
      void import("@/lib/teamsClient").then(({ stashPendingTeamCode }) => stashPendingTeamCode(teamjoin));
    } else if (addbot) {
      window.history.replaceState(null, "", "/");
      openModal("addBot", addbot);
    }
  }, [bootstrapped]);

  // keep realtime JWT fresh after token refresh
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED") void supabase.realtime.setAuth();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!bootstrapped) {
    return <BootScreen label="Connecting" />;
  }

  if (isBanned(me)) return <BannedScreen profile={me!} />;

  const welcomeName = me?.display_name || me?.username || null;

  if (hub === "studio") {
    return (
      <ShieldGate><MaintenanceGate>
        <ErrorBoundary label="Studio" resetKey="studio">
          <Studio />
        </ErrorBoundary>
        <IncomingCall />
        <PersistentCallBar />
        <InvitePopup />
        <ProfileCard />
        <ReportDialog />
        <TermsGate />
        <UpdateReadyPill />
        <PushPrimer />
        <Modals />
        <Toasts />
        <GuideHost />
        <EffectsLayer />
        <ButtonFxBoot />
        <WelcomeSplash name={welcomeName} />
      </MaintenanceGate></ShieldGate>
    );
  }

  if (mobile) {
    return (
      <ShieldGate><MaintenanceGate>
        <MobileShell />
        <IncomingCall />
        <InvitePopup />
        <ProfileCard />
        <ReportDialog />
        <TermsGate />
        <UpdateReadyPill />
        <PushPrimer />
        <Modals />
        <Toasts />
        <GuideHost />
        <EffectsLayer />
        <ButtonFxBoot />
        <WelcomeSplash name={welcomeName} />
      </MaintenanceGate></ShieldGate>
    );
  }

  return (
    <ShieldGate><MaintenanceGate>
    <div className="flex h-full w-full overflow-hidden bg-rail">
      {/* rail + sidebar */}
      <div className={cn("h-full shrink-0 md:flex", mobileSidebar ? "flex w-full md:w-auto" : "hidden")}>
        <ServerRail />
        <aside className={cn("h-full w-full flex-col bg-side md:w-[320px]", car && hub === "bump" ? "hidden" : "flex")}>
          <div className="min-h-0 flex-1">
            {spaceId ? (
              <ErrorBoundary label="Server" onReset={() => useApp.setState({ spaceId: null, conversationId: null })}>
                <SpaceSidebar spaceId={spaceId} />
              </ErrorBoundary>
            ) : (
              <HomeSidebar />
            )}
          </div>
          <UserPanel />
        </aside>
      </div>

      {/* main */}
      <main className={cn("h-full min-w-0 flex-1 md:flex", mobileSidebar ? "hidden" : "flex")}>
        <div className="hub-enter flex h-full min-w-0 flex-1 flex-col bg-chat">
          <SiteNoticeBanner />
          <ErrorBoundary label="Main view" resetKey={hub ?? conversationId ?? "home"} onReset={() => useApp.setState({ hub: null, conversationId: null })}>
          {hub === "gram" ? (
            <NexusGram />
          ) : hub === "games" ? (
            <GamesHub />
          ) : hub === "bump" ? (
            <div className="fixed inset-0 z-40 bg-[#07060f]">
              <BumpHub immersive onBack={() => useApp.setState({ hub: null, appsTool: null })} />
            </div>
          ) : hub === "apps" ? (
            <AppsHub />
          ) : hub === "panel" ? (
            <DistributionPanelHub />
          ) : hub === "cutroom" || hub === "untitled" ? (
            <UntitledHub />
          ) : hub === "radio" ? (
            <RadioHub />
          ) : hub === "live" ? (
            <LiveHub />
          ) : hub === "pulse" ? (
            <PulseHub />
          ) : hub === "staff" ? (
            <StaffDesk />
          ) : hub === "updates" ? (
            <UpdatesHub />
          ) : hub === "music" ? (
            <MusicHub />
          ) : hub === "videos" ? (
            <VideosHub />
          ) : conversationId ? (
            <div className="relative flex h-full min-h-0 flex-1 flex-col">
              <ChatView key={conversationId} conversationId={conversationId} />
              {spaceId && <ChannelLockGate spaceId={spaceId} />}
            </div>
          ) : spaceId ? (
            <div className="chat-wallpaper grid flex-1 place-items-center">
              <EmptyState icon="💬" title="Pick a channel" body="Choose a channel on the left to start chatting." />
            </div>
          ) : (
            <FriendsView />
          )}
          </ErrorBoundary>
        </div>
        {showMembers && conversationId && !hub && !car && (
          <div className="hidden h-full w-[260px] shrink-0 border-l border-black/20 bg-side lg:block">
            <MemberList conversationId={conversationId} />
          </div>
        )}
      </main>

      <QuickSwitcher />
      <ShortcutsHub />
      <IncomingCall />
      <PersistentCallBar />
        <InvitePopup />
      <ProfileCard />
      <ReportDialog />
        <TermsGate />
      <UpdateReadyPill />
        <PushPrimer />
      <WhatsNew
        release={NEXUS_RELEASE}
        storageKey="nexus.seenRelease"
        openEvent="nexus-whats-new"
        onSeeAll={() => useApp.setState({ hub: "updates" })}
      />
      <Modals />
      <MessageBanner />
      <Toasts />
      <PartyDock />
      <GuideHost />
      <PhoneCommandHost />
      <EffectsLayer />
      <ButtonFxBoot />
      <WelcomeSplash name={welcomeName} />
    </div>
    </MaintenanceGate></ShieldGate>
  );
}
