"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Captions,
  Check,
  Circle,
  Ear,
  FlipHorizontal2,
  Gauge,
  Hand,
  Keyboard,
  LayoutGrid,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneCall,
  Sparkles,
  Square,
  SwitchCamera,
  UserRound,
} from "lucide-react";
import { useCaptions } from "./LiveCaptions";
import {
  canRecordCall,
  currentVoiceFxLabel,
  cycleNoiseMode,
  flipCamera,
  applyCoachHint,
  dismissCoachHint,
  myCallRank,
  noiseModeLabel,
  playSound,
  ringAgain,
  setCallLayout,
  setVoiceFxModel,
  startCallRecording,
  stopCallRecording,
  toggleHand,
  toggleMirrorSelf,
  toggleWhisper,
  updateSettings,
  useCall,
  voiceQualityLabel,
} from "@/lib/call";
import { useApp } from "@/store/app";
import { describeInput, formatTrackInfo } from "@/lib/inputDetect";
import { syncSharedQueue } from "@/lib/handQueue";
import { activePingSim, canUsePingTester, usePingSim } from "@/lib/pingSim";
import { PingTesterPanel } from "../PingTesterPanel";
import { VOICE_FX_MODELS, voiceFxModel } from "@/lib/voiceFxModels";
import { loadMySounds, loadPinnedSounds, resolveSoundById, useSounds } from "@/lib/soundboard";
import { cn } from "@/lib/utils";
import { addSpeaking, formatTalkTime, topSpeaker, type SpeakingTotals } from "@/lib/megaTools";

/**
 * Speaking history for this call (this device, this session): samples the
 * call store's speaking flags twice a second and totals talk time per
 * person. Shown in the More menu — a mini "who's been driving the call".
 */
export function SpeakingStats() {
  const profiles = useApp((s) => s.profiles);
  const me = useApp((s) => s.userId);
  const [, setTick] = useState(0);
  const totalsRef = useRef<SpeakingTotals>({});
  useEffect(() => {
    const SAMPLE_MS = 500;
    const t = setInterval(() => {
      const s = useCall.getState();
      let next = totalsRef.current;
      if (s.speaking && me) next = addSpeaking(next, me, SAMPLE_MS);
      for (const p of Object.values(s.participants)) {
        if (p.speaking) next = addSpeaking(next, p.id, SAMPLE_MS);
      }
      totalsRef.current = next;
      setTick((n) => n + 1);
    }, SAMPLE_MS);
    return () => clearInterval(t);
  }, [me]);
  const rows = Object.entries(totalsRef.current).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const top = topSpeaker(totalsRef.current);
  return (
    <div className="mt-1 border-t border-white/10 px-2 pt-2 pb-1">
      <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-white/50 uppercase">
        <AudioLines className="size-3.5" /> Speaking time · this call
      </div>
      {rows.length === 0 && <p className="mt-1 text-[12px] text-white/60">Nobody has spoken yet — totals build up as people talk.</p>}
      {rows.map(([id, ms]) => (
        <div key={id} className="mt-1 flex items-center justify-between text-[12px]">
          <span className="min-w-0 truncate text-white/80">
            {id === me ? "You" : (profiles[id]?.display_name ?? "Someone")}
            {top?.userId === id && rows.length > 1 ? " · top speaker" : ""}
          </span>
          <span className="shrink-0 font-semibold text-white/60 tabular-nums">{formatTalkTime(ms)}</span>
        </div>
      ))}
    </div>
  );
}

