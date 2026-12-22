"use client";

import { useMemo, useRef, useState } from "react";
import { AudioWaveform, Copy, Download, Ear, FileText, Link2, Megaphone, Music2, Pause, Play } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import AppFrame from "./AppFrame";
import { box, btn, btnGhost, CopyBtn, field, label, useStored } from "./pro/kit";
import {
  LEASE_TIERS,
  buildCaptionPack,
  buildLeaseContract,
  cleanFanUrl,
  fanLinkShareText,
  slugifyTitle,
  FAN_PLATFORMS,
  type FanLink,
  type LeaseTierId,
} from "@/lib/creatorStudio";
import { POSTER_THEMES, computePeaks, mergeChannels } from "@/lib/musicEar";
import {
  CAPTION_HISTORY_KEY,
  LEASE_HISTORY_KEY,
  loadHistory,
  pushHistoryEntry,
  saveHistory,
  type HistoryEntry,
} from "@/lib/megaMusic";

/** Small device-local history list with re-copy, shared by the lease + caption tools. */
function HistoryList({ entries, onClear }: { entries: HistoryEntry[]; onClear: () => void }) {
  if (!entries.length) return null;
  return (
    <div className={box}>
      <div className="mb-2 flex items-center gap-2">
        <span className="text-sm font-bold">History <span className="font-normal text-sub">(this device)</span></span>
        <button onClick={onClear} className="ml-auto text-xs font-semibold text-rose-300">Clear</button>
      </div>
      <div className="space-y-1.5">
        {entries.map((e) => (
          <div key={e.at} className="flex items-center gap-2 rounded-lg bg-black/25 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{e.title}</span>
              <span className="block text-[11px] text-sub">{new Date(e.at).toLocaleString()}</span>
            </span>
            <CopyBtn text={e.body} className={btnGhost}>Re-copy</CopyBtn>
          </div>
        ))}
      </div>
    </div>
  );
}
import { EMPTY_EAR_SCORE, INTERVALS, earLevel, gradeAnswer, makeQuestion, midiFreq, midiName, type EarQuestion, type EarScore } from "@/lib/musicEar";

type P = { onBack: () => void; mobile?: boolean };

// ─────────────────────────── beat lease contracts ───────────────────────────

