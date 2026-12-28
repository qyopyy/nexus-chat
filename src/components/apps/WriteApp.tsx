"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Eraser, History, Lightbulb, Mail, PenLine, Sparkles, SpellCheck, Square, Trash2, Volume2, Wand2 } from "lucide-react";
import AppFrame from "./AppFrame";
import {
  addWriteHistory,
  analyzeText,
  applyAllIssues,
  applyIssue,
  checkText,
  dailyGoalProgress,
  diffWords,
  loadWriteHistory,
  REWRITE_MODES,
  WRITE_HISTORY_KEY,
  type RewriteModeId,
  type WriteHistoryEntry,
  type WriteIssue,
} from "@/lib/writeCheck";
import { reviewWithAi, rewriteWithAi, writeAiReady, type AiReviewIssue } from "@/lib/writeAi";
import { templateText, WRITE_TEMPLATES } from "@/lib/writeTemplates";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { resolveVoiceLang } from "@/lib/voiceTyping";

const KIND_STYLES: Record<WriteIssue["kind"], string> = {
  spelling: "bg-red-500/15 text-red-300",
  grammar: "bg-amber-500/15 text-amber-300",
  punctuation: "bg-sky-500/15 text-sky-300",
  capitalization: "bg-violet-500/15 text-violet-300",
  clarity: "bg-emerald-500/15 text-emerald-300",
  style: "bg-pink-500/15 text-pink-300",
};

type RewriteResult = { mode: string; source: string; text: string; note?: string };

