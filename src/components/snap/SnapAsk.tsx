"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import { prepareSnapMedia } from "@/lib/snapAskMedia";
import { canUseExtendedSnap, snapLimits, type SnapFrame, type SnapTurn } from "@/lib/snapAsk";

import { parseSnapCommand, snapCommands } from "@/lib/snapCommands";
import { weatherText } from "@/lib/deviceBar";
import type { PlaceForecast } from "@/lib/weatherForecast";
import SnapAppearance, { useSnapAppearance } from "./SnapAppearance";
import SnapResize from "./SnapResize";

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
  const appearance = useSnapAppearance(account);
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
  const slash = parseSnapCommand(question);
  const isWeather = slash?.command?.name === "weather";
  const isResize = slash?.command?.name === "resize";
  const localCommand = isResize || isWeather;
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
    if (!file || localCommand) return;
    const controller = new AbortController();
    void prepareSnapMedia(file, controller.signal).then(result => {
      if (!controller.signal.aborted) setPrepared({ file, frames: result });
    }).catch(e => {
      if (!controller.signal.aborted) setMediaError(e instanceof Error ? e.message : "Could not read the attachment.");
    });
    return () => controller.abort();
  }, [file, localCommand]);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => () => { task.current?.abort(); }, []);
  useEffect(() => {
    try { sessionStorage.setItem(storage, JSON.stringify(turns)); } catch { /* Private browsing. */ }
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [storage, turns, pending]);

  const choose = (next: File | null) => { setFile(next); setError(""); };
  const expandedPrompt = slash?.command?.prompt ? [slash.command.prompt, slash.args].filter(Boolean).join("\n") : question.trim();
  const tooLong = Math.max(expandedPrompt.length, question.length) > limits.question;
  const blocked = tooLong || isResize || (isWeather
    ? !slash?.args || slash.args.length > 80
    : !!(slash && !slash.command) || waitSeconds > 0 || (!!file && !selectedFrames.length) || (!question.trim() && !file));
  const submit = async () => {
    if (blocked || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setError("");
    const prompt = question.trim() || "Describe what you can see.";
    try {
      if (isWeather && slash) {
        setPending("Checking weather…");
        const response = await fetch(`/api/weather/forecast?${new URLSearchParams({ q: slash.args })}`, { signal: controller.signal });
        const forecast = await response.json() as PlaceForecast & { error?: string };
        controller.signal.throwIfAborted();
        if (!response.ok || !forecast.now) throw new Error(forecast.error || "Weather is unavailable.");
        const { now } = forecast;
        const day = forecast.days[0];
        const place = [forecast.name, forecast.country].filter(Boolean).join(", ");
        const text = `${place} · ${now.tempC}°C · ${weatherText(now.code, now.isDay).text}` +
          (day ? `\nHigh ${day.maxC}°C · Low ${day.minC}°C` : "") +
          (now.time ? `\n${now.time.replace("T", " ")} local time · Open-Meteo` : "");
        setTurns([...turns, { role: "user", text: prompt }, { role: "assistant", text }].slice(-limits.turns) as SnapTurn[]);
        setQuestion("");
        return;
      }
      setPending("Thinking…");
      const { data } = await supabase.auth.getSession();
      controller.signal.throwIfAborted();
      if (!data.session || data.session.user.id !== account) throw new Error("Sign in to Nexus again.");
      const res = await fetch("/api/snap/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ mode, question: expandedPrompt || prompt, history: turns.slice(-limits.turns).map(t => ({ role: t.role, text: t.text.slice(0, limits.turnChars) })), frames: selectedFrames }),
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

  return <Modal open onClose={onClose} title="Snap AI" style={appearance.style} className="max-w-lg text-txt">
    <div className="flex max-h-[72dvh] flex-col gap-3 overflow-y-auto">
      <SnapAppearance selection={appearance.selection} select={appearance.select} />
      <div className="min-h-16 overflow-y-auto space-y-3" role="log" aria-label="Conversation">
        {!turns.length && <p className="text-sm text-sub">Ask an everyday question, get help with a caption, or explore a photo or clip.</p>}
        {turns.map((t,i) => <div key={i} className={t.role === "user" ? "ml-8 rounded-xl bg-bubble-me p-3 text-[color:var(--snap-on-bubble-me,var(--color-txt))]" : "mr-4 rounded-xl bg-bubble p-3"}>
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
          <button type="button" className="rounded-full bg-side px-3 py-1 text-xs" onClick={() => { setQuestion("/"); input.current?.focus(); }}>Slash commands</button>
        </div>}
        {eligible && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mode === "extended"} disabled={!!pending} onChange={e => setExtended(e.target.checked)} />
          Extended mode
        </label>}
        {mode === "extended" && <p className="text-xs text-sub">Ask up to 12,000 characters, include 32 recent messages, and get longer replies.</p>}
        {tooLong && <p role="alert" className="text-xs text-dnd">Shorten your draft to {limits.question.toLocaleString()} characters to send in this mode.</p>}
        <textarea ref={input} value={question} onChange={e => setQuestion(e.target.value)} disabled={!!pending} maxLength={limits.question} rows={2} placeholder="Ask a question…" aria-label="Question" className="w-full rounded-xl bg-rail p-3 text-sm" />
        {slash && !slash.command && <div className="flex flex-wrap gap-2" aria-label="Slash commands">
          {snapCommands.filter(c => c.name.startsWith(slash.token) || (c.name === "weather" && "wheather".startsWith(slash.token))).map(c =>
            <button type="button" key={c.name} className="rounded-lg bg-side px-2 py-1 text-sm" onClick={() => { setQuestion("/" + c.name + " " + slash.args); input.current?.focus(); }}>/{c.name} · {c.hint}</button>)}
          {!!slash.token && <button type="button" className="text-xs underline" onClick={() => setQuestion("/")}>Show all commands</button>}
        </div>}
        {isResize && <SnapResize key={file ? file.name + file.lastModified : ""} file={file} />}
        {isWeather && <p className="text-xs text-sub">Enter a city after /weather, e.g. /weather Budapest. Nexus Weather looks up the city using Open-Meteo.</p>}
        {!localCommand && <p className="text-xs text-sub">Send shares your question and selected media with OpenAI. For video, choose which sampled frames to share. Audio is omitted.</p>}
        {file && <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{file.name}</span><button type="button" disabled={!!pending} onClick={() => choose(null)}>Remove</button></div>}
        {!localCommand && file && !prepared && !mediaError && <p role="status" className="text-xs text-sub">Preparing preview…</p>}
        {file && mediaError && <p role="alert" className="text-sm text-dnd">{mediaError}</p>}
        {!localCommand && frames.length > 0 && <div className="flex flex-wrap gap-2">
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
          <label className="relative cursor-pointer rounded-lg bg-side px-3 py-2 text-sm">{file ? "Replace" : isResize ? "Add photo" : "Add photo or video"}
            <input aria-label="Photo or video" type="file" accept={isResize ? "image/*" : "image/*,video/*"} disabled={!!pending} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={e => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = ""; }} />
          </label>
          <button type="button" disabled={!!pending} onClick={() => { setTurns([]); setQuestion(""); setCopyStatus(""); choose(null); }} className="text-sm text-sub">New chat</button>
          {pending && <button type="button" onClick={() => { task.current?.abort(); task.current = null; setPending(""); }} className="ml-auto rounded-lg bg-side px-4 py-2 text-sm">Stop</button>}
          {!pending && !isResize && <button disabled={blocked} className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-bold text-[color:var(--snap-on-accent,white)] disabled:opacity-50">{isWeather ? "Check weather" : waitSeconds ? `Send in ${waitSeconds}s` : "Send"}</button>}
        </div>
        {pending && <p role="status" className="text-sm text-sub">{pending}</p>}
        {error && <p role="alert" className="text-sm text-dnd">{error}</p>}
      </form>
    </div>
  </Modal>;
}