export function BeatLeaseApp({ onBack, mobile }: P) {
  const [producer, setProducer] = useState("");
  const [artist, setArtist] = useState("");
  const [beatTitle, setBeatTitle] = useState("");
  const [tier, setTier] = useState<LeaseTierId>("premium");
  const [price, setPrice] = useState("79");
  const [currency, setCurrency] = useState("USD");
  const [termYears, setTermYears] = useState(3);
  const [share, setShare] = useState(50);
  const contract = useMemo(
    () =>
      buildLeaseContract({
        producer,
        artist,
        beatTitle,
        tier,
        price,
        currency,
        date: new Date().toISOString().slice(0, 10),
        termYears,
        producerShare: share,
      }),
    [producer, artist, beatTitle, tier, price, currency, termYears, share],
  );
  const [leaseHistory, setLeaseHistory] = useState<HistoryEntry[]>(() => loadHistory(LEASE_HISTORY_KEY));
  const rememberLease = () => {
    const entry: HistoryEntry = {
      title: `${beatTitle || "Untitled beat"} — ${LEASE_TIERS.find((t) => t.id === tier)?.name ?? tier} · ${artist || "no artist yet"}`,
      body: contract,
      at: Date.now(),
    };
    const next = pushHistoryEntry(leaseHistory, entry);
    setLeaseHistory(next);
    saveHistory(LEASE_HISTORY_KEY, next);
  };
  const download = () => {
    rememberLease();
    const blob = new Blob([contract], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slugifyTitle(beatTitle || "beat")}-lease.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return (
    <AppFrame title="Beat lease contracts" Icon={FileText} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><span className={label}>Producer name</span><input value={producer} onChange={(e) => setProducer(e.target.value)} placeholder="MA Beats" className={field} /></div>
          <div><span className={label}>Artist name</span><input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist" className={field} /></div>
          <div><span className={label}>Beat title</span><input value={beatTitle} onChange={(e) => setBeatTitle(e.target.value)} placeholder="Midnight Phonk" className={field} /></div>
          <div><span className={label}>Price</span><div className="flex gap-2"><input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className={field} /><input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 4))} className={cn(field, "w-20")} /></div></div>
        </div>
        <span className={cn(label, "mt-4")}>Tier</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {LEASE_TIERS.map((t) => (
            <button key={t.id} onClick={() => setTier(t.id)} className={cn("rounded-xl px-3 py-2 text-left ring-1", tier === t.id ? "bg-accent/20 ring-accent" : "bg-black/25 ring-white/10")}>
              <span className="block text-sm font-bold">{t.name}</span>
              <span className="block text-xs text-sub">{t.tagline}</span>
            </button>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><span className={label}>Term (years): {termYears}</span><input type="range" min={1} max={10} value={termYears} onChange={(e) => setTermYears(Number(e.target.value))} className="w-full accent-[#5865f2]" /></div>
          <div><span className={label}>Producer publishing: {share}%</span><input type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(Number(e.target.value))} className="w-full accent-[#5865f2]" /></div>
        </div>
      </div>
      <div className={box}>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-sm font-bold">Contract preview</span>
          <span className="ml-auto flex gap-2">
            <CopyBtn text={contract} className={btnGhost}>Copy</CopyBtn>
            <button onClick={download} className={btn}><Download className="mr-1 inline size-4" />Download .txt</button>
          </span>
        </div>
        <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-black/30 p-3 font-mono text-xs leading-relaxed">{contract}</pre>
        <p className="mt-2 text-xs text-sub">Plain-language template, not legal advice — get a lawyer to check it before big releases. Downloading a contract also saves it to the history below so you can re-copy it later.</p>
      </div>
      <HistoryList entries={leaseHistory} onClear={() => { setLeaseHistory([]); saveHistory(LEASE_HISTORY_KEY, []); }} />
    </AppFrame>
  );
}

// ─────────────────────────── caption + hashtag pack ─────────────────────────