export default function WriteApp({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const [text, setText] = useState("");
  const [showMarks, setShowMarks] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [result, setResult] = useState<RewriteResult | null>(null);
  const [aiIssues, setAiIssues] = useState<AiReviewIssue[] | null>(null);
  const [history, setHistory] = useState<WriteHistoryEntry[]>([]);
  // Daily word goal (1.95.0): counts words in texts polished today.
  const [dailyGoal, setDailyGoal] = useState(() => {
    try {
      const n = Number(localStorage.getItem("nexus.write.dailyGoal"));
      return [250, 500, 1000, 2000].includes(n) ? n : 500;
    } catch {
      return 500;
    }
  });
  const goalProgress = useMemo(() => dailyGoalProgress(history, dailyGoal, Date.now()), [history, dailyGoal]);
  const [copied, setCopied] = useState<string | null>(null);
  // Read aloud (1.93.0): the device's own speech synthesis reads the
  // draft back — handy for catching what your eyes skip. Hidden where
  // the browser/shell has no speechSynthesis at all.
  const voiceLang = usePrefs((s) => s.voiceLang);
  const [speaking, setSpeaking] = useState(false);
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;
  useEffect(() => () => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* noop */
    }
  }, []);
  const toggleSpeak = () => {
    if (!ttsSupported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = resolveVoiceLang(voiceLang, typeof navigator !== "undefined" ? navigator.language : null);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  };

  const issues = useMemo(() => checkText(text), [text]);
  const fixable = useMemo(() => issues.filter((i) => i.suggestion !== null), [issues]);
  const stats = useMemo(() => analyzeText(text), [text]);

  useEffect(() => {
    try {
      setHistory(loadWriteHistory(localStorage.getItem(WRITE_HISTORY_KEY)));
    } catch {
      setHistory([]);
    }
  }, []);

  function saveHistory(next: WriteHistoryEntry[]) {
    setHistory(next);
    try {
      localStorage.setItem(WRITE_HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* private mode — history just won't persist */
    }
  }

  function pushHistory(mode: string, resultText: string) {
    saveHistory(addWriteHistory(history, { at: Date.now(), mode, result: resultText }));
  }

  async function copyOut(value: string, tag: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(tag);
      window.setTimeout(() => setCopied((c) => (c === tag ? null : c)), 1200);
    } catch {
      /* clipboard unavailable */
    }
  }

  async function runRewrite(mode: RewriteModeId) {
    if (!text.trim() || busy) return;
    setAiNote(null);
    if (mode === "fix") {
      const fixed = applyAllIssues(text, issues);
      if (fixed === text) {
        setResult(null);
        setAiNote("Nothing to fix — the on-device checker found no fixable issues in this text.");
        return;
      }
      setResult({ mode: "Fix grammar only", source: text, text: fixed, note: "Fixed on this device — your words and meaning kept." });
      pushHistory("Fix grammar only", fixed);
      return;
    }
    setBusy(mode);
    const r = await rewriteWithAi(text, mode);
    setBusy(null);
    if (!r.ok) {
      setResult(null);
      setAiNote(r.message);
      return;
    }
    const label = REWRITE_MODES.find((m) => m.id === mode)?.label ?? mode;
    setResult({ mode: label, source: text, text: r.text });
    pushHistory(label, r.text);
  }

  /** The quick flow: local grammar fix first, then an AI professional pass when available. */
  async function polishMessage() {
    if (!text.trim() || busy) return;
    setAiNote(null);
    setBusy("polish");
    const fixed = applyAllIssues(text, issues);
    const r = await rewriteWithAi(fixed, "professional");
    setBusy(null);
    if (r.ok) {
      setResult({ mode: "Polish my message", source: text, text: r.text, note: "Grammar fixed on-device, then polished by Nexus AI." });
      pushHistory("Polish my message", r.text);
      return;
    }
    if (fixed !== text) {
      setResult({ mode: "Polish my message", source: text, text: fixed, note: "Grammar fixed on this device. The AI tone polish isn't available right now, so this is the on-device result." });
      pushHistory("Polish my message", fixed);
      return;
    }
    setResult(null);
    setAiNote(r.reason === "unavailable" ? r.message : "Nothing to fix on-device, and the AI polish didn't come back. Please try again.");
  }

  async function runReview() {
    if (!text.trim() || busy) return;
    setBusy("review");
    setAiNote(null);
    const r = await reviewWithAi(text);
    setBusy(null);
    if (!r.ok) {
      setAiIssues(null);
      setAiNote(r.message);
      return;
    }
    setAiIssues(r.issues);
    if (r.issues.length === 0) setAiNote("The AI review found nothing to flag in this text.");
  }

  function applyAiIssue(issue: AiReviewIssue) {
    const at = text.indexOf(issue.quote);
    if (at < 0) return;
    setText(text.slice(0, at) + issue.suggestion + text.slice(at + issue.quote.length));
    setAiIssues((list) => (list ? list.filter((i) => i !== issue) : list));
  }

  const marked = useMemo(() => {
    if (!showMarks || !text) return null;
    const ranges = issues.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
    const parts: { text: string; issue: boolean }[] = [];
    let cursor = 0;
    for (const issue of ranges) {
      if (issue.start < cursor) continue;
      if (issue.start > cursor) parts.push({ text: text.slice(cursor, issue.start), issue: false });
      parts.push({ text: text.slice(issue.start, issue.end), issue: true });
      cursor = issue.end;
    }
    if (cursor < text.length) parts.push({ text: text.slice(cursor), issue: false });
    return parts;
  }, [issues, showMarks, text]);

  const diff = useMemo(() => (result ? diffWords(result.source, result.text) : null), [result]);
  const aiReady = text.trim().length > 0 && text.length <= 6000;
  // Server AI probe (1.110.0): null = still asking, false = not set up
  // on this server. AI modes disable up front with an explanation
  // instead of failing one click at a time; on-device modes never gate.
  const [serverAi, setServerAi] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void writeAiReady().then((ready) => {
      if (live) setServerAi(ready);
    });
    return () => {
      live = false;
    };
  }, []);
  const aiDown = serverAi === false;

  return (
    <AppFrame title="Nexus Write" Icon={SpellCheck} iconClass="text-[#57f287]" mobile={mobile} onBack={onBack} wide>
      <p className="text-sm text-sub">
        A professional writing assistant that lives in Nexus. Grammar, spelling and clarity checks run <strong className="text-txt">on this device</strong> as you type.
        Tone rewrites use Nexus AI when the server has it configured — when it doesn't, everything on-device keeps working and the app says so.
      </p>

      {/* ── Editor ─────────────────────────────────────────── */}
      <section className="space-y-2 rounded-2xl bg-side p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-bold"><PenLine className="size-4" /> Editor</span>
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", issues.length ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300")}>
            {issues.length === 0 ? (text.trim() ? "No issues found" : "Start writing") : `${issues.length} issue${issues.length > 1 ? "s" : ""} · ${fixable.length} fixable`}
          </span>
          <div className="ml-auto flex flex-wrap gap-1.5">
            <button onClick={() => setShowMarks((v) => !v)} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", showMarks ? "bg-accent text-white" : "bg-white/10 hover:bg-white/15")}>
              Marks {showMarks ? "on" : "off"}
            </button>
            <button onClick={() => setText(applyAllIssues(text, issues))} disabled={!fixable.length} className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40">
              Apply all fixes
            </button>
            <button onClick={() => void copyOut(text, "editor")} disabled={!text} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/15 disabled:opacity-40">
              {copied === "editor" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
            </button>
            {ttsSupported && (
              <button onClick={toggleSpeak} disabled={!text.trim()} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/15 disabled:opacity-40" aria-label={speaking ? "Stop reading aloud" : "Read my draft aloud"}>
                {speaking ? <Square className="size-3.5" /> : <Volume2 className="size-3.5" />} {speaking ? "Stop" : "Listen"}
              </button>
            )}
            <button onClick={() => { setText(""); setResult(null); setAiIssues(null); setAiNote(null); }} disabled={!text} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-dnd hover:bg-white/15 disabled:opacity-40">
              <Eraser className="size-3.5" /> Clear
            </button>
          </div>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={9}
          placeholder="Type or paste your email, message or draft here — checks happen as you type…"
          className="w-full resize-y rounded-xl border border-white/10 bg-input px-3 py-2.5 leading-relaxed outline-none focus:border-accent"
        />
        {marked && (
          <div className="rounded-xl border border-white/[.06] bg-black/20 px-3 py-2.5 leading-relaxed whitespace-pre-wrap break-words" aria-label="Text with issues marked">
            {marked.map((p, i) =>
              p.issue ? (
                <mark key={i} className="rounded-sm bg-amber-400/25 px-0.5 text-inherit underline decoration-amber-400 decoration-wavy underline-offset-4">{p.text}</mark>
              ) : (
                <span key={i}>{p.text}</span>
              ),
            )}
          </div>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        {/* ── Issues ─────────────────────────────────────────── */}
        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold"><Lightbulb className="size-4" /> Suggestions</h3>
          {issues.length === 0 && (
            <p className="rounded-xl bg-side px-3 py-2.5 text-sm text-sub">{text.trim() ? "Nothing to flag — this text reads clean to the on-device checker." : "Issues and one-tap fixes will appear here as you write."}</p>
          )}
          {issues.map((issue) => (
            <div key={issue.id} className="space-y-1 rounded-xl bg-side px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", KIND_STYLES[issue.kind])}>{issue.kind}</span>
                <span className="text-sm font-semibold">{issue.title}</span>
                {issue.suggestion !== null && (
                  <button onClick={() => setText(applyIssue(text, issue))} className="ml-auto rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white">
                    Apply fix
                  </button>
                )}
              </div>
              <p className="text-sm text-sub">{issue.message}</p>
              {issue.suggestion !== null && (
                <p className="text-sm">
                  <span className="text-dnd line-through">{issue.original || "␣"}</span> <span className="text-sub">→</span> <span className="font-semibold text-emerald-300">{issue.suggestion}</span>
                </p>
              )}
            </div>
          ))}

          {aiIssues !== null && aiIssues.length > 0 && (
            <div className="space-y-2 pt-1">
              <h4 className="flex items-center gap-1.5 text-sm font-bold"><Sparkles className="size-4" /> AI review</h4>
              {aiIssues.map((issue, i) => {
                const found = text.includes(issue.quote);
                return (
                  <div key={i} className="space-y-1 rounded-xl border border-accent/25 bg-side px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide", KIND_STYLES[issue.kind] ?? KIND_STYLES.grammar)}>{issue.kind}</span>
                      <button onClick={() => applyAiIssue(issue)} disabled={!found} className="ml-auto rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40">
                        {found ? "Apply fix" : "Text changed"}
                      </button>
                    </div>
                    <p className="text-sm text-sub">{issue.explanation}</p>
                    <p className="text-sm"><span className="text-dnd line-through">{issue.quote}</span> <span className="text-sub">→</span> <span className="font-semibold text-emerald-300">{issue.suggestion}</span></p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ── Insights ───────────────────────────────────────── */}
        <section className="space-y-2">
          <h3 className="text-sm font-bold">Insights</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["Words", stats.words],
              ["Characters", stats.characters],
              ["Sentences", stats.sentences],
              ["Reading time", stats.words === 0 ? "0s" : stats.readingSeconds < 60 ? `${stats.readingSeconds}s` : `${Math.floor(stats.readingSeconds / 60)}m ${stats.readingSeconds % 60}s`],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-xl bg-side px-3 py-2.5">
                <div className="text-xs font-semibold text-sub">{label}</div>
                <div className="text-lg font-bold">{value}</div>
              </div>
            ))}
          </div>
          <div className="space-y-1.5 rounded-xl bg-side px-3 py-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-sub">Clarity score (estimate)</span>
              <span className="text-lg font-bold">{stats.words ? stats.clarity : "—"}/100</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-[#5865f2] to-[#57f287]" style={{ width: `${stats.words ? stats.clarity : 0}%` }} />
            </div>
            <p className="text-xs text-sub">Readability: {stats.words ? `${stats.fleschLabel.toLowerCase()} (Flesch ${stats.flesch})` : "—"} · avg sentence {stats.words ? `${stats.avgSentenceWords} words` : "—"}</p>
          </div>
          <div className="space-y-1 rounded-xl bg-side px-3 py-2.5">
            <div className="text-xs font-semibold text-sub">Tone readout (estimate)</div>
            <div className="text-base font-bold">{stats.words ? stats.tone.label : "—"}</div>
            <p className="text-xs text-sub">{stats.words ? `Signals: ${stats.tone.signals.join(" · ")}` : "Write something and the tone estimate appears here."}</p>
          </div>
          <div className="space-y-1.5 rounded-xl bg-side px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-sub">Daily word goal</span>
              <span className="text-sm font-bold">{goalProgress.written} / {goalProgress.goal} words{goalProgress.reached ? " 🎉" : ""}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-[#ff2bd6] to-[#7C5CFF]" style={{ width: `${goalProgress.pct}%` }} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-sub">Counts texts you polished today, on this device.</p>
              <select
                value={dailyGoal}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setDailyGoal(n);
                  try {
                    localStorage.setItem("nexus.write.dailyGoal", String(n));
                  } catch {
                    /* private mode */
                  }
                }}
                className="rounded-full bg-white/10 px-2 py-1 text-xs font-semibold"
                aria-label="Daily word goal"
              >
                {[250, 500, 1000, 2000].map((n) => (
                  <option key={n} value={n}>{n}/day</option>
                ))}
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* ── Rewrite & polish ─────────────────────────────────── */}
      <section className="space-y-2 rounded-2xl bg-side p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold"><Wand2 className="size-4" /> Rewrite & polish</h3>
        <div className="flex flex-wrap gap-1.5">
          {REWRITE_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => void runRewrite(m.id)}
              disabled={!aiReady || !!busy || (m.ai && aiDown)}
              title={m.ai && aiDown ? "AI isn't set up on this server yet" : m.blurb}
              className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/15 disabled:opacity-40"
            >
              {busy === m.id ? "Working…" : m.label}{m.ai ? "" : " · on-device"}
            </button>
          ))}
          <button onClick={() => void runReview()} disabled={!aiReady || !!busy || aiDown} title={aiDown ? "AI isn't set up on this server yet" : undefined} className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/15 disabled:opacity-40">
            {busy === "review" ? "Reviewing…" : "AI deep review"}
          </button>
        </div>
        <button onClick={() => void polishMessage()} disabled={!aiReady || !!busy || aiDown} title={aiDown ? "AI isn't set up on this server yet" : undefined} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          <Sparkles className="size-4" /> {busy === "polish" ? "Polishing…" : "Polish my message"}
        </button>
        {aiDown && <p className="text-xs text-sub">AI tones and the deep review aren't set up on this server yet — that's a server key the founder adds, not something you broke. Everything on-device (grammar fix, checks, templates) works fully.</p>}
        {text.length > 6000 && <p className="text-xs text-amber-300">AI help works on texts up to 6,000 characters — the on-device checker has no limit.</p>}
        {aiNote && <p className="rounded-xl bg-black/20 px-3 py-2 text-sm text-sub">{aiNote}</p>}
        {result && diff && (
          <div className="space-y-2 rounded-xl border border-white/[.06] bg-black/20 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold">{result.mode}</span>
              {result.note && <span className="text-xs text-sub">{result.note}</span>}
              <div className="ml-auto flex gap-1.5">
                <button onClick={() => { setText(result.text); setResult(null); }} className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white">Replace text</button>
                <button onClick={() => void copyOut(result.text, "result")} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/15">
                  {copied === "result" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
                </button>
              </div>
            </div>
            <p className="leading-relaxed whitespace-pre-wrap break-words">
              {diff.map((p, i) =>
                p.type === "same" ? <span key={i}>{p.text}</span>
                : p.type === "del" ? <span key={i} className="bg-red-500/15 text-red-300 line-through">{p.text}</span>
                : <span key={i} className="bg-emerald-500/15 text-emerald-300">{p.text}</span>,
              )}
            </p>
            <p className="text-xs text-sub"><span className="text-red-300 line-through">Removed</span> · <span className="text-emerald-300">Added</span> — compare, then replace or copy.</p>
          </div>
        )}
      </section>

      {/* ── Templates ────────────────────────────────────────── */}
      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-sm font-bold"><Mail className="size-4" /> Professional templates</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {WRITE_TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => { setText(templateText(t)); setResult(null); setAiIssues(null); }} className="space-y-0.5 rounded-xl bg-side px-3 py-2.5 text-left hover:bg-hover">
              <span className="block text-sm font-semibold">{t.title}</span>
              <span className="block text-xs text-sub">{t.situation}</span>
              {t.subject && <span className="block truncate text-xs text-sub/80">Subject: {t.subject}</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-sub">Templates load into the editor — fill in the [bracketed] bits, then run Polish my message.</p>
      </section>

      {/* ── History (device-local) ───────────────────────────── */}
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-bold"><History className="size-4" /> Recent polished texts</h3>
          <span className="text-xs text-sub">Stored on this device only</span>
          {history.length > 0 && (
            <button onClick={() => saveHistory([])} className="ml-auto flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-dnd hover:bg-white/15">
              <Trash2 className="size-3.5" /> Clear
            </button>
          )}
        </div>
        {history.length === 0 && <p className="rounded-xl bg-side px-3 py-2.5 text-sm text-sub">Nothing yet — every rewrite or polish you accept lands here so you can re-copy it later.</p>}
        {history.slice(0, 8).map((h, i) => (
          <div key={`${h.at}-${i}`} className="flex items-start gap-2 rounded-xl bg-side px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-sub">{h.mode} · {new Date(h.at).toLocaleString()}</div>
              <p className="line-clamp-2 text-sm whitespace-pre-wrap break-words">{h.result}</p>
            </div>
            <button onClick={() => void copyOut(h.result, `h${i}`)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/15">
              {copied === `h${i}` ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
            </button>
            <button onClick={() => setText(h.result)} className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/15">Use</button>
          </div>
        ))}
      </section>
    </AppFrame>
  );
}
