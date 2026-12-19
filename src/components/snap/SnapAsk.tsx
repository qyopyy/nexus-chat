"use client";

import { useEffect, useRef, useState } from "react";
import PresetImageEdit from "./PresetImageEdit";
import { cameraPreset } from "@/lib/cameraPreset";
import Modal from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import { prepareSnapMedia } from "@/lib/snapAskMedia";
import { canUseExtendedSnap, snapLimits, type SnapFrame, type SnapTurn } from "@/lib/snapAsk";

const writingPrompts = [
  ["Plan my day", "Help me plan my day. Ask about my priorities and available time first."],
  ["Draft a reply", "Help me draft a reply. Ask who I’m replying to and what I want to say."],
];
const mediaPrompts = [
  ["Write captions", "Write three short social captions for this attachment, each with a different tone."],
  ["Read the text", "Transcribe the visible text. Mark anything too blurry to read."],
  ["Describe it", "Describe the important visual details in the selected image or frames."],
];

export default function SnapAsk({ initial, account, siteRole, onClose }: { initial: File | null; account: string; siteRole?: string; onClose: () => void }) {
  const storage = `nx.snap.ask.${account}`;
  const eligible = canUseExtendedSnap(siteRole);
  const [extended, setExtended] = useState(false);
  const mode = eligible && extended ? "extended" : "standard";
  const limits = snapLimits[mode];
  const [turns, setTurns] = useState<SnapTurn[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storage) || "[]");
      return Array.isArray(saved) ? saved.filter(t => t && ["user","assistant"].includes(t.role) && typeof t.text === "string").slice(-snapLimits.extended.turns) : [];
    } catch { return []; }
  });
  const [question, setQuestion] = useState(() => {
    try { return (sessionStorage.getItem(storage + ".draft") || "").slice(0, snapLimits.extended.question); }
    catch { return ""; }
  });
  const preset = cameraPreset(question);
  const [file, setFile] = useState<File | null>(initial);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  const [prepared, setPrepared] = useState<{ file: File; frames: SnapFrame[] } | null>(null);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [mediaError, setMediaError] = useState("");
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const waitSeconds = Math.max(0, Math.ceil((retryUntil - now) / 1000));
  useEffect(() => {
    if (!retryUntil) return;
    const update = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryUntil) setRetryUntil(0);
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => clearInterval(timer);
  }, [retryUntil]);
  const [copyStatus, setCopyStatus] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const frames = file && prepared?.file === file ? prepared.frames : [];
  const selectedFrames = frames.filter((_, i) => !excluded.includes(i));

  useEffect(() => {
    try {
      if (question) sessionStorage.setItem(storage + ".draft", question);
      else sessionStorage.removeItem(storage + ".draft");
    } catch { /* Storage can be unavailable in private browsing. */ }
  }, [storage, question]);

  useEffect(() => {
    setMediaError("");
    setPrepared(null);
    setExcluded([]);
    if (!file) return;
    const controller = new AbortController();
    void prepareSnapMedia(file, controller.signal).then(result => {
      if (!controller.signal.aborted) setPrepared({ file, frames: result });
    }).catch(e => {
      if (!controller.signal.aborted) setMediaError(e instanceof Error ? e.message : "Could not read the attachment.");
    });
    return () => controller.abort();
  }, [file]);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => () => { task.current?.abort(); }, []);
  useEffect(() => {
    try { sessionStorage.setItem(storage, JSON.stringify(turns)); } catch { /* Private browsing. */ }
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [storage, turns, pending]);

  const choose = (next: File | null) => { setFile(next); setError(""); };
  const submit = async () => {
    if (preset || question.length > limits.question || task.current || Date.now() < retryUntil || (file && !selectedFrames.length) || (!question.trim() && !file)) return;
    const controller = new AbortController();
    task.current = controller;
    setError("");
    const prompt = question.trim() || "Describe what you can see.";
    try {
      setPending("Thinking…");
      const { data } = await supabase.auth.getSession();
      controller.signal.throwIfAborted();
      if (!data.session || data.session.user.id !== account) throw new Error("Sign in to Nexus again.");
      const res = await fetch("/api/snap/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ mode, question: prompt, history: turns.slice(-limits.turns).map(t => ({ role: t.role, text: t.text.slice(0, limits.turnChars) })), frames: selectedFrames }),
        signal: controller.signal,
      });
      const result = await res.json().catch(() => null);
      controller.signal.throwIfAborted();
      if (res.status === 403 && mode === "extended") setExtended(false);
      if (res.status === 429 || res.status === 503) {
        const delay = Number(res.headers.get("Retry-After"));
        if (Number.isFinite(delay) && delay > 0) {
          const current = Date.now();
          setNow(current);
          setRetryUntil(current + delay * 1000);
        }
      }
      if (!res.ok || !result?.text) throw new Error(result?.error || "Could not get an answer. Try again.");
      const note = file ? ` [${file.name}]` : "";
      setTurns([...turns, { role: "user", text: (prompt + note).slice(0, limits.turnChars) }, { role: "assistant", text: result.text.slice(0, limits.turnChars) }].slice(-limits.turns) as SnapTurn[]);
      setQuestion("");
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not send this question.");
    } finally {
      if (task.current === controller) {
        task.current = null;
        if (!controller.signal.aborted) setPending("");
      }
    }
  };

  return <Modal open onClose={onClose} title="Snap AI" className="max-w-lg text-txt">
    <div className="flex max-h-[72dvh] flex-col gap-3 overflow-y-auto">
      <div className="min-h-16 overflow-y-auto space-y-3" role="log" aria-label="Conversation">
        {!turns.length && <p className="text-sm text-sub">Ask an everyday question, get help with a caption, or explore a photo or clip.</p>}
        {turns.map((t,i) => <div key={i} className={t.role === "user" ? "ml-8 rounded-xl bg-accent/15 p-3" : "mr-4 rounded-xl bg-side p-3"}>
          <b className="text-xs">{t.role === "user" ? "You" : "Snap AI"}</b><p className="whitespace-pre-wrap break-words text-sm">{t.text}</p>
          {t.role === "assistant" && <button className="mt-2 text-xs underline" onClick={async () => {
            try { await navigator.clipboard.writeText(t.text); setCopyStatus("Reply copied."); }
            catch { setCopyStatus("Select the reply text to copy it on this device."); }
          }}>Copy reply</button>}
        </div>)}
        <div ref={bottom} />
      </div>
      <form className="space-y-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
        {copyStatus && <p role="status" className="text-xs text-sub">{copyStatus}</p>}
        {!pending && !question && <div className="flex flex-wrap gap-2">
          {(file ? mediaPrompts : writingPrompts).map(([label, prompt]) => <button key={label} type="button" className="rounded-full bg-side px-3 py-1 text-xs"
            onClick={() => { setQuestion(prompt); input.current?.focus(); }}>{label}</button>)}
        </div>}
        {eligible && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mode === "extended"} disabled={!!pending} onChange={e => setExtended(e.target.checked)} />
          Extended mode
        </label>}
        {mode === "extended" && <p className="text-xs text-sub">Ask up to 12,000 characters, include 32 recent messages, and get longer replies.</p>}
        {question.length > limits.question && <p role="alert" className="text-xs text-dnd">Shorten your draft to {limits.question.toLocaleString()} characters to send in this mode.</p>}
        <textarea ref={input} value={question} onChange={e => setQuestion(e.target.value)} disabled={!!pending} maxLength={limits.question} rows={2} placeholder="Ask a question…" aria-label="Question" className="w-full rounded-xl bg-rail p-3 text-sm" />
        {preset && (file?.type.startsWith("image/") ? <PresetImageEdit key={preset.command + file.name + file.lastModified} initial={preset.command}
          load={async () => file} action="Use edited photo" onApply={edited => { choose(edited); setQuestion(""); }} onClose={() => setQuestion("")} />
          : <p role="status">Add a photo to run {preset.command}.</p>)}
        {!preset && <p className="text-xs text-sub">Send shares your question and selected media with OpenAI. For video, choose which sampled frames to share. Audio is omitted.</p>}
        {file && <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{file.name}</span><button type="button" disabled={!!pending} onClick={() => choose(null)}>Remove</button></div>}
        {file && !prepared && !mediaError && <p role="status" className="text-xs text-sub">Preparing preview…</p>}
        {file && mediaError && <p role="alert" className="text-sm text-dnd">{mediaError}</p>}
        {frames.length > 0 && <div className="flex flex-wrap gap-2">
          {frames.map((frame, i) => frame.seconds === undefined
            ? <img key={i} src={frame.image} alt="Photo to send" className="h-20 max-w-full rounded-lg object-contain" />
            : <button key={i} type="button" disabled={!!pending} aria-label={`Frame at ${frame.seconds.toFixed(1)} seconds`} aria-pressed={!excluded.includes(i)}
                className="rounded-lg border border-transparent p-1 text-xs aria-pressed:border-accent" onClick={() =>
                  setExcluded(old => old.includes(i) ? old.filter(n => n !== i) : [...old, i])}>
                <img src={frame.image} alt="" className="h-10 w-14 rounded object-cover" />
                {excluded.includes(i) ? "–" : "✓"} {frame.seconds.toFixed(1)}s
              </button>)}
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative cursor-pointer rounded-lg bg-side px-3 py-2 text-sm">{file ? "Replace" : "Add photo or video"}
            <input aria-label="Photo or video" type="file" accept="image/*,video/*" disabled={!!pending} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={e => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = ""; }} />
          </label>
          <button type="button" disabled={!!pending} onClick={() => { setTurns([]); setQuestion(""); setCopyStatus(""); choose(null); }} className="text-sm text-sub">New chat</button>
          {pending && <button type="button" onClick={() => { task.current?.abort(); task.current = null; setPending(""); }} className="ml-auto rounded-lg bg-side px-4 py-2 text-sm">Stop</button>}
          {!pending && !preset && <button disabled={question.length > limits.question || waitSeconds > 0 || (!!file && !selectedFrames.length) || (!question.trim() && !file)} className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{waitSeconds ? `Send in ${waitSeconds}s` : "Send"}</button>}
        </div>
        {pending && <p role="status" className="text-sm text-sub">{pending}</p>}
        {error && <p role="alert" className="text-sm text-dnd">{error}</p>}
      </form>
    </div>
  </Modal>;
}