export function CaptionPackApp({ onBack, mobile }: P) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [genre, setGenre] = useState("phonk");
  const [mood, setMood] = useState("");
  const [platform, setPlatform] = useState<"instagram" | "tiktok" | "x" | "youtube">("instagram");
  const [date, setDate] = useState("");
  const [outNow, setOutNow] = useState(true);
  const pack = useMemo(() => buildCaptionPack({ title, artist, genre, mood, platform, releaseDate: date, outNow }), [title, artist, genre, mood, platform, date, outNow]);
  const [captionHistory, setCaptionHistory] = useState<HistoryEntry[]>(() => loadHistory(CAPTION_HISTORY_KEY));
  const rememberPack = () => {
    if (!pack.full) return;
    const next = pushHistoryEntry(captionHistory, {
      title: `${title || "Untitled"} — ${artist || "no artist"} · ${platform}`,
      body: pack.full,
      at: Date.now(),
    });
    setCaptionHistory(next);
    saveHistory(CAPTION_HISTORY_KEY, next);
    toast("Pack saved to history (this device)", "success");
  };
  return (
    <AppFrame title="Caption + hashtag pack" Icon={Megaphone} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><span className={label}>Track title</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="NOVA" className={field} /></div>
          <div><span className={label}>Artist</span><input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Martin" className={field} /></div>
          <div><span className={label}>Genre</span>
            <select value={genre} onChange={(e) => setGenre(e.target.value)} className={field}>
              {["phonk", "rap", "trap", "drill", "techno", "house", "pop", "rock"].map((g) => <option key={g} value={g}>{g}</option>)}
            </select></div>
          <div><span className={label}>Mood (optional)</span><input value={mood} onChange={(e) => setMood(e.target.value)} placeholder="dark" className={field} /></div>
          <div><span className={label}>Release date (if upcoming)</span><input value={date} onChange={(e) => setDate(e.target.value)} placeholder="Dec 31" className={field} /></div>
          <div><span className={label}>Platform</span>
            <select value={platform} onChange={(e) => setPlatform(e.target.value as typeof platform)} className={field}>
              <option value="instagram">Instagram</option><option value="tiktok">TikTok</option><option value="x">X</option><option value="youtube">YouTube</option>
            </select></div>
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={() => setOutNow(true)} className={outNow ? btn : btnGhost}>Out now</button>
          <button onClick={() => setOutNow(false)} className={!outNow ? btn : btnGhost}>Coming soon</button>
        </div>
      </div>
      {pack.captions.map((c, i) => (
        <div key={i} className={box}>
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-sm">{c}</p>
            <CopyBtn text={c} className={btnGhost}><Copy className="size-4" /></CopyBtn>
          </div>
        </div>
      ))}
      <div className={box}>
        <div className="mb-2 flex items-center gap-2"><span className="text-sm font-bold">Hashtags ({pack.hashtags.length})</span><CopyBtn text={pack.hashtags.join(" ")} className={cn(btnGhost, "ml-auto")}>Copy tags</CopyBtn></div>
        <p className="text-sm text-accent">{pack.hashtags.join(" ")}</p>
        {pack.full && <><div className="mb-2 mt-4 flex items-center gap-2"><span className="text-sm font-bold">Ready to paste</span><span className="ml-auto flex gap-2"><button onClick={rememberPack} className={btnGhost}>Save to history</button><CopyBtn text={pack.full} className={btnGhost}>Copy all</CopyBtn></span></div><pre className="whitespace-pre-wrap rounded-xl bg-black/30 p-3 text-sm">{pack.full}</pre></>}
      </div>
      <HistoryList entries={captionHistory} onClear={() => { setCaptionHistory([]); saveHistory(CAPTION_HISTORY_KEY, []); }} />
    </AppFrame>
  );
}

// ───────────────────────────── fan-link builder ─────────────────────────────

type FanDraft = { title: string; artist: string; links: Record<string, string> };

