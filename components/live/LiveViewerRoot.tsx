"use client";

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Eye, Maximize, MessageCircle, Minimize, PictureInPicture2, Share2, Volume2, VolumeX } from "lucide-react";
import { supabase, isConfigured } from "@/lib/supabase";
import { useApp } from "@/store/app";
import { loadProfiles } from "@/lib/data";
import AuthScreen from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import Toasts from "@/components/ui/Toasts";
import LiveChatPanel, { LiveLike } from "./LiveChatPanel";
import { leaveLive, toggleLiveLike, useLive, watchLive } from "@/lib/live";
import { VIEWER_MUTED_KEY, formatElapsed, loadFlag, saveFlag } from "@/lib/liveExtras";
import { useWakeLock } from "@/lib/useWakeLock";
import { liveLink } from "@/lib/liveCore";
import { compactCount } from "@/lib/liveCore";

type Info = { id: string; title: string; status: "live" | "ended"; likes: number; host: string; host_username: string };

/** Public watch page (/live/<id>): the stream's title shows to anyone; video and chat need a free Nexus account. */
export default function LiveViewerRoot({ id }: { id: string }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [auth, setAuth] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isConfigured) return;
    void supabase.rpc("live_public", { p_id: id }).then(({ data }) => setInfo((data as Info | null) ?? null));
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [id]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    useApp.setState({ userId, bootstrapped: false });
    void (async () => {
      await loadProfiles([userId]);
      if (cancelled) return;
      useApp.setState({ bootstrapped: true });
      try {
        await watchLive(id);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Couldn't open this stream");
      }
    })();
    return () => {
      cancelled = true;
      leaveLive();
    };
  }, [userId, id]);

  if (!isConfigured) return <SetupScreen />;
  if (session === undefined || info === undefined) return <Shell><div className="size-10 animate-spin rounded-full border-4 border-white/70 border-t-transparent" /></Shell>;
  if (!session && auth) return <AuthScreen initialMode="login" />;
  if (!info) return <Shell><Message title="Stream not found" text="This link isn't valid, or the stream was removed." /></Shell>;

  if (!session) {
    return (
      <Shell>
        <Message
          title={info.title}
          text={info.status === "live" ? `${info.host} is live right now.` : "This stream has ended."}
          badge={info.status === "live" ? "LIVE" : undefined}
        >
          {info.status === "live" && (
            <button type="button" onClick={() => setAuth(true)} className="mt-5 h-12 rounded-full bg-white px-8 text-base font-bold text-black active:scale-95">
              Sign in to watch
            </button>
          )}
          <p className="mt-3 text-xs text-white/50">A free Nexus account lets you watch, chat and send likes.</p>
        </Message>
      </Shell>
    );
  }

  return <Player err={err} info={info} />;
}

