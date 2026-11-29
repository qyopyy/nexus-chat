"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, MessageCircle, Mic, MicOff, MonitorUp, RefreshCw, Video, VideoOff, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import LiveChatPanel, { LiveLike } from "@/components/live/LiveChatPanel";
import LiveShare from "@/components/live/LiveShare";
import { canLiveScreenShare, endLive, flipLiveCamera, goLive, leaveLive, setLiveChatOn, toggleLiveCam, toggleLiveMic, toggleLiveScreen, useLive } from "@/lib/live";
import { compactCount, liveLink, screenShareNote } from "@/lib/liveCore";
import { LIVE_CATEGORIES, formatElapsed, loadSetup, saveSetup, streamSummary, type Summary } from "@/lib/liveExtras";
import { useWakeLock } from "@/lib/useWakeLock";
import { isMobileDevice } from "@/lib/vavatar";
import type { Facing } from "@/lib/liveCore";

/** Go live from Nexus Snap: pick a title, start, share the link; flip cameras, share the screen, run the chat. */
export default function SnapLive({ onClose }: { onClose: () => void }) {
  const stream = useLive((s) => s.stream);
  const role = useLive((s) => s.role);
  const cam = useLive((s) => s.localCam);
  const screen = useLive((s) => s.localScreen);
  const viewers = useLive((s) => s.viewers);
  const micOn = useLive((s) => s.micOn);
  const camOn = useLive((s) => s.camOn);
  const screenOn = useLive((s) => s.screenOn);
  const facing = useLive((s) => s.facing);
  const canFlip = useLive((s) => s.canFlip);
  const [setup, setSetup] = useState(() => loadSetup());
  const title = setup.title;
  const front: Facing = setup.facing;
  const patch = (p: Partial<typeof setup>) => setSetup((s0) => ({ ...s0, ...p }));
  const [summary, setSummary] = useState<Summary | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const live = role === "host" && !!stream;
  useWakeLock(live);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => !document.hidden && setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  // a viewing session from elsewhere would clash with the camera
  useEffect(() => {
    if (useLive.getState().role === "viewer") leaveLive();
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const src = screenOn && screen ? screen : cam;
    if (v.srcObject !== src) v.srcObject = src;
    void v.play().catch(() => {});
  }, [cam, screen, screenOn, live]);

  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const clean = { ...setup, title: setup.title.trim() || "Live on Nexus Snap" };
      saveSetup(clean);
      await goLive({ title: clean.title, category: clean.category, quality: clean.sharp ? "1080p30" : "720p30", source: "camera", facing: clean.facing });
      const st = useLive.getState().stream;
      if (st && !clean.chatOn) void setLiveChatOn(false);
      if (st && clean.copyLink) {
        try {
          await navigator.clipboard.writeText(liveLink(window.location.origin, st.id));
          toast("Link copied. Paste it anywhere to invite people.", "success");
        } catch {
          /* the Copy button is right there */
        }
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't go live", "error");
    } finally {
      setStarting(false);
    }
  };

  const end = async () => {
    if (!confirmEnd) {
      setConfirmEnd(true);
      setTimeout(() => setConfirmEnd(false), 3500);
      return;
    }
    const st = useLive.getState();
    const snap = st.stream ? streamSummary({ startedAt: st.stream.started_at, peak: Math.max(st.stream.viewer_peak ?? 0, st.viewers), likes: st.stream.like_count ?? 0, messages: st.chat.filter((m) => !m.deleted_at).length }) : null;
    await endLive();
    if (snap) setSummary(snap);
    else onClose();
  };

  const shareScreen = () => {
    if (!canLiveScreenShare()) return toast(screenShareNote(false, isMobileDevice()) ?? "", "error");
    void toggleLiveScreen();
  };

  if (summary && !live) {
    return (
      <div className="absolute inset-0 z-[70] grid place-items-center bg-black/95 p-6 text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="w-full max-w-sm text-center">
          <h2 className="text-2xl font-extrabold">Stream ended</h2>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {[
              ["Time live", summary.duration],
              ["Most watching", compactCount(summary.peak)],
              ["Likes", compactCount(summary.likes)],
              ["Messages", compactCount(summary.messages)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/10 p-4">
                <div className="text-2xl font-bold tabular-nums">{v}</div>
                <div className="text-xs text-white/60">{k}</div>
              </div>
            ))}
          </div>
          <button type="button" onClick={onClose} className="mt-6 h-12 w-full rounded-full bg-white text-base font-bold text-black active:scale-[.98]">
            Done
          </button>
        </div>
      </div>
    );
  }

  if (!live) {
    return (
      <div className="absolute inset-0 z-[70] flex flex-col bg-black/95 text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-lg font-bold">Go live</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-white/10 active:scale-95">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-6">
          <p className="text-sm text-white/70">Stream from your camera to anyone with your link. They can chat and send likes while you talk.</p>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold tracking-wide text-white/60 uppercase">Title</span>
            <input value={title} onChange={(e) => patch({ title: e.target.value })} maxLength={120} className="h-12 w-full rounded-2xl bg-white/10 px-4 text-base outline-none focus:ring-2 focus:ring-white/40" />
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold tracking-wide text-white/60 uppercase">Start with</span>
            <div className="grid grid-cols-2 gap-2">
              {(["user", "environment"] as Facing[]).map((f) => (
                <button key={f} type="button" onClick={() => patch({ facing: f })} className={cn("h-12 rounded-2xl text-sm font-semibold", front === f ? "bg-white text-black" : "bg-white/10")}>
                  {f === "user" ? "Front camera" : "Back camera"}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-white/50">You can switch any time while live.</p>
          </div>
          <div>
            <span className="mb-1 block text-xs font-semibold tracking-wide text-white/60 uppercase">Topic</span>
            <div className="flex flex-wrap gap-2">
              {LIVE_CATEGORIES.map((c) => (
                <button key={c} type="button" onClick={() => patch({ category: c })} className={cn("h-10 rounded-full px-4 text-sm font-semibold", setup.category === c ? "bg-white text-black" : "bg-white/10")}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1 block text-xs font-semibold tracking-wide text-white/60 uppercase">Picture quality</span>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => patch({ sharp: false })} className={cn("h-12 rounded-2xl text-sm font-semibold", !setup.sharp ? "bg-white text-black" : "bg-white/10")}>
                Saves data (720p)
              </button>
              <button type="button" onClick={() => patch({ sharp: true })} className={cn("h-12 rounded-2xl text-sm font-semibold", setup.sharp ? "bg-white text-black" : "bg-white/10")}>
                Sharp (1080p)
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Toggle label="Allow chat" on={setup.chatOn} onChange={(v) => patch({ chatOn: v })} />
            <Toggle label="Copy my link when I go live" on={setup.copyLink} onChange={(v) => patch({ copyLink: v })} />
          </div>
          <button type="button" onClick={() => void start()} disabled={starting} className="h-14 w-full rounded-full bg-rose-600 text-base font-extrabold tracking-wide text-white active:scale-[.98] disabled:opacity-60">
            {starting ? "Starting…" : "GO LIVE"}
          </button>
          <p className="text-xs leading-relaxed text-white/45">
            Viewers connect to your phone directly, so keep Snap open and on a good connection. Very large audiences need a streaming service; this is built for a group of friends and followers.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-[70] flex flex-col bg-black text-white" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <video ref={video} playsInline muted autoPlay className={cn("absolute inset-0 size-full object-cover", facing === "user" && !screenOn && "-scale-x-100", screenOn && "object-contain")} />
      {!camOn && !screenOn && <div className="absolute inset-0 grid place-items-center bg-neutral-900 text-white/60">Camera is off</div>}

      <div className="relative z-10 flex items-center gap-2 px-3 py-2">
        <span className="rounded-md bg-rose-600 px-2 py-1 text-xs font-extrabold tracking-wider">LIVE</span>
        <span className="flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold">
          <Eye className="size-3.5" /> {compactCount(viewers)}
        </span>
        <span className="rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold tabular-nums" aria-label="Time live">
          {formatElapsed(now - Date.parse(stream.started_at))}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold drop-shadow">{stream.title}</span>
        <button
          type="button"
          onClick={() => void end()}
          className={cn("h-10 rounded-full px-4 text-sm font-bold active:scale-95", confirmEnd ? "bg-rose-600 text-white" : "bg-black/55 text-white")}
        >
          {confirmEnd ? "Tap again to end" : "End"}
        </button>
      </div>

      <div className="relative z-10 mt-auto space-y-2 px-3 pb-3">
        <div className="pointer-events-none absolute right-3 bottom-full mb-1 flex flex-col items-center gap-2">
          <div className="pointer-events-auto flex flex-col items-center gap-2">
            {canFlip && (
              <RoundBtn label="Switch camera" onClick={() => void flipLiveCamera()}>
                <RefreshCw className="size-5" />
              </RoundBtn>
            )}
            <RoundBtn label={micOn ? "Mute" : "Unmute"} off={!micOn} onClick={toggleLiveMic}>
              {micOn ? <Mic className="size-5" /> : <MicOff className="size-5" />}
            </RoundBtn>
            <RoundBtn label={camOn ? "Camera off" : "Camera on"} off={!camOn} onClick={toggleLiveCam}>
              {camOn ? <Video className="size-5" /> : <VideoOff className="size-5" />}
            </RoundBtn>
            <RoundBtn label={screenOn ? "Stop sharing screen" : "Share screen"} on={screenOn} onClick={shareScreen}>
              <MonitorUp className="size-5" />
            </RoundBtn>
            <RoundBtn label={chatOpen ? "Hide chat" : "Show chat"} on={chatOpen} onClick={() => setChatOpen((v) => !v)}>
              <MessageCircle className="size-5" />
            </RoundBtn>
            <LiveLike />
          </div>
        </div>
        <LiveShare streamId={stream.id} title={stream.title} />
        {chatOpen && <LiveChatPanel maxHeight="30dvh" />}
      </div>
    </div>
  );
}

function RoundBtn({ children, label, onClick, on, off }: { children: React.ReactNode; label: string; onClick: () => void; on?: boolean; off?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn("grid size-11 place-items-center rounded-full text-white active:scale-90", on ? "bg-white text-black" : off ? "bg-rose-600" : "bg-black/45")}
    >
      {children}
    </button>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex h-12 w-full items-center justify-between rounded-2xl bg-white/10 px-4 text-sm font-semibold">
      {label}
      <span className={cn("relative h-6 w-11 rounded-full transition-colors", on ? "bg-emerald-500" : "bg-white/25")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-all", on ? "left-[22px]" : "left-0.5")} />
      </span>
    </button>
  );
}