export function FanLinkApp({ onBack, mobile }: P) {
  const [draft, setDraft] = useStored<FanDraft>("fanlink.draft", { title: "", artist: "", links: {} });
  const slug = slugifyTitle(draft.title || "track");
  const valid: FanLink[] = FAN_PLATFORMS.flatMap((p) => {
    const url = cleanFanUrl(p.id, draft.links[p.id] ?? "");
    return url ? [{ platform: p.id, url }] : [];
  });
  const invalid = FAN_PLATFORMS.filter((p) => (draft.links[p.id] ?? "").trim() && !cleanFanUrl(p.id, draft.links[p.id]));
  const share = fanLinkShareText(draft.title || "Untitled", draft.artist || "Artist", slug, valid);
  return (
    <AppFrame title="Fan-link builder" Icon={Link2} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><span className={label}>Track title</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={field} placeholder="NOVA" /></div>
          <div><span className={label}>Artist</span><input value={draft.artist} onChange={(e) => setDraft({ ...draft, artist: e.target.value })} className={field} placeholder="Martin" /></div>
        </div>
        <p className="mt-3 text-sm text-sub">Your fan page lives at <span className="font-mono text-txt">nexusproject.cc/l/{slug}</span> — paste each platform link and Nexus checks it points at the right service.</p>
      </div>
      <div className={box}>
        <div className="space-y-3">
          {FAN_PLATFORMS.map((p) => {
            const bad = invalid.some((x) => x.id === p.id);
            return (
              <div key={p.id}>
                <span className={label}>{p.name} <span className="normal-case text-faint">({p.hostHint})</span></span>
                <input value={draft.links[p.id] ?? ""} onChange={(e) => setDraft({ ...draft, links: { ...draft.links, [p.id]: e.target.value } })} placeholder={`https://${p.hostHint}/…`} className={cn(field, bad && "ring-2 ring-rose-500")} />
                {bad && <p className="mt-1 text-xs text-rose-300">That link doesn't look like a {p.name} URL.</p>}
              </div>
            );
          })}
        </div>
      </div>
      <div className={box}>
        <div className="mb-2 flex items-center gap-2"><span className="text-sm font-bold">{valid.length} platform{valid.length === 1 ? "" : "s"} ready</span><CopyBtn text={share} className={cn(btnGhost, "ml-auto")}>Copy share text</CopyBtn></div>
        <pre className="whitespace-pre-wrap rounded-xl bg-black/30 p-3 text-sm">{share}</pre>
        <p className="mt-2 text-xs text-sub">Tip: your Link-in-bio page (Apps → Link bio) can carry this fan link as its top button.</p>
      </div>
    </AppFrame>
  );
}

// ─────────────────────────── waveform poster maker ──────────────────────────

export function WaveformPosterApp({ onBack, mobile }: P) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [themeId, setThemeId] = useState("midnight");
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [fileName, setFileName] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const theme = POSTER_THEMES.find((t) => t.id === themeId) ?? POSTER_THEMES[0];

  const draw = (pk: number[] | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, W, H);
    const bars = pk ?? Array.from({ length: 96 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.7)));
    const mid = H * 0.52;
    const bw = W / bars.length;
    ctx.fillStyle = theme.bar;
    bars.forEach((v, i) => {
      const h = Math.max(3, v * H * 0.52);
      ctx.fillRect(i * bw + bw * 0.18, mid - h / 2, bw * 0.64, h);
    });
    ctx.fillStyle = theme.text;
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText((title || "UNTITLED").toUpperCase().slice(0, 26), 48, 84);
    ctx.fillStyle = theme.sub;
    ctx.font = "600 26px system-ui, sans-serif";
    ctx.fillText(artist || "Artist", 48, 124);
    ctx.font = "500 20px system-ui, sans-serif";
    ctx.fillText("nexusproject.cc", 48, H - 36);
  };

  const load = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      const audio = await ctx.decodeAudioData(buf);
      const channels: Float32Array[] = [];
      for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
      const pk = computePeaks(mergeChannels(channels), 96);
      setPeaks(pk);
      setFileName(file.name);
      draw(pk);
      void ctx.close();
    } catch {
      toast("Couldn't decode that audio file", "error");
    }
  };

  const download = () => {
    draw(peaks);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${slugifyTitle(title || "track")}-poster.png`;
    a.click();
  };

  return (
    <AppFrame title="Waveform poster maker" Icon={AudioWaveform} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><span className={label}>Track title</span><input value={title} onChange={(e) => { setTitle(e.target.value); }} onBlur={() => draw(peaks)} className={field} placeholder="NOVA" /></div>
          <div><span className={label}>Artist</span><input value={artist} onChange={(e) => setArtist(e.target.value)} onBlur={() => draw(peaks)} className={field} placeholder="Martin" /></div>
        </div>
        <span className={cn(label, "mt-4")}>Theme</span>
        <div className="flex flex-wrap gap-2">
          {POSTER_THEMES.map((t) => (
            <button key={t.id} onClick={() => { setThemeId(t.id); setTimeout(() => draw(peaks), 0); }} className={cn("rounded-full px-3 py-1.5 text-xs font-bold ring-1", themeId === t.id ? "ring-accent" : "ring-white/15")} style={{ background: t.bg, color: t.text }}>{t.name}</button>
          ))}
        </div>
        <span className={cn(label, "mt-4")}>Audio file (decoded on this device only)</span>
        <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} className="text-sm text-sub" />
        {fileName && <p className="mt-1 text-xs text-sub">Waveform from {fileName}</p>}
        {!fileName && <p className="mt-1 text-xs text-sub">No file yet — the preview uses a demo wave. Pick a file for the real one.</p>}
      </div>
      <div className={box}>
        <canvas ref={canvasRef} width={1080} height={1080} className="w-full rounded-xl" />
        <button onClick={download} className={cn(btn, "mt-3")}><Download className="mr-1 inline size-4" />Download poster PNG</button>
      </div>
    </AppFrame>
  );
}

// ─────────────────────────────── ear training ───────────────────────────────

function tone(freq: number, at: number, dur = 0.7) {
  const AC = window.AudioContext;
  const ctx = toneCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
  gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(ctx.currentTime + at);
  osc.stop(ctx.currentTime + at + dur + 0.05);
  void AC;
}
let sharedCtx: AudioContext | null = null;
function toneCtx(): AudioContext {
  if (!sharedCtx) sharedCtx = new AudioContext();
  if (sharedCtx.state === "suspended") void sharedCtx.resume();
  return sharedCtx;
}

export function EarTrainerApp({ onBack, mobile }: P) {
  const [q, setQ] = useState<EarQuestion | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useStored<EarScore>("eartrain.score", EMPTY_EAR_SCORE);
  const [session, setSession] = useState<EarScore>(EMPTY_EAR_SCORE);
  const [playing, setPlaying] = useState(false);

  const play = (qq: EarQuestion) => {
    setPlaying(true);
    tone(midiFreq(qq.rootMidi), 0);
    tone(midiFreq(qq.targetMidi), 0.85);
    setTimeout(() => setPlaying(false), 1700);
  };
  const next = () => {
    const qq = makeQuestion(Math.random);
    setQ(qq);
    setPicked(null);
    play(qq);
  };
  const answer = (semitones: number) => {
    if (!q || picked !== null) return;
    setPicked(semitones);
    const right = semitones === q.interval.semitones;
    setScore((s) => gradeAnswer(s, right));
    setSession((s) => gradeAnswer(s, right));
  };
  return (
    <AppFrame title="Ear training" Icon={Ear} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <p className="text-sm text-sub">Hear two notes, name the interval. Pair it with the Instrument tuner (Apps → Tuner) for the full ear + pitch workout. All-time: {score.correct}/{score.asked} · best streak {score.best} · {earLevel(score)}</p>
        {!q ? (
          <button onClick={next} className={cn(btn, "mt-3")}><Play className="mr-1 inline size-4" />Start drilling</button>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-3">
              <button onClick={() => play(q)} disabled={playing} className={btnGhost}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />} Replay</button>
              <span className="text-sm text-sub">Root: <b className="text-txt">{midiName(q.rootMidi)}</b> · direction: {q.direction} · session {session.correct}/{session.asked} (streak {session.streak})</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {q.choices.map((c) => {
                const state = picked === null ? "" : c.semitones === q.interval.semitones ? "bg-emerald-500/25 ring-emerald-400" : c.semitones === picked ? "bg-rose-500/25 ring-rose-400" : "opacity-60";
                return (
                  <button key={c.semitones} onClick={() => answer(c.semitones)} className={cn("rounded-xl bg-black/25 px-3 py-2.5 text-sm font-semibold ring-1 ring-white/10", state)}>
                    {c.name} <span className="text-sub">({c.short})</span>
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className="mt-3 flex items-center gap-3">
                <p className="text-sm">{picked === q.interval.semitones ? "✅ Correct" : `❌ It was ${q.interval.name}`} — {midiName(q.rootMidi)} → {midiName(q.targetMidi)}</p>
                <button onClick={next} className={cn(btn, "ml-auto")}>Next</button>
              </div>
            )}
          </>
        )}
      </div>
      <div className={box}>
        <p className="flex items-center gap-2 text-sm font-bold"><Music2 className="size-4" /> Interval cheat sheet</p>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-sub sm:grid-cols-3">
          {INTERVALS.map((i) => <span key={i.semitones}>{i.short} — {i.name}</span>)}
        </div>
        <p className="mt-2 text-xs text-sub">Reference: root A4 = 440 Hz. Headphones help — phone speakers hide the low roots.</p>
      </div>
    </AppFrame>
  );
}