function Player({ err, info }: { err: string | null; info: Info }) {
  const stream = useLive((s) => s.stream);
  const remote = useLive((s) => s.remote);
  const viewers = useLive((s) => s.viewers);
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMutedState] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lastTap = useRef(0);
  const ended = stream?.status === "ended" || (!stream && info.status === "ended");
  const canPip = typeof document !== "undefined" && "pictureInPictureEnabled" in document && (document as Document & { pictureInPictureEnabled: boolean }).pictureInPictureEnabled;
  const canFull = typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
  useWakeLock(!ended && !!remote);

  // sound stays the way the viewer left it (browsers still need one tap the first time)
  const setMuted = (v: boolean | ((m: boolean) => boolean)) =>
    setMutedState((m) => {
      const n = typeof v === "function" ? v(m) : v;
      saveFlag(VIEWER_MUTED_KEY, n);
      return n;
    });
  useEffect(() => {
    setMutedState(loadFlag(VIEWER_MUTED_KEY, true));
  }, []);
  useEffect(() => {
    const t = setInterval(() => !document.hidden && setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const h = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };
  const pip = () => {
    const v = video.current;
    if (!v) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
    else void v.requestPictureInPicture().catch(() => {});
  };
  const share = async () => {
    const url = liveLink(window.location.origin, info.id);
    try {
      if (navigator.share) await navigator.share({ title: stream?.title ?? info.title, url });
      else await navigator.clipboard.writeText(url);
    } catch {
      /* cancelled */
    }
  };
  // double-tap the picture to send a like
  const tapVideo = () => {
    const t = Date.now();
    if (t - lastTap.current < 320 && !useLive.getState().liked) void toggleLiveLike();
    lastTap.current = t;
  };

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (v.srcObject !== remote) v.srcObject = remote;
    void v.play().catch(() => {});
  }, [remote]);

  if (err) return <Shell><Message title="Can't watch" text={err} /></Shell>;

  return (
    <div className="fixed inset-0 flex flex-col bg-black text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <video ref={video} playsInline autoPlay muted={muted} onClick={tapVideo} className="absolute inset-0 size-full object-contain" />
      {!remote && !ended && (
        <div className="absolute inset-0 grid place-items-center text-sm text-white/70">
          <div className="text-center">
            <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-4 border-white/60 border-t-transparent" />
            Connecting to {info.host}…
          </div>
        </div>
      )}
      {ended && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-black/80 p-6 text-center">
          <div>
            <h2 className="text-xl font-bold">Stream ended</h2>
            <p className="mt-1 text-sm text-white/65">Thanks for watching {info.host}.</p>
            <a href="/" className="mt-5 inline-block rounded-full bg-white px-6 py-3 text-sm font-bold text-black">Open Nexus</a>
          </div>
        </div>
      )}
      <div className="relative z-10 flex items-center gap-2 px-3 py-2">
        {!ended && <span className="rounded-md bg-rose-600 px-2 py-1 text-xs font-extrabold tracking-wider">LIVE</span>}
        <span className="flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold">
          <Eye className="size-3.5" /> {compactCount(viewers)}
        </span>
        {!ended && stream?.started_at && (
          <span className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold tabular-nums" aria-label="Live for">
            {formatElapsed(now - Date.parse(stream.started_at))}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold drop-shadow">{stream?.title ?? info.title}</div>
          <div className="truncate text-xs text-white/70">{info.host}</div>
        </div>
        <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"} className="grid size-11 place-items-center rounded-full bg-black/50 active:scale-95">
          {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
      </div>
      {muted && remote && !ended && (
        <button type="button" onClick={() => setMuted(false)} className="relative z-10 mx-auto mt-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
          Tap to turn sound on
        </button>
      )}
      <div className="relative z-10 mt-auto px-3 pb-3">
        <div className="pointer-events-none absolute right-3 bottom-full mb-1">
          <div className="pointer-events-auto flex flex-col items-center gap-2">
            {canFull && (
              <SideBtn label={full ? "Exit full screen" : "Full screen"} onClick={toggleFull}>
                {full ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
              </SideBtn>
            )}
            {canPip && (
              <SideBtn label="Picture in picture" onClick={pip}>
                <PictureInPicture2 className="size-5" />
              </SideBtn>
            )}
            <SideBtn label="Share link" onClick={() => void share()}>
              <Share2 className="size-5" />
            </SideBtn>
            <SideBtn label={chatOpen ? "Hide chat" : "Show chat"} on={chatOpen} onClick={() => setChatOpen((v) => !v)}>
              <MessageCircle className="size-5" />
            </SideBtn>
            <LiveLike />
          </div>
        </div>
        {chatOpen && <LiveChatPanel maxHeight="32dvh" />}
      </div>
      <Toasts />
    </div>
  );
}

function SideBtn({ label, onClick, on, children }: { label: string; onClick: () => void; on?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`grid size-11 place-items-center rounded-full active:scale-90 ${on ? "bg-white text-black" : "bg-black/45 text-white"}`}>
      {children}
    </button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 grid place-items-center overflow-y-auto bg-black p-6 text-white">{children}</div>;
}

function Message({ title, text, badge, children }: { title: string; text: string; badge?: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-sm text-center">
      {badge && <span className="mb-3 inline-block rounded-md bg-rose-600 px-2 py-1 text-xs font-extrabold tracking-wider">{badge}</span>}
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-white/70">{text}</p>
      {children}
    </div>
  );
}
