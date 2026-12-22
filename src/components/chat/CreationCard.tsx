"use client";

import { useState } from "react";
import { BadgeCheck, Download, Flag, Play } from "lucide-react";
import {
  CREATION_KINDS,
  decodeCreation,
  loadCreations,
  loadReportedCreations,
  reportCreation,
  saveCreations,
  scoreQuiz,
  type Creation,
  type PollPackData,
  type QuizData,
  type SoundPackData,
  type StickerData,
  type ThemeData,
  type ToneSpec,
} from "@/lib/creations";
import { createPoll } from "@/lib/polls";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";

/** Play a sound-pack tone with the built-in synth (no audio files). */
export function playTone(tone: ToneSpec) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone.wave;
    osc.frequency.value = tone.freq;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + tone.ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + tone.ms / 1000);
    osc.onended = () => void ctx.close();
  } catch {
    /* audio unavailable */
  }
}

function QuizPlay({ data }: { data: QuizData }) {
  const [answers, setAnswers] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const score = scoreQuiz(data, answers);
  if (done) {
    return (
      <div className="text-sm">
        <div className="font-bold">You scored {score.correct}/{score.total} 🎉</div>
        <button type="button" className="mt-1 text-xs font-semibold text-accent" onClick={() => { setAnswers([]); setDone(false); }}>
          Play again
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5">
      {data.questions.map((q, qi) => (
        <div key={qi}>
          <div className="text-sm font-semibold">{qi + 1}. {q.q}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {q.options.map((o, oi) => (
              <button
                key={oi}
                type="button"
                onClick={() => setAnswers((a) => { const n = [...a]; n[qi] = oi; return n; })}
                className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", answers[qi] === oi ? "bg-accent text-white" : "bg-black/25 hover:bg-black/35")}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        type="button"
        disabled={answers.filter((a) => a !== undefined).length < data.questions.length}
        onClick={() => setDone(true)}
        className="self-start rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
      >
        Finish quiz
      </button>
    </div>
  );
}

/** A shared Community Creation inside a chat: preview, play/use, import, report. */
export default function CreationCard({ encoded, conversationId }: { encoded: string; conversationId: string }) {
  const [creation] = useState<Creation | null>(() => decodeCreation(encoded));
  const [reported, setReported] = useState(() => (creation ? loadReportedCreations().includes(creation.id) : false));
  const [imported, setImported] = useState(false);

  if (!creation) {
    return <div className="rounded-xl bg-black/20 px-3 py-2 text-sm opacity-70">This creation couldn&apos;t be read (it may be from a newer Nexus).</div>;
  }
  if (reported) {
    return <div className="rounded-xl bg-black/20 px-3 py-2 text-sm opacity-70">Creation hidden — you reported it on this device.</div>;
  }
  const kindMeta = CREATION_KINDS.find((k) => k.id === creation.kind);

  const doImport = () => {
    const mine = loadCreations();
    if (!mine.some((c) => c.id === creation.id)) saveCreations([creation, ...mine]);
    setImported(true);
    toast("Saved to your Creations", "success");
  };

  const doReport = () => {
    reportCreation(creation.id);
    setReported(true);
    toast("Reported — hidden on this device", "info");
  };

  return (
    <div className="w-[min(20rem,78vw)] rounded-2xl bg-black/25 p-3 ring-1 ring-white/10">
      <div className="flex items-start gap-2">
        <span className="text-2xl" aria-hidden>{kindMeta?.emoji ?? "🧩"}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-bold">
            <span className="truncate">{creation.name}</span>
            {creation.official && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#f0b232]/20 px-1.5 py-0.5 text-[10px] font-black text-[#f0b232]">
                <BadgeCheck className="size-3" /> OFFICIAL
              </span>
            )}
          </div>
          <div className="text-xs opacity-70">{kindMeta?.label} · by {creation.authorName}</div>
        </div>
      </div>

      <div className="mt-2.5">
        {creation.kind === "theme" && (
          <div className="flex gap-1.5" aria-label="Theme colours">
            {[(creation.data as ThemeData).accent, (creation.data as ThemeData).bg, (creation.data as ThemeData).panel].map((c, i) => (
              <span key={i} className="h-8 flex-1 rounded-lg ring-1 ring-white/15" style={{ background: c }} title={c} />
            ))}
          </div>
        )}
        {creation.kind === "stickers" && <div className="text-2xl leading-snug">{(creation.data as StickerData).emojis.join(" ")}</div>}
        {creation.kind === "soundpack" && (
          <div className="flex flex-wrap gap-1.5">
            {(creation.data as SoundPackData).tones.map((t, i) => (
              <button key={i} type="button" onClick={() => playTone(t)} className="inline-flex items-center gap-1 rounded-full bg-black/30 px-3 py-1.5 text-xs font-semibold hover:bg-black/40">
                <Play className="size-3" /> {t.label}
              </button>
            ))}
          </div>
        )}
        {creation.kind === "quiz" && <QuizPlay data={creation.data as QuizData} />}
        {creation.kind === "pollpack" && (
          <div className="flex flex-col gap-1.5">
            {(creation.data as PollPackData).polls.map((p, i) => (
              <button
                key={i}
                type="button"
                className="rounded-xl bg-black/30 px-3 py-2 text-left text-sm hover:bg-black/40"
                onClick={() => void createPoll(conversationId, p.q, p.options, false, 24).then(() => toast("Poll started", "success")).catch(() => toast("Couldn't start that poll here", "error"))}
              >
                <span className="font-semibold">{p.q}</span>
                <span className="block text-xs opacity-70">{p.options.join(" · ")} — tap to start this poll</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={doImport} disabled={imported} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50">
          <Download className="size-3.5" /> {imported ? "In your Creations" : "Import"}
        </button>
        <button type="button" onClick={doReport} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold opacity-70 hover:opacity-100" aria-label="Report this creation">
          <Flag className="size-3.5" /> Report
        </button>
      </div>
    </div>
  );
}
