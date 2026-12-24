"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eraser, Pencil, RotateCw, Type, Undo2, X } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { BRUSH_STYLES, brushPaint, rotatedSize, type BrushStyle, type Quarter } from "@/lib/snapTrio";

type Stroke = { color: string; width: number; style: BrushStyle; points: { x: number; y: number }[] };
type Label = { text: string; x: number; y: number; color: string };

const COLORS = ["#ffffff", "#ffd60a", "#ff453a", "#30d158", "#0a84ff", "#bf5af2", "#000000"];
const MAX_LABEL = 40;

/**
 * Draw & text on a captured photo (1.55.0): freehand strokes and one text
 * label, flattened into a new JPEG. Works on a copy — the original capture
 * stays in the session strip and, if it was already saved, in the vault.
 */
export default function SnapEdit({ file, onClose, onApply }: { file: File; onClose: () => void; onApply: (f: File) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const urlRef = useRef("");
  const [ready, setReady] = useState(false);
  const [tool, setTool] = useState<"draw" | "text">("draw");
  const [brush, setBrush] = useState<BrushStyle>("normal");
  const [rot, setRot] = useState<Quarter>(0);
  const [color, setColor] = useState(COLORS[1]);
  const [width, setWidth] = useState(0.012); // stroke width as a fraction of the photo width
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [label, setLabel] = useState<Label | null>(null);
  const [draft, setDraft] = useState("");
  const drawing = useRef<Stroke | null>(null);

  // load the photo once
  useEffect(() => {
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setReady(true);
    };
    img.onerror = () => toast("Couldn't open that photo for editing", "error");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // repaint whenever the drawing changes
  useEffect(() => {
    const cv = canvasRef.current;
    const img = imgRef.current;
    if (!cv || !img || !ready) return;
    const size = rotatedSize(img.naturalWidth, img.naturalHeight, rot);
    if (cv.width !== size.w || cv.height !== size.h) {
      cv.width = size.w;
      cv.height = size.h;
    }
    const g = cv.getContext("2d");
    if (!g) return;
    g.save();
    g.translate(size.w / 2, size.h / 2);
    g.rotate((rot * Math.PI) / 180);
    g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    g.restore();
    for (const s of strokes) {
      if (s.points.length < 2) continue;
      const bp = brushPaint(s.style, s.color);
      g.save();
      g.strokeStyle = s.color;
      g.lineWidth = Math.max(2, s.width * cv.width);
      g.lineCap = "round";
      g.lineJoin = "round";
      g.shadowBlur = Math.round(bp.shadowBlur * (cv.width / 800));
      g.shadowColor = bp.shadowColor;
      g.globalAlpha = bp.alpha;
      g.globalCompositeOperation = bp.composite;
      g.beginPath();
      s.points.forEach((p, i) => (i === 0 ? g.moveTo(p.x * cv.width, p.y * cv.height) : g.lineTo(p.x * cv.width, p.y * cv.height)));
      g.stroke();
      g.restore();
    }
    if (label?.text) {
      const px = Math.max(18, Math.round(cv.width * 0.055));
      g.font = `800 ${px}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "rgba(0,0,0,.75)";
      g.shadowBlur = Math.round(px / 3);
      g.fillStyle = label.color;
      g.fillText(label.text, label.x * cv.width, label.y * cv.height);
      g.shadowBlur = 0;
    }
  }, [ready, strokes, label, rot]);

  const pointOf = (e: React.PointerEvent) => {
    const cv = canvasRef.current;
    if (!cv) return null;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };

  const onDown = (e: React.PointerEvent) => {
    const p = pointOf(e);
    if (!p) return;
    if (tool === "text") {
      const text = draft.trim().slice(0, MAX_LABEL);
      if (!text) {
        toast("Type the text first, then tap where it goes");
        return;
      }
      setLabel({ text, x: p.x, y: p.y, color });
      return;
    }
    drawing.current = { color, width, style: brush, points: [p] };
  };
  const [, setTick] = useState(0);
  const onMove = (e: React.PointerEvent) => {
    const s = drawing.current;
    if (!s) return;
    const p = pointOf(e);
    if (p) s.points.push(p);
    // the effect below paints the newest segment incrementally
    setTick((t) => t + 1);
  };
  const onUp = () => {
    const s = drawing.current;
    drawing.current = null;
    if (s && s.points.length > 1) setStrokes((list) => [...list, s]);
    else if (s) setStrokes((list) => [...list, { ...s, points: [s.points[0], s.points[0]] }]);
  };

  // while drawing, repaint from the in-progress stroke too
  useEffect(() => {
    const cv = canvasRef.current;
    const img = imgRef.current;
    const s = drawing.current;
    if (!cv || !img || !s || s.points.length < 2) return;
    const g = cv.getContext("2d");
    if (!g) return;
    const bp = brushPaint(s.style, s.color);
    g.save();
    g.strokeStyle = s.color;
    g.lineWidth = Math.max(2, s.width * cv.width);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.shadowBlur = Math.round(bp.shadowBlur * (cv.width / 800));
    g.shadowColor = bp.shadowColor;
    g.globalAlpha = bp.alpha;
    g.globalCompositeOperation = bp.composite;
    const pts = s.points;
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    g.beginPath();
    g.moveTo(a.x * cv.width, a.y * cv.height);
    g.lineTo(b.x * cv.width, b.y * cv.height);
    g.stroke();
    g.restore();
  });

  const apply = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    cv.toBlob(
      (blob) => {
        if (!blob) return toast("Couldn't finish the edit", "error");
        onApply(new File([blob], file.name.replace(/(\.[a-z0-9]+)?$/i, "-edit.jpg"), { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  };

  return (
    <div className="absolute inset-0 z-[80] flex flex-col bg-black text-white">
      <header className="flex items-center gap-2 px-3 pb-2 pt-safe-3">
        <button type="button" onClick={onClose} aria-label="Cancel editing" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <X className="size-5" />
        </button>
        <b className="flex-1 text-center text-sm tracking-wide">DRAW & TEXT</b>
        <button type="button" onClick={apply} disabled={!ready} className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-black disabled:opacity-40">
          <Check className="size-4" /> Use photo
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[#0a0a10] p-2">
        {!ready && <p className="text-sm text-white/50">Loading…</p>}
        <canvas
          ref={canvasRef}
          className={cn("max-h-full max-w-full touch-none rounded-lg", !ready && "hidden")}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
      </div>
      <div className="space-y-2 px-4 pb-safe-2 pt-2">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setTool("draw")} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold", tool === "draw" ? "bg-white text-black" : "bg-white/10")}>
            <Pencil className="size-3.5" /> Draw
          </button>
          <button type="button" onClick={() => setTool("text")} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold", tool === "text" ? "bg-white text-black" : "bg-white/10")}>
            <Type className="size-3.5" /> Text
          </button>
          {tool === "draw" &&
            BRUSH_STYLES.map((b) => (
              <button key={b.id} type="button" onClick={() => setBrush(b.id)} aria-pressed={brush === b.id} className={cn("rounded-full px-2.5 py-1.5 text-xs font-bold", brush === b.id ? "bg-violet-400 text-black" : "bg-white/10")}>
                {b.label}
              </button>
            ))}
          <span className="flex-1" />
          <button
            type="button"
            aria-label="Rotate 90 degrees"
            onClick={() => {
              setRot((r) => (((r + 90) % 360) as Quarter));
              if (strokes.length || label) {
                setStrokes([]);
                setLabel(null);
                toast("Rotated — drawings start fresh on the turned photo");
              }
            }}
            className="grid size-8 place-items-center rounded-full bg-white/10"
          >
            <RotateCw className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Undo last stroke"
            onClick={() => (strokes.length ? setStrokes((l) => l.slice(0, -1)) : setLabel(null))}
            className="grid size-8 place-items-center rounded-full bg-white/10"
          >
            <Undo2 className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Clear drawing"
            onClick={() => {
              setStrokes([]);
              setLabel(null);
            }}
            className="grid size-8 place-items-center rounded-full bg-white/10"
          >
            <Eraser className="size-4" />
          </button>
        </div>
        {tool === "text" && (
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_LABEL))}
            placeholder="Type, then tap the photo to place it"
            maxLength={MAX_LABEL}
            className="w-full rounded-full bg-white/10 py-2 pl-4 pr-3 text-sm outline-none placeholder:text-white/40 focus:bg-white/15"
          />
        )}
        <div className="flex items-center gap-2">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setColor(c)} className={cn("size-7 rounded-full ring-offset-2 ring-offset-black", color === c && "ring-2 ring-white")} style={{ background: c }} />
          ))}
          {tool === "draw" && (
            <input type="range" min={0.004} max={0.03} step={0.002} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="ml-2 flex-1 accent-white" aria-label="Brush size" />
          )}
        </div>
      </div>
    </div>
  );
}
