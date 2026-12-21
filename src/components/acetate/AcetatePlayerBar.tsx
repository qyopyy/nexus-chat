"use client";

import { useEffect, useRef, useState } from "react";
import { ListMusic, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { updateMyProfile } from "@/lib/data";
import { recordListen } from "@/lib/acetate";
import { fmtTime } from "@/lib/acetateAudio";
import { useAcetatePlayer } from "@/lib/acetatePlayer";
import { EQ_FREQS, EQ_PRESETS, activeDynamics, effectiveGains, effectiveProfile, eqPreset, spatialImpulse, spatialImpulseSpec, suggestHeadphoneProfile, type HeadphoneProfileId } from "@/lib/audioEq";
import { classifyMicDevices } from "@/lib/microphone";
import { activeLyricIndex } from "@/lib/acetateLyrics";
import { useRecapRecorder } from "@/lib/acetateRecap";
import { useApp } from "@/store/app";
import { Waveform } from "./AcetateBits";
import ListenTogetherButton from "./ListenTogether";
import { useAcetateAccountSync } from "@/lib/acetateQueueSync";
import { queueMinutes } from "@/lib/pack35";

/** Persistent player for the signed-in Acetate library. Also publishes Nexus "listening to". */
export default function AcetatePlayerBar() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const outgoingRef = useRef<HTMLAudioElement>(null);
  const holdVolume = useRef(false);
  const queue = useAcetatePlayer((s) => s.queue);
  const index = useAcetatePlayer((s) => s.index);
  const playing = useAcetatePlayer((s) => s.playing);
  const current = useAcetatePlayer((s) => s.current);
  const seekTo = useAcetatePlayer((s) => s.seekTo);
  const repeat = useAcetatePlayer((s) => s.repeat);
  const shuffle = useAcetatePlayer((s) => s.shuffle);
  const volume = useAcetatePlayer((s) => s.volume);
  const rate = useAcetatePlayer((s) => s.rate);
  const queueOpen = useAcetatePlayer((s) => s.queueOpen);
  const eq = useAcetatePlayer((s) => s.eq);
  const eqOn = useAcetatePlayer((s) => s.eqOn);
  const eqPresetId = useAcetatePlayer((s) => s.eqPreset);
  const spatialOn = useAcetatePlayer((s) => s.spatialOn);
  const loudnessNorm = useAcetatePlayer((s) => s.loudnessNorm);
  const headphoneChoice = useAcetatePlayer((s) => s.headphoneProfile);
  const [eqOpen, setEqOpen] = useState(false);
  const [detectedProfile, setDetectedProfile] = useState<ReturnType<typeof suggestHeadphoneProfile>>(null);
  const profile = effectiveProfile(headphoneChoice, detectedProfile);
  const crossfadeOn = useAcetatePlayer((s) => s.crossfade > 0);
  const graph = useRef<{ filters: BiquadFilterNode[]; comp: DynamicsCompressorNode; makeup: GainNode; wet: GainNode } | null>(null);
  const item = queue[index] ?? null;
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const sleepUntil = useAcetatePlayer((s) => s.sleepUntil);
  const sleepEnd = useAcetatePlayer((s) => s.sleepEnd);
  const lyricLine = useRef<HTMLButtonElement>(null);
  useRecapRecorder(item, playing, current);
  useEffect(() => {
    lyricLine.current?.scrollIntoView({ block: "nearest" });
  }, [current, lyricsOpen, item?.key]);
  useAcetateAccountSync(!!useApp((s) => s.userId));
  const duration = item ? item.duration || audioRef.current?.duration || 0 : 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!item) {
      audio.pause();
      audio.removeAttribute("src");
      return;
    }
    if (audio.getAttribute("data-key") !== item.key) {
      const fade = useAcetatePlayer.getState().crossfade;
      const target = useAcetatePlayer.getState().volume;
      const outgoing = outgoingRef.current;
      const canFade = fade > 0 && outgoing && !!audio.src && !audio.paused;
      if (canFade && outgoing) {
        holdVolume.current = true;
        outgoing.src = audio.currentSrc || audio.src;
        outgoing.playbackRate = audio.playbackRate;
        try {
          outgoing.currentTime = audio.currentTime;
        } catch {
          /* the outgoing element may not have metadata yet */
        }
        outgoing.volume = target;
        void outgoing.play().catch(() => undefined);
        const started = performance.now();
        const step = () => {
          const p = Math.min(1, (performance.now() - started) / fade);
          audio.volume = target * p;
          outgoing.volume = target * (1 - p);
          if (p < 1) {
            requestAnimationFrame(step);
            return;
          }
          outgoing.pause();
          outgoing.removeAttribute("src");
          holdVolume.current = false;
          audio.volume = useAcetatePlayer.getState().volume;
        };
        requestAnimationFrame(step);
      } else {
        holdVolume.current = false;
      }
      const resume = Number(localStorage.getItem(`acetate:pos:${item.versionId}`) || 0);
      audio.src = item.url;
      audio.volume = canFade ? 0 : target;
      audio.setAttribute("data-key", item.key);
      if (resume > 1) audio.currentTime = resume;
    }
    if (playing) {
      void audio.play().catch(() => useAcetatePlayer.getState().setPlaying(false));
    } else {
      audio.pause();
    }
  }, [item, playing]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || seekTo == null) return;
    audio.currentTime = seekTo;
    useAcetatePlayer.getState().clearSeek();
    if (useAcetatePlayer.getState().playing) void audio.play().catch(() => undefined);
  }, [seekTo]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || holdVolume.current) return;
    audio.volume = volume;
    audio.playbackRate = rate;
  }, [volume, rate, item]);

  // Audio graph: element → 10-band EQ → compressor (preset glue / loudness
  // normalization) → makeup gain → speakers, with a convolver wet path for
  // spatial. Built once; every control below only moves node parameters, so
  // toggling anything never interrupts playback. EQ off = all gains 0 and
  // the compressor bypassed — the untouched original signal.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || graph.current) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const source = ctx.createMediaElementSource(audio);
    const nodes = EQ_FREQS.map((freq, i) => {
      const filter = ctx.createBiquadFilter();
      filter.type = i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
      filter.frequency.value = freq;
      filter.Q.value = 1;
      filter.gain.value = 0;
      return filter;
    });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = 0;
    comp.ratio.value = 1;
    const makeup = ctx.createGain();
    makeup.gain.value = 1;
    const convolver = ctx.createConvolver();
    const spec = spatialImpulse(44100);
    const impulse = ctx.createBuffer(2, spec.left.length, ctx.sampleRate);
    impulse.copyToChannel(spec.left as Float32Array<ArrayBuffer>, 0);
    impulse.copyToChannel(spec.right as Float32Array<ArrayBuffer>, 1);
    convolver.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0;
    source.connect(nodes[0]);
    nodes.forEach((node, i) => {
      if (i < nodes.length - 1) node.connect(nodes[i + 1]);
    });
    nodes[nodes.length - 1].connect(comp);
    comp.connect(makeup);
    makeup.connect(ctx.destination);
    makeup.connect(convolver);
    convolver.connect(wet);
    wet.connect(ctx.destination);
    graph.current = { filters: nodes, comp, makeup, wet };
  }, [item]);

  useEffect(() => {
    const g = graph.current;
    if (!g) return;
    const gains = eqOn ? effectiveGains(eq, profile) : eq.map(() => 0);
    g.filters.forEach((filter, i) => {
      filter.gain.value = gains[i] || 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eq, eqOn, profile.id]);

  useEffect(() => {
    const g = graph.current;
    if (!g) return;
    const dyn = eqOn ? activeDynamics(eqPresetId, loudnessNorm) : null;
    if (dyn) {
      g.comp.threshold.value = dyn.threshold;
      g.comp.knee.value = dyn.knee;
      g.comp.ratio.value = dyn.ratio;
      g.comp.attack.value = dyn.attack;
      g.comp.release.value = dyn.release;
      g.makeup.gain.value = Math.pow(10, dyn.makeupDb / 20);
    } else {
      g.comp.threshold.value = 0;
      g.comp.ratio.value = 1;
      g.makeup.gain.value = 1;
    }
  }, [eqOn, eqPresetId, loudnessNorm, item]);

  useEffect(() => {
    const g = graph.current;
    if (!g) return;
    g.wet.gain.value = spatialOn ? spatialImpulseSpec().wet : 0;
  }, [spatialOn, item]);

  // Suggest a headphone profile from already-known audio devices. Labels
  // only exist after a mic grant somewhere in Nexus, so this sharpens
  // after first voice use; it never asks for permission just to look.
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const devices = await navigator.mediaDevices?.enumerateDevices?.();
        if (dead || !devices) return;
        setDetectedProfile(suggestHeadphoneProfile(classifyMicDevices(devices)));
      } catch {
        /* detection is a suggestion only */
      }
    })();
    return () => {
      dead = true;
    };
  }, []);

  useEffect(() => {
    if (!playing || !item) return;
    void recordListen(item.trackId).catch(() => undefined);
  }, [playing, item]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (event.target as HTMLElement | null)?.isContentEditable) return;
      const player = useAcetatePlayer.getState();
      if (!player.queue.length) return;
      if (event.code === "Space") {
        event.preventDefault();
        player.toggle();
      } else if (event.code === "ArrowRight") {
        player.seek(player.current + 5);
      } else if (event.code === "ArrowLeft") {
        player.seek(Math.max(0, player.current - 5));
      } else if (event.key === "j" || event.key === "J") {
        player.next();
      } else if (event.key === "k" || event.key === "K") {
        player.prev();
      } else if (event.key === "m" || event.key === "M") {
        player.setVolume(player.volume > 0 ? 0 : 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const userId = useApp.getState().userId;
    if (!userId) return;
    if (!playing || !item) {
      const np = useApp.getState().profiles[userId]?.now_playing;
      if (np?.source === "acetate") void updateMyProfile({ now_playing: null }, true);
      return;
    }
    const push = () => {
      const at = useAcetatePlayer.getState().current;
      void updateMyProfile(
        {
          now_playing: {
            title: item.title,
            artist: item.artist || "Acetate",
            album: item.album,
            url: item.shareUrl || `${window.location.origin}/acetate/app`,
            image: null,
            at: new Date().toISOString(),
            source: "acetate",
            progress_ms: Math.round(at * 1000),
            duration_ms: item.duration ? Math.round(item.duration * 1000) : undefined,
          },
        },
        true,
      );
    };
    push();
    const timer = window.setInterval(push, 20000);
    return () => window.clearInterval(timer);
  }, [playing, item]);

  if (!item) return <audio ref={audioRef} preload="none" className="hidden" />;

  return (
    <div className="border-t border-[#3c342c] bg-[#1a1612]/95 px-3 pt-2 pb-safe-3 backdrop-blur">
      {queueOpen && (
        <div className="mb-2">
        <div className="mb-1 flex justify-end">
          <span className="mr-auto text-xs text-[#a3988c]">{queueMinutes(queue.map((row) => row.duration))} min in the queue</span>
          <button type="button" className="text-xs text-[#a3988c]" onClick={() => useAcetatePlayer.getState().clearQueue()}>Clear queue</button>
        </div>
        <ol className="max-h-36 space-y-1 overflow-y-auto">
          {queue.map((row, i) => (
            <li key={row.key} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${i === index ? "bg-[#2a241c] text-[#e4a15a]" : ""}`}>
              <button type="button" onClick={() => useAcetatePlayer.getState().playAt(i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <span className="w-5 text-xs text-[#a3988c]">{i + 1}</span>
                <span className="truncate">{row.title}</span>
                <span className="ml-auto shrink-0 text-xs text-[#a3988c]">{row.versionLabel}</span>
              </button>
              <button type="button" aria-label="Move up" disabled={i === 0} className="text-xs disabled:opacity-30" onClick={() => useAcetatePlayer.getState().moveAt(i, -1)}>Up</button>
              <button type="button" aria-label="Move down" disabled={i === queue.length - 1} className="text-xs disabled:opacity-30" onClick={() => useAcetatePlayer.getState().moveAt(i, 1)}>Down</button>
              <button type="button" aria-label="Play next" disabled={i === index || i === index + 1} className="text-xs disabled:opacity-30" onClick={() => useAcetatePlayer.getState().playNext(i)}>Next</button>
              <button type="button" className="text-xs text-[#d4653a]" onClick={() => useAcetatePlayer.getState().removeAt(i)}>
                Remove
              </button>
            </li>
          ))}
        </ol>
        </div>
      )}
      <audio ref={outgoingRef} preload="auto" className="hidden" />
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const player = useAcetatePlayer.getState();
          const t = e.currentTarget.currentTime;
          player.setCurrent(t);
          if (player.loopOn && player.loopA != null && player.loopB != null && t >= player.loopB) {
            player.seek(player.loopA);
          }
          if (player.sleepUntil && Date.now() >= player.sleepUntil) {
            player.setSleep(0);
            player.setPlaying(false);
          }
          if (item && Math.floor(t) % 5 === 0) {
            try {
              localStorage.setItem(`acetate:pos:${item.versionId}`, String(Math.floor(t)));
            } catch {
              /* private mode */
            }
          }
        }}
        onEnded={() => {
          const player = useAcetatePlayer.getState();
          if (player.sleepEnd) {
            player.setSleepEnd(false);
            player.setPlaying(false);
            return;
          }
          player.next();
        }}
      />
      {eqOpen && (
        <div className="mb-2 space-y-2 rounded-2xl bg-[#100e0c] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold tracking-wide text-[#f3eadf]">Equalizer &amp; audio</span>
            <button type="button" aria-pressed={eqOn} onClick={() => useAcetatePlayer.getState().toggleEq()} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${eqOn ? "bg-[#e4a15a] text-[#100e0c]" : "bg-white/10 text-[#a3988c]"}`}>
              {eqOn ? "On" : "Off — original sound"}
            </button>
            <span className="ml-auto text-[11px] text-[#a3988c]">{eqPresetId === "custom" ? "Custom curve" : eqPreset(eqPresetId).blurb}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EQ_PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => useAcetatePlayer.getState().applyEqPreset(p.id)} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${eqPresetId === p.id ? "bg-[#e4a15a] text-[#100e0c]" : "bg-white/10 text-[#f3eadf]"}`}>
                {p.label}
              </button>
            ))}
            <button type="button" onClick={() => useAcetatePlayer.getState().saveCustomEq()} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#f3eadf]">Save my curve</button>
            <button type="button" onClick={() => { if (!useAcetatePlayer.getState().loadCustomEq()) useAcetatePlayer.getState().applyEqPreset("flat"); }} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#f3eadf]">My curve</button>
          </div>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {EQ_FREQS.map((freq, i) => (
              <label key={freq} className="text-center text-[10px] text-[#a3988c]">
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={eq[i] || 0}
                  aria-label={`${freq} hertz`}
                  onChange={(e) => useAcetatePlayer.getState().setEqBand(i, Number(e.target.value))}
                  className="w-full accent-[#e4a15a]"
                />
                {freq >= 1000 ? `${freq / 1000}k` : freq}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2 text-[11px] text-[#a3988c]">
            <label className="flex items-center gap-1.5">
              Listening on
              <select
                value={headphoneChoice}
                onChange={(e) => useAcetatePlayer.getState().setHeadphoneProfile(e.target.value as HeadphoneProfileId)}
                className="rounded-full bg-white/10 px-2 py-1 font-semibold text-[#f3eadf] outline-none"
                aria-label="Headphone profile"
              >
                <option value="auto">Auto{detectedProfile ? ` — detected ${profile.label}` : ""}</option>
                <option value="airpods-pro">AirPods Pro</option>
                <option value="bluetooth">Bluetooth headphones</option>
                <option value="wired">Wired headphones</option>
                <option value="speaker">Phone / laptop speaker</option>
              </select>
            </label>
            <button type="button" aria-pressed={spatialOn} onClick={() => useAcetatePlayer.getState().toggleSpatial()} className={`rounded-full px-2.5 py-1 font-semibold ${spatialOn ? "bg-[#e4a15a] text-[#100e0c]" : "bg-white/10 text-[#f3eadf]"}`}>
              Spatial {spatialOn ? "on" : "off"}
            </button>
            <button type="button" aria-pressed={loudnessNorm} onClick={() => useAcetatePlayer.getState().toggleLoudnessNorm()} className={`rounded-full px-2.5 py-1 font-semibold ${loudnessNorm ? "bg-[#e4a15a] text-[#100e0c]" : "bg-white/10 text-[#f3eadf]"}`}>
              Loudness normalize {loudnessNorm ? "on" : "off"}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#a3988c]">
            {profile.blurb} Noise cancelling and transparency are set on your AirPods or iPhone (long-press the volume slider in Control Center) — iOS doesn&apos;t let any app or website switch them. Spatial here is a web room effect, not Apple&apos;s head-tracked spatial audio.
          </p>
        </div>
      )}
      <Waveform
        peaks={item.peaks}
        progress={duration ? current / duration : 0}
        onSeek={(ratio) => useAcetatePlayer.getState().seek(ratio * (duration || item.duration || 0))}
      />
      <div className="mt-1 flex items-center gap-3">
        {item.artUrl ? (
          <img src={item.artUrl} alt="" className="size-11 rounded-lg object-cover" />
        ) : (
          <span className="grid size-11 place-items-center rounded-lg bg-[#2a241c] font-serif text-[#e4a15a]">{item.title.slice(0, 1)}</span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{item.title}</div>
          <div className="truncate text-xs text-[#a3988c]">
            {item.versionLabel}
            {item.album ? ` · ${item.album}` : ""} · {fmtTime(current)} / {fmtTime(duration || item.duration)}
            {duration > current ? ` · −${fmtTime(duration - current)}` : ""}
          </div>
        </div>
        <button type="button" aria-label="Previous" onClick={() => useAcetatePlayer.getState().prev()} className="grid size-9 place-items-center rounded-full hover:bg-white/5">
          <SkipBack className="size-4" />
        </button>
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => useAcetatePlayer.getState().toggle()}
          className="grid size-11 place-items-center rounded-full bg-[#e4a15a] text-[#100e0c]"
        >
          {playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
        </button>
        <button type="button" aria-label="Next" onClick={() => useAcetatePlayer.getState().next()} className="grid size-9 place-items-center rounded-full hover:bg-white/5">
          <SkipForward className="size-4" />
        </button>
      </div>
      <div className="mt-1 flex items-center gap-1 text-[#a3988c]">
        <button type="button" aria-label={shuffle ? "Shuffle on" : "Shuffle off"} aria-pressed={shuffle} onClick={() => useAcetatePlayer.getState().toggleShuffle()} className={`grid size-8 place-items-center rounded-full ${shuffle ? "text-[#e4a15a]" : "hover:bg-white/5"}`}>
          <Shuffle className="size-3.5" />
        </button>
        <button type="button" aria-label={`Repeat ${repeat}`} onClick={() => useAcetatePlayer.getState().cycleRepeat()} className={`grid size-8 place-items-center rounded-full ${repeat === "off" ? "hover:bg-white/5" : "text-[#e4a15a]"}`}>
          {repeat === "one" ? <Repeat1 className="size-3.5" /> : <Repeat className="size-3.5" />}
        </button>
        <button type="button" onClick={() => useAcetatePlayer.getState().cycleRate()} className="rounded-full px-2 py-1 text-[11px] font-semibold hover:bg-white/5">
          {rate}×
        </button>
        <button type="button" onClick={() => useAcetatePlayer.getState().setCrossfade(useAcetatePlayer.getState().crossfade ? 0 : 800)} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${crossfadeOn ? "text-[#e4a15a]" : "hover:bg-white/5"}`}>
          Fade
        </button>
        <button type="button" onClick={() => setSleepOpen((open) => !open)} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${sleepUntil || sleepEnd ? "text-[#e4a15a]" : "hover:bg-white/5"}`}>
          {sleepEnd ? "End" : sleepUntil ? `${Math.max(1, Math.ceil((sleepUntil - Date.now()) / 60_000))}m` : "Sleep"}
        </button>
        <button type="button" aria-expanded={eqOpen} onClick={() => setEqOpen((open) => !open)} className={`rounded-full px-2 py-1 text-[11px] font-semibold ${eqOn || eqOpen ? "text-[#e4a15a]" : "hover:bg-white/5"}`}>
          EQ
        </button>
        <label className="ml-1 flex min-w-0 flex-1 items-center gap-2 text-[11px]">
          <span className="sr-only">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            aria-label="Volume"
            onChange={(e) => useAcetatePlayer.getState().setVolume(Number(e.target.value))}
            className="w-full accent-[#e4a15a]"
          />
        </label>
        {(item?.lyrics || item?.lyricCues?.length) ? (
          <button type="button" className={`rounded-full px-2 py-1 text-[11px] font-semibold ${lyricsOpen ? "text-[#e4a15a]" : "hover:bg-white/5"}`} onClick={() => setLyricsOpen((v) => !v)}>
            Lyrics
          </button>
        ) : null}
        <ListenTogetherButton />
        <button type="button" aria-label="Queue" aria-pressed={queueOpen} onClick={() => useAcetatePlayer.getState().toggleQueue()} className={`grid size-8 place-items-center rounded-full ${queueOpen ? "text-[#e4a15a]" : "hover:bg-white/5"}`}>
          <ListMusic className="size-3.5" />
        </button>
      </div>
      {sleepOpen && (
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" className="rounded-full bg-white/10 px-2 py-1 text-[11px]" onClick={() => useAcetatePlayer.getState().setSleep(0)}>Off</button>
          {[15, 30, 45, 60].map((minutes) => (
            <button key={minutes} type="button" className="rounded-full bg-white/10 px-2 py-1 text-[11px]" onClick={() => { useAcetatePlayer.getState().setSleep(minutes); setSleepOpen(false); }}>{minutes}m</button>
          ))}
          <button type="button" className="rounded-full bg-white/10 px-2 py-1 text-[11px]" onClick={() => { useAcetatePlayer.getState().setSleepEnd(true); setSleepOpen(false); }}>End of cut</button>
        </div>
      )}
      {lyricsOpen && item?.lyricCues && item.lyricCues.length > 0 && (
        <div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
          {item.lyricCues.map((cue, index) => {
            const active = activeLyricIndex(item.lyricCues ?? [], current) === index;
            return (
              <button
                key={`${cue.t}-${index}`}
                ref={active ? lyricLine : undefined}
                type="button"
                className={`block w-full text-left ${active ? "text-[#e4a15a]" : "text-[#a3988c]"}`}
                onClick={() => useAcetatePlayer.getState().seek(cue.t / 1000)}
              >
                {cue.line}
              </button>
            );
          })}
        </div>
      )}
      {lyricsOpen && !item?.lyricCues?.length && item?.lyrics && <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs text-[#f3eadf]">{item.lyrics}</pre>}
    </div>
  );
}