/** Compact quality + recording + layout tools for the call chrome */
export function CallStatusChips() {
  const quality = useCall((s) => s.callQuality);
  const ping = useCall((s) => s.callPingMs);
  const recording = useCall((s) => s.recording);
  const started = useCall((s) => s.recordingStartedAt);
  const noise = useCall((s) => s.settings.noiseMode);
  const clearActive = useCall((s) => s.clearActive);
  const vq = useCall((s) => s.settings.voiceQuality);
  const stereo = useCall((s) => s.settings.stereoStudio);
  const fx = useCall((s) => s.settings.voiceFx);
  const fxModel = useCall((s) => s.settings.voiceFxModel);
  const pingCfg = usePingSim((s) => s.config);
  const whisper = useCall((s) => !!s.settings.whisper);
  const model = useCall((s) => s.voiceModel);
  const micSilent = useCall((s) => s.micSilent);
  const coachHint = useCall((s) => s.coachHint);
  const selfMuted = useCall((s) => s.muted);
  const myId = useApp((s) => s.userId);
  const myHand = useCall((s) => s.myHand);
  const raisedKey = useCall((s) => Object.values(s.participants).filter((x) => x.hand).map((x) => x.id).sort().join(","));
  const profiles = useApp((s) => s.profiles);
  const raisedIds = [...(raisedKey ? raisedKey.split(",") : []), ...(myHand && myId ? [myId] : [])].sort();
  const handQueue = syncSharedQueue(raisedIds);
  const handNames = handQueue.map((id) => (id === myId ? "You" : (profiles[id]?.display_name ?? "Someone")));
  const handLabel = handNames.length
    ? `✋ Queue: ${handNames.slice(0, 3).map((n, i) => `${i + 1}. ${n}`).join(" · ")}${handNames.length > 3 ? ` +${handNames.length - 3}` : ""}`
    : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [recording]);
  // re-render as a ping-test run counts down / expires (chip below)
  useEffect(() => {
    if (!pingCfg) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pingCfg]);
  const myPingTest = activePingSim(now);
  const secs = recording && started ? Math.max(0, Math.floor((now - started) / 1000)) : 0;
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");

  return (
    // single row, chips never wrap or shrink — the stage header scrolls
    // this row horizontally instead of letting it crowd/wrap the header
    <div className="flex w-max items-center gap-1.5">
      {(quality || ping != null) && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide whitespace-nowrap tabular-nums",
            (quality ?? "good") === "good" ? "bg-ok/20 text-ok" : quality === "ok" ? "bg-idle/20 text-idle" : "bg-dnd/25 text-dnd",
          )}
          title="Voice call ping (round-trip) + link quality"
        >
          {ping != null ? `${ping} ms` : "…"}
          {quality ? ` · ${quality === "good" ? "Good" : quality === "ok" ? "Fair" : "Weak"}` : ""}
        </span>
      )}
      <span className="shrink-0 rounded-full bg-accent/25 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white/90" title="Opus bitrate">
        {voiceQualityLabel(vq)}
        {stereo && vq >= 320 ? " · stereo" : ""}
      </span>
      <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white/70" title="Noise processing">
        {noiseModeLabel(noise)}
        {noise === "ai" && clearActive === false ? " · fallback" : ""}
      </span>
      {fx && fx !== "off" && (
        <span className="shrink-0 rounded-full bg-[#a855f7]/30 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white/90" title="Voice changer">
          {currentVoiceFxLabel()}
          {fx === "custom" && model ? "" : ""}
        </span>
      )}
      {fxModel && fxModel !== "off" && (
        <span className="shrink-0 rounded-full bg-[#a855f7]/30 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white/90" title="Voice FX model">
          FX · {voiceFxModel(fxModel).label}
        </span>
      )}
      {myPingTest && (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0b232]/25 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-[#f0b232]"
          title="Your High-Ping Tester is running: your own readouts show the simulated latency. Only your connection is affected."
        >
          <Gauge className="size-3" /> Ping test +{myPingTest.addedMs} ms — only you
        </span>
      )}
      {whisper && (
        <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white/80">Whisper</span>
      )}
      {handLabel && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0b232]/25 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-[#f0b232]" title="Raised hands, in the order they went up">
          {handLabel}
        </span>
      )}
      {micSilent && !selfMuted && (
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0b232]/25 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-[#f0b232]"
          title="Your microphone is connected but Nexus hears (almost) nothing from it. Check the device itself, its hardware mute, or pick another input in Voice settings."
        >
          <MicOff className="size-3" /> Mic silent?
        </span>
      )}
      {coachHint && (
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#f0b232]/25 py-0.5 pr-1 pl-2 text-[10px] font-bold whitespace-nowrap text-[#f0b232]"
          title={coachHint.message}
        >
          Connection struggling?
          <button type="button" onClick={applyCoachHint} className="rounded-full bg-[#f0b232] px-1.5 py-px text-[10px] font-bold text-black hover:brightness-110">
            Low-bandwidth mode
          </button>
          <button type="button" onClick={dismissCoachHint} aria-label="Dismiss connection tip" className="rounded-full px-1 text-[10px] hover:bg-white/10">
            ✕
          </button>
        </span>
      )}
      {recording && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-dnd/30 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-white">
          <span className="size-1.5 animate-pulse rounded-full bg-dnd" /> REC {mm}:{ss}
        </span>
      )}
    </div>
  );
}

