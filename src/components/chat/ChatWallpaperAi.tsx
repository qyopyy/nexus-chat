"use client";

import { useEffect, useRef, useState } from "react";
import { saveSharedWallpaper } from "@/lib/chatWallpaper";
import { supabase } from "@/lib/supabase";
import { WALLPAPER_STYLES } from "@/lib/wallpaperAi";
import { toast } from "@/store/app";

/** Generate a chat background with AI, preview it, then apply or save it. */
export default function ChatWallpaperAi({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState<string>("christmas");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const task = useRef<AbortController | null>(null);

  useEffect(() => {
    const next = result ? URL.createObjectURL(result) : "";
    setUrl(next);
    return () => { if (next) URL.revokeObjectURL(next); };
  }, [result]);
  useEffect(() => () => task.current?.abort(), []);

  async function generate() {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy("Generating background… (can take up to a minute)");
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in to generate a background.");
      const response = await fetch("/api/wallpaper/generate", {
        method: "POST",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, style }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Could not generate that background.");
      const blob = await response.blob();
      controller.signal.throwIfAborted();
      setResult(new File([blob], `nexus-chat-background-${style}.jpg`, { type: blob.type || "image/jpeg" }));
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Generation failed.");
    } finally {
      task.current = null;
      if (!controller.signal.aborted) setBusy("");
    }
  }

  async function apply() {
    if (!result || busy) return;
    setBusy("Applying…");
    try {
      if (await saveSharedWallpaper(conversationId, result)) onClose();
    } finally {
      setBusy("");
    }
  }

  async function saveToDevice() {
    if (!result) return;
    const { saveBlob, saveResultMessage } = await import("@/lib/saveFile");
    toast(saveResultMessage(await saveBlob(result, result.name), true), "info");
  }

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4" role="dialog" aria-label="Generate chat background with AI">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-menu p-5 shadow-2xl ring-1 ring-white/10">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-base font-bold">Chat background with AI ✨</h2>
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-sm text-sub hover:bg-hover">Close</button>
        </div>
        <p className="mb-3 text-xs text-sub">Pick a style or describe your own. It becomes this chat&apos;s background for everyone in it, dimmed so messages stay readable.</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {WALLPAPER_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStyle(s.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ${style === s.id ? "bg-accent text-white ring-accent" : "bg-hover ring-line"}`}
            >
              {s.emoji} {s.label}
            </button>
          ))}
        </div>
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe it… e.g. snowy cabin, purple aurora (optional)"
          maxLength={400}
          className="mb-3 w-full rounded-xl bg-chat px-3 py-2.5 text-sm outline-none ring-1 ring-line focus:ring-accent"
        />
        {url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="Generated chat background preview" className="mb-3 max-h-[42dvh] w-full rounded-2xl object-cover" />
        )}
        {error && <p role="alert" className="mb-3 text-sm text-dnd">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy} onClick={() => void generate()} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
            {result ? "Generate again" : "Generate"}
          </button>
          {result && (
            <>
              <button type="button" disabled={!!busy} onClick={() => void apply()} className="rounded-full bg-txt px-4 py-2 text-sm font-bold text-chat disabled:opacity-60">
                Use as chat background
              </button>
              <button type="button" disabled={!!busy} onClick={() => void saveToDevice()} className="rounded-full bg-hover px-4 py-2 text-sm font-semibold ring-1 ring-line disabled:opacity-60">
                Save image
              </button>
            </>
          )}
        </div>
        {busy && <p className="mt-3 text-xs text-sub">{busy}</p>}
      </div>
    </div>
  );
}
