"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, MessageCircle, Mic, MicOff, MonitorUp, RefreshCw, Video, VideoOff, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import LiveChatPanel, { LiveLike } from "@/components/live/LiveChatPanel";
import LiveShare from "@/components/live/LiveShare";
import { canLiveScreenShare, endLive, flipLiveCamera, goLive, leaveLive, toggleLiveCam, toggleLiveMic, toggleLiveScreen, useLive } from "@/lib/live";
import { compactCount, screenShareNote } from "@/lib/liveCore";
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
  const [title, setTitle] = useState("Live on Nexus Snap");
  const [front, setFront] = useState<Facing>("user");
  const [starting, setStarting] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const live = role === "host" && !!stream;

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
      await goLive({ title: title.trim() || "Live on Nexus Snap", category: "IRL", quality: "720p30", source: "camera", facing: front });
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
    await endLive();
    onClose();
  };

  const shareScreen = () => {
    if (!canLiveScreenShare()) return toast(screenShareNote(false, isMobileDevice()) ?? "", "error");
    void toggleLiveScreen();
  };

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
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-12 w-full rounded-2xl bg-white/10 px-4 text-base outline-none focus:ring-2 focus:ring-white/40" />
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold tracking-wide text-white/60 uppercase">Start with</span>
            <div className="grid grid-cols-2 gap-2">
              {(["user", "environment"] as Facing[]).map((f) => (
                <button key={f} type="button" onClick={() => setFront(f)} className={cn("h-12 rounded-2xl text-sm font-semibold", front === f ? "bg-white text-black" : "bg-white/10")}>
                  {f === "user" ? "Front camera" : "Back camera"}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-white/50">You can switch any time while live.</p>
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
