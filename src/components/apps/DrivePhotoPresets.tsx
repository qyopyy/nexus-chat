"use client";

import { useState } from "react";
import { useLiveMap } from "@/lib/liveConfig";
import { uploadVault, type VaultFile } from "@/lib/protect";
import { ALL_EFFECTS, BASE_EFFECT_KEYS, applyEffectAll } from "@/lib/snapKit";
import { availableLooks, packFlags } from "@/lib/snapPack";
import PresetImageEdit from "../snap/PresetImageEdit";
import { toast } from "@/store/app";

async function renderCopy(src: string, file: VaultFile, look: typeof ALL_EFFECTS[number]) {
  const response = await fetch(src);
  if (!response.ok) throw new Error("Couldn’t load the original photo. Reopen it and try again.");
  const url = URL.createObjectURL(await response.blob());
  const canvas = document.createElement("canvas");
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn’t edit this photo.");
    const nativeFilter = typeof ctx.filter === "string";
    if (nativeFilter) ctx.filter = look.css;
    ctx.drawImage(image, 0, 0);
    if (!nativeFilter) {
      // Process strips to limit temporary memory usage on phones.
      for (let y = 0; y < canvas.height; y += 128) {
        const strip = ctx.getImageData(0, y, canvas.width, Math.min(128, canvas.height - y));
        applyEffectAll(strip.data, look.key);
        ctx.putImageData(strip, 0, y);
      }
    }
    const jpeg = file.mime === "image/jpeg" || /\.jpe?g$/i.test(file.name);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, jpeg ? "image/jpeg" : "image/png", 0.94));
    if (!blob) throw new Error("Couldn’t export this photo at its original size.");
    const name = file.name.replace(/\.[^.]+$/, "") + "-" + look.key + (blob.type === "image/jpeg" ? ".jpg" : ".png");
    return new File([blob], name, { type: blob.type });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

export default function DrivePhotoPresets({ file, src, onSaved }: { file: VaultFile; src: string; onSaved: (copy: VaultFile) => void }) {
  const looks = availableLooks(ALL_EFFECTS, BASE_EFFECT_KEYS, packFlags(useLiveMap()));
  const [aiOpen, setAiOpen] = useState(false);
  const [key, setKey] = useState("none");
  const [busy, setBusy] = useState(false);
  const look = looks.find(l => l.key === key) ?? looks[0];
  const save = async () => {
    if (busy || look.key === "none") return;
    setBusy(true);
    try {
      const edited = await renderCopy(src, file, look);
      const saved = await uploadVault(edited, file.folder, undefined, { kind: "artwork", note: look.label + " · " + file.name, original: true });
      onSaved(saved);
      toast("Saved " + edited.name + " to Drive", "success");
      setKey("none");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn’t save the edited copy.", "error");
    } finally { setBusy(false); }
  };
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <img src={src} alt={file.title || file.name} className="min-h-0 w-full flex-1 object-contain" style={{ filter: look.css }} />
    {aiOpen && <PresetImageEdit load={async () => {
      const response = await fetch(src);
      if (!response.ok) throw new Error("Could not load the Drive photo.");
      const blob = await response.blob();
      return new File([blob], file.name, { type: blob.type || file.mime || "image/jpeg" });
    }} action="Save edited copy" onClose={() => setAiOpen(false)} onApply={async edited => {
      const saved = await uploadVault(edited, file.folder, undefined, { kind: "artwork", original: true });
      onSaved(saved); setAiOpen(false); toast("Edited copy saved to Drive", "success");
    }} />}
    <div className="flex shrink-0 items-center justify-between gap-2 px-3 text-xs">
      <b>Photo presets</b>
      {!aiOpen && <button type="button" className="rounded-full bg-white/10 px-3 py-1.5" onClick={() => setAiOpen(true)}>Camera commands</button>}
      {look.key !== "none" && <button type="button" disabled={busy} onClick={() => void save()} className="rounded-full bg-emerald-400 px-3 py-1.5 font-bold text-black">{busy ? "Saving…" : "Save copy"}</button>}
    </div>
    <div role="group" aria-label="Photo presets" className="flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-1 text-xs">
      {looks.map(l => <button type="button" key={l.key} disabled={busy} aria-pressed={l.key === look.key} onClick={() => setKey(l.key)}
        className="shrink-0 rounded-full bg-white/10 px-3 py-2 font-semibold text-white/80 aria-pressed:bg-white aria-pressed:text-black">{l.label}</button>)}
    </div>
  </div>;
}
