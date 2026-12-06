"use client";

import { useEffect, useRef, useState } from "react";
import PresetImageEdit from "./PresetImageEdit";
import { cameraPreset } from "@/lib/cameraPreset";
import Modal from "@/components/ui/Modal";
import { supabase } from "@/lib/supabase";
import { prepareSnapMedia } from "@/lib/snapAskMedia";
import type { SnapFrame, SnapTurn } from "@/lib/snapAsk";

export default function SnapAsk({ initial, account, onClose }: { initial: File | null; account: string; onClose: () => void }) {
  const storage = `nx.snap.ask.${account}`;
  const [turns, setTurns] = useState<SnapTurn[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storage) || "[]");
      return Array.isArray(saved) ? saved.filter(t => t && ["user","assistant"].includes(t.role) && typeof t.text === "string").slice(-12) : [];
    } catch { return []; }
  });
  const [question, setQuestion] = useState("");
  const preset = cameraPreset(question);
  const [file, setFile] = useState<File | null>(initial);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  const cache = useRef<{ file: File; frames: SnapFrame[] } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => () => { task.current?.abort(); }, []);
  useEffect(() => {
    try { sessionStorage.setItem(storage, JSON.stringify(turns)); } catch { /* Private browsing. */ }
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [storage, turns, pending]);

  const choose = (next: File | null) => { setFile(next); cache.current = null; setError(""); };
  const submit = async () => {
    if (preset || task.current || (!question.trim() && !file)) return;
    const controller = new AbortController();
    task.current = controller;
    setError("");
    const prompt = question.trim() || "Describe what you can see.";
    try {
      setPending(file ? "Preparing attachment…" : "Thinking…");
      let frames: SnapFrame[] = [];
      if (file) {
        frames = cache.current?.file === file ? cache.current.frames : await prepareSnapMedia(file, controller.signal);
        cache.current = { file, frames };
      }
      const { data } = await supabase.auth.getSession();
      if (!data.session || data.session.user.id !== account) throw new Error("Sign in to Nexus again.");
      setPending("Thinking…");
      const res = await fetch("/api/snap/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ question: prompt, history: turns.slice(-12), frames }),
        signal: controller.signal,
      });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.text) throw new Error(result?.error || "Could not get an answer. Try again.");
      const note = file ? ` [${file.name}]` : "";
      setTurns([...turns, { role: "user", text: (prompt + note).slice(0,8000) }, { role: "assistant", text: result.text.slice(0,8000) }].slice(-12) as SnapTurn[]);
      setQuestion("");
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not send this question.");
    } finally {
      if (!controller.signal.aborted) setPending("");
      task.current = null;
    }
  };

  return <Modal open onClose={onClose} title="Snap AI" className="max-w-lg text-txt">
    <div className="flex max-h-[72dvh] flex-col gap-3 overflow-y-auto">
      <div className="min-h-16 overflow-y-auto space-y-3" role="log" aria-label="Conversation">
        {!turns.length && <p className="text-sm text-sub">Ask an everyday question, get help with a caption, or explore a photo or clip.</p>}
        {turns.map((t,i) => <div key={i} className={t.role === "user" ? "ml-8 rounded-xl bg-accent/15 p-3" : "mr-4 rounded-xl bg-side p-3"}>
          <b className="text-xs">{t.role === "user" ? "You" : "Snap AI"}</b><p className="whitespace-pre-wrap break-words text-sm">{t.text}</p>
        </div>)}
        <div ref={bottom} />
      </div>
      <form className="space-y-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <textarea value={question} onChange={e => setQuestion(e.target.value)} disabled={!!pending} maxLength={3000} rows={2} placeholder="Ask a question…" aria-label="Question" className="w-full rounded-xl bg-rail p-3 text-sm" />
        {preset && (file?.type.startsWith("image/") ? <PresetImageEdit key={preset.command + file.name + file.lastModified} initial={preset.command}
          load={async () => file} action="Use edited photo" onApply={edited => { choose(edited); setQuestion(""); }} onClose={() => setQuestion("")} />
          : <p role="status">Add a photo to run {preset.command}.</p>)}
        {!preset && <p className="text-xs text-sub">Send shares your question and selected media with OpenAI. Videos share four still frames without audio.</p>}
        {file && <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{file.name}</span><button type="button" disabled={!!pending} onClick={() => choose(null)}>Remove</button></div>}
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative cursor-pointer rounded-lg bg-side px-3 py-2 text-sm">{file ? "Replace" : "Add photo or video"}
            <input aria-label="Photo or video" type="file" accept="image/*,video/*" disabled={!!pending} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={e => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value = ""; }} />
          </label>
          <button type="button" disabled={!!pending} onClick={() => { setTurns([]); setQuestion(""); choose(null); }} className="text-sm text-sub">New chat</button>
          {!preset && <button disabled={!!pending || (!question.trim() && !file)} className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Send</button>}
        </div>
        {pending && <p role="status" className="text-sm text-sub">{pending}</p>}
        {error && <p role="alert" className="text-sm text-dnd">{error}</p>}
      </form>
    </div>
  </Modal>;
}