function PinnedSoundPads({ mobile }: { mobile?: boolean }) {
  const mine = useSounds((s) => s.mine);
  const [pins, setPins] = useState(() => loadPinnedSounds());
  useEffect(() => {
    void loadMySounds();
    const onFocus = () => setPins(loadPinnedSounds());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const sounds = pins.map((id) => resolveSoundById(id, mine)).filter(Boolean);
  if (!sounds.length) return null;
  if (mobile) {
    return (
      <>
        {sounds.map((s) => (
          <Mini key={s!.id} label={s!.emoji} onClick={() => void playSound(s!)}>
            <span className="text-lg leading-none">{s!.emoji}</span>
          </Mini>
        ))}
      </>
    );
  }
  return (
    <>
      {sounds.map((s) => (
        <Icon key={s!.id} title={`Play ${s!.name}`} onClick={() => void playSound(s!)}>
          <span className="text-base leading-none">{s!.emoji}</span>
        </Icon>
      ))}
    </>
  );
}

export function CallExtraControls({ mobile }: { mobile?: boolean }) {
  const layout = useCall((s) => s.layout);
  const recording = useCall((s) => s.recording);
  const video = useCall((s) => !!s.localCam);
  const avatarOn = useCall((s) => s.avatarOn);
  const alone = useCall((s) => Object.keys(s.participants).length === 0);

  if (mobile) {
    return (
      <div className="mb-2 flex flex-wrap items-center justify-center gap-3">
        <Mini label={layout === "gallery" ? "Gallery" : "Speaker"} onClick={() => setCallLayout(layout === "gallery" ? "speaker" : "gallery")}>
          {layout === "gallery" ? <LayoutGrid className="size-5" /> : <UserRound className="size-5" />}
        </Mini>
        {video && !avatarOn && (
          <Mini label="Flip" onClick={() => void flipCamera()}>
            <SwitchCamera className="size-5" />
          </Mini>
        )}
        {canRecordCall() && (
          <Mini
            label={recording ? "Stop" : "Record"}
            danger={recording}
            onClick={() => (recording ? stopCallRecording(true) : startCallRecording())}
          >
            {recording ? <Square className="size-5 fill-current" /> : <Circle className="size-5" />}
          </Mini>
        )}
        <Mini label="Noise" onClick={() => void cycleNoiseMode()}>
          <Sparkles className="size-5" />
        </Mini>
        <VoiceFxPicker mobile />
        <Mini label="Whisper" onClick={() => toggleWhisper()}>
          <MicOff className="size-5" />
        </Mini>
        <PinnedSoundPads mobile />
        {alone && (
          <Mini label="Ring" onClick={() => void ringAgain()}>
            <PhoneCall className="size-5" />
          </Mini>
        )}
      </div>
    );
  }

  // Desktop: the frequent two stay as buttons (layout, Voice FX); every
  // secondary action lives in the More menu so the control row stays one
  // tidy line instead of wrapping into a second row of small buttons.
  return (
    <div className="flex items-center gap-1.5">
      <Icon
        title={layout === "gallery" ? "Speaker view (G)" : "Gallery view (G)"}
        on={layout === "speaker"}
        onClick={() => setCallLayout(layout === "gallery" ? "speaker" : "gallery")}
      >
        {layout === "gallery" ? <LayoutGrid className="size-5" /> : <UserRound className="size-5" />}
      </Icon>
      <VoiceFxPicker />
      <PinnedSoundPads />
      <CallMoreMenu />
    </div>
  );
}

/**
 * "More" menu for the desktop call bar (1.44.0): the secondary call
 * actions that used to wrap the control row into a second line —
 * raise hand, push-to-talk, processing toggles, recording — plus a
 * live mic check (device name + level meter) and the shortcut list.
 */
function CallMoreMenu() {
  const [open, setOpen] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const captionsOn = useCaptions((s) => s.enabled);
  const setCaptions = useCaptions((s) => s.setEnabled);
  const hand = useCall((s) => s.myHand);
  const mode = useCall((s) => s.settings.mode);
  const echo = useCall((s) => s.settings.echoCancellation);
  const agc = useCall((s) => s.settings.autoGainControl);
  const noise = useCall((s) => s.settings.noiseMode);
  const mirror = useCall((s) => s.settings.mirrorSelf !== false);
  const whisper = useCall((s) => !!s.settings.whisper);
  const video = useCall((s) => !!s.localCam);
  const avatarOn = useCall((s) => s.avatarOn);
  const recording = useCall((s) => s.recording);
  const alone = useCall((s) => Object.keys(s.participants).length === 0);
  const inputLevel = useCall((s) => s.inputLevel);
  const micLabel = useCall((s) => s.micLabel);
  const micSilent = useCall((s) => s.micSilent);
  const micTrackInfo = useCall((s) => s.micTrackInfo);
  const micDesc = describeInput(micLabel, null);
  const micMeta = [micDesc.title, micDesc.kind !== "unknown" ? micDesc.kindLabel : null, formatTrackInfo(micTrackInfo)].filter(Boolean).join(" · ");
  const ptt = mode === "ptt";
  const levelPct = Math.min(100, (inputLevel / 0.2) * 100);

  const menu = open && (
    <div className="absolute bottom-full left-1/2 z-50 mb-2 max-h-[70dvh] w-72 -translate-x-1/2 overflow-y-auto rounded-2xl bg-[#1e1f22] p-1.5 shadow-2xl ring-1 ring-white/15">
      <p className="px-2 pt-1 pb-1.5 text-[11px] font-bold tracking-wide text-white/50 uppercase">More options</p>
      <MoreRow icon={<Hand className="size-4" />} label={hand ? "Lower hand" : "Raise hand"} on={hand} onClick={() => toggleHand()} />
      <MoreRow
        icon={<Mic className="size-4" />}
        label="Push to talk"
        hint={ptt ? "Hold Space to talk" : "Mic opens only while you hold Space"}
        on={ptt}
        onClick={() => void updateSettings(ptt ? { mode: "vad" } : { mode: "ptt", pttKey: "Space" })}
      />
      <MoreRow icon={<Sparkles className="size-4" />} label="Noise suppression" value={noiseModeLabel(noise)} onClick={() => void cycleNoiseMode()} />
      <MoreRow
        icon={<Captions className="size-4" />}
        label="Live captions (beta)"
        hint="Captions YOUR voice only, on this device — nothing is sent or saved"
        on={captionsOn}
        onClick={() => setCaptions(!captionsOn)}
      />
      <MoreRow icon={<Ear className="size-4" />} label="Echo cancellation" hint="Stops others hearing themselves via your speakers" on={echo} onClick={() => void updateSettings({ echoCancellation: !echo })} />
      <MoreRow icon={<AudioLines className="size-4" />} label="Auto-gain control" hint="Keeps your volume consistent" on={agc} onClick={() => void updateSettings({ autoGainControl: !agc })} />
      <MoreRow icon={<MicOff className="size-4" />} label="Whisper" hint="Send quietly without hard-muting (W)" on={whisper} onClick={() => toggleWhisper()} />
      {video && !avatarOn && <MoreRow icon={<FlipHorizontal2 className="size-4" />} label="Mirror my video" on={mirror} onClick={() => toggleMirrorSelf()} />}
      {video && !avatarOn && <MoreRow icon={<SwitchCamera className="size-4" />} label="Flip camera" onClick={() => void flipCamera()} />}
      {canRecordCall() && (
        <MoreRow
          icon={recording ? <Square className="size-4 fill-current" /> : <Circle className="size-4" />}
          label={recording ? "Stop & download recording" : "Record call audio"}
          value="Shift+R"
          onClick={() => (recording ? stopCallRecording(true) : startCallRecording())}
        />
      )}
      {alone && <MoreRow icon={<PhoneCall className="size-4" />} label="Ring again" onClick={() => void ringAgain()} />}
      <div className="mt-1 border-t border-white/10 px-2 pt-2 pb-1">
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-white/50 uppercase">
          <Mic className="size-3.5" /> Your microphone
        </div>
        <p className="mt-1 truncate text-[12px] text-white/75" title={micLabel || undefined}>
          {micLabel || "Not connected"}
        </p>
        {micLabel && micMeta && <p className="truncate text-[11px] text-white/45">{micMeta}</p>}
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="Microphone level">
          <div className={cn("h-full rounded-full transition-[width] duration-75", micSilent ? "bg-[#f0b232]" : "bg-ok")} style={{ width: `${levelPct}%` }} />
        </div>
        {micSilent && <p className="mt-1 text-[11px] text-[#f0b232]">No signal for a while — check the device or its hardware mute switch.</p>}
      </div>
      <SpeakingStats />
      {canUsePingTester(myCallRank()) && (
        <div className="mt-1 border-t border-white/10 pt-1">
          <div className="flex items-center gap-1.5 px-2 pt-1.5 text-[11px] font-bold tracking-wide text-white/50 uppercase">
            <Gauge className="size-3.5" /> High-Ping Tester · Founder
          </div>
          <PingTesterPanel rank={myCallRank()} compact />
        </div>
      )}
      <MoreRow icon={<Keyboard className="size-4" />} label="Keyboard shortcuts" value={showKeys ? "Hide" : "Show"} onClick={() => setShowKeys((v) => !v)} />
      {showKeys && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-2 pt-1 pb-2 text-[11px] text-white/60">
          {(
            [
              ["M", "Mute"],
              ["D", "Deafen"],
              ["V", "Camera"],
              ["H", "Raise hand"],
              ["G", "Layout"],
              ["F", "Voice FX"],
              ["W", "Whisper"],
              ["R", "Reaction"],
              ["Shift+R", "Record"],
              ["Space", "Push to talk"],
            ] as const
          ).map(([k, label]) => (
            <span key={k} className="flex items-center gap-1.5">
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/85">{k}</kbd>
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div className="relative">
      {menu}
      <Icon title="More call options" on={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal className="size-5" />
      </Icon>
    </div>
  );
}

function MoreRow({
  icon,
  label,
  hint,
  on,
  value,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  on?: boolean;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/10" aria-label={label}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/85">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-white">{label}</span>
        {hint && <span className="block truncate text-[11px] text-white/50">{hint}</span>}
      </span>
      {on !== undefined ? (
        <span className={cn("flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition", on ? "bg-ok" : "bg-white/20")}>
          <span className={cn("size-4 rounded-full bg-white transition", on && "translate-x-4")} />
        </span>
      ) : value ? (
        <span className="shrink-0 text-[11px] font-bold text-white/60">{value}</span>
      ) : null}
    </button>
  );
}

/**
 * Voice FX model picker — the AudioLines (voice-memo style) button in the
 * call chrome. Opens the model list; picking one applies it live to the
 * outgoing mic chain without dropping the call. Off by default.
 */
function VoiceFxPicker({ mobile }: { mobile?: boolean }) {
  const current = useCall((s) => s.settings.voiceFxModel) || "off";
  const [open, setOpen] = useState(false);
  const active = current !== "off";
  const menu = open && (
    <div className="absolute bottom-full left-1/2 z-50 mb-2 max-h-72 w-60 -translate-x-1/2 overflow-y-auto rounded-2xl bg-[#1e1f22] p-1.5 shadow-2xl ring-1 ring-white/15">
      <p className="px-2 pt-1 pb-1.5 text-[11px] font-bold tracking-wide text-white/50 uppercase">Voice FX model</p>
      {VOICE_FX_MODELS.map((m) => (
        <button
          key={m.id}
          onClick={() => {
            void setVoiceFxModel(m.id);
            setOpen(false);
          }}
          className={cn("flex w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left transition", m.id === current ? "bg-accent/25" : "hover:bg-white/10")}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold text-white">{m.label}</span>
            <span className="block truncate text-[11px] text-white/55">{m.blurb}</span>
          </span>
          {m.id === current && <Check className="mt-0.5 size-4 shrink-0 text-ok" />}
        </button>
      ))}
      <p className="px-2 pt-1.5 pb-1 text-[11px] text-white/45">Applies to your mic live. Remembered per microphone. Vocal presets (incl. Grammy Award Master for the Shure SM7B) live in Settings → Voice &amp; Video.</p>
    </div>
  );
  if (mobile) {
    return (
      <div className="relative">
        {menu}
        <Mini label="FX" onClick={() => setOpen((v) => !v)}>
          <AudioLines className="size-5" />
        </Mini>
      </div>
    );
  }
  return (
    <div className="relative">
      {menu}
      <Icon title={`Voice FX model: ${voiceFxModel(current).label} (F cycles)`} on={active} onClick={() => setOpen((v) => !v)}>
        <AudioLines className="size-5" />
      </Icon>
    </div>
  );
}

function Icon({
  children,
  title,
  onClick,
  on,
  off,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  on?: boolean;
  off?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        "grid size-10 place-items-center rounded-full transition",
        off ? "bg-white text-dnd hover:bg-white/90" : on ? "bg-ok/90 text-white" : "bg-[#2b2d31] text-white/85 hover:bg-[#3a3c42]",
      )}
    >
      {children}
    </button>
  );
}

function Mini({ children, label, onClick, danger }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1" aria-label={label}>
      <span className={cn("grid size-11 place-items-center rounded-full active:scale-90", danger ? "bg-dnd text-white" : "bg-white/15 text-white")}>{children}</span>
      <span className="text-[10px] font-medium text-white/75">{label}</span>
    </button>
  );
}
