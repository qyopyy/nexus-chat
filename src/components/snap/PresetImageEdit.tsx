"use client";

import { useEffect, useRef, useState } from "react";
import presets from "@/lib/snapCameraPresets.json";
import { prepareSnapMedia } from "@/lib/snapAskMedia";
import { supabase } from "@/lib/supabase";

export default function PresetImageEdit({ initial, load, onApply, action, onClose }: {
  initial?: string; load: () => Promise<File>; onApply: (file: File) => Promise<void> | void; action: string; onClose: () => void;
}) {
  const [command, setCommand] = useState(initial || presets[0].command);
  const [result, setResult] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  const selected = presets.find(p => p.command === command)!;
  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    const next = result ? URL.createObjectURL(result) : "";
    setUrl(next);
    return () => { if (next) URL.revokeObjectURL(next); };
  }, [result]);
  async function edit() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy("Editing photo…"); setError("");
    try {
      const source = await load();
      if (!source.type.startsWith("image/")) throw new Error("Choose a photo first.");
      const [frame] = await prepareSnapMedia(source, controller.signal);
      const photo = await (await fetch(frame.image)).blob();
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in to edit a photo.");
      const response = await fetch("/api/snap/preset?command=" + encodeURIComponent(command), {
        method: "POST", headers: { Authorization: "Bearer " + data.session.access_token }, body: photo, signal: controller.signal,
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Could not edit this photo.");
      const blob = await response.blob();
      controller.signal.throwIfAborted();
      setResult(new File([blob], source.name.replace(/\.[^.]*$/, "") + "-" + command.slice(1) + ".jpg", { type: blob.type }));
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Edit failed."); }
    finally { task.current = null; if (!controller.signal.aborted) setBusy(""); }
  }
  async function apply() {
    if (!result || busy) return;
    setBusy("Applying…"); setError("");
    try { await onApply(result); } catch (e) { setError(e instanceof Error ? e.message : "Could not apply the edit."); }
    finally { setBusy(""); }
  }
  return <section aria-label="Camera preset editor" className="shrink-0 space-y-2 rounded-xl bg-zinc-900 p-3 text-sm text-white">
    <div className="flex items-center justify-between"><b>Camera preset editor</b><button type="button" disabled={busy === "Applying…"} onClick={onClose}>Close</button></div>
    <select aria-label="Preset command" className="w-full rounded bg-zinc-800 p-2" value={command} disabled={!!busy} onChange={e => { setCommand(e.target.value); setResult(null); setError(""); }}>
      {presets.map(p => <option key={p.command} value={p.command}>{p.name} · {p.command}</option>)}
    </select>
    {url ? <img src={url} alt={selected.name + " edited preview"} className="mx-auto max-h-[34dvh] object-contain" /> :
      <p className="text-xs text-zinc-300">Generate edit sends a resized photo and the selected preset to OpenAI.</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="rounded-full bg-white px-3 py-1.5 font-semibold text-black disabled:opacity-60" disabled={!!busy}
      onClick={() => void (result ? apply() : edit())}>{busy || (result ? action : "Generate edit")}</button>
  </section>;
}
