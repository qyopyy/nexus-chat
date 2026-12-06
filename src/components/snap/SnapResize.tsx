"use client";

import { useEffect, useState } from "react";

const presets = ["1080x1080", "1080x1920", "1920x1080", "3000x3000", "custom"];

export default function SnapResize({ file }: { file: File | null }) {
  const [size, setSize] = useState(presets[0]);
  const [width, setWidth] = useState("1080");
  const [height, setHeight] = useState("1080");
  const [job, setJob] = useState(0);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [w, h] = (size === "custom" ? [width, height] : size.split("x")).map(Number);
  const valid = [w,h].every(n => Number.isInteger(n) && n >= 1 && n <= 4096);
  useEffect(() => {
    setUrl("");
    setError("");
    if (!job || !file || !valid) return;
    let active = true;
    let output = "";
    const source = URL.createObjectURL(file);
    const img = new Image();
    const render = async () => {
      try {
        img.src = source;
        await img.decode();
        if (!active) return;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error();
        const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error();
        if (active) { output = URL.createObjectURL(blob); setUrl(output); }
      } catch { if (active) setError("Could not resize this image. Try a JPG, PNG, or smaller output."); }
    };
    void render();
    return () => { active = false; URL.revokeObjectURL(source); if (output) URL.revokeObjectURL(output); };
  }, [file, w, h, job, valid]);
  return <div className="space-y-2 rounded-xl bg-side p-3 text-sm">
    <label>Output size <select value={size} onChange={e => { setSize(e.target.value); setJob(0); }}>
      {presets.map(p => <option key={p} value={p}>{p === "custom" ? "Custom" : p.replace("x"," × ")}</option>)}
    </select></label>
    {size === "custom" && <div className="flex gap-2">
      {([[width,setWidth,"Width"],[height,setHeight,"Height"]] as const).map(([v,set,label]) =>
        <label key={label}>{label} <input type="number" min={1} max={4096} value={v} className="w-20 bg-rail" onChange={e => { set(e.target.value); setJob(0); }} /></label>)}
    </div>}
    <p className="text-xs text-sub">Fits the whole photo with transparent padding. Resizing happens on your device.</p>
    {!valid && <p role="alert">Choose 1–4096 pixels per side.</p>}
    {(!file || !file.type.startsWith("image/")) && <p>Select a photo to resize.</p>}
    <button type="button" className="rounded-lg bg-accent text-[color:var(--snap-on-accent,white)] px-3 py-2 disabled:opacity-50" disabled={!valid || !file?.type.startsWith("image/") || (!!job && !error && !url)} onClick={() => setJob(j => j + 1)}>{job && !url && !error ? "Resizing…" : "Resize image"}</button>
    {url && <a className="block underline" href={url} download={`${file?.name.replace(/\.[^.]*$/, "")}-${w}x${h}.png`}>Download {w} × {h} PNG</a>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
