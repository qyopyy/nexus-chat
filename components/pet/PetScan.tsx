"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Loader2 } from "lucide-react";
import { cleanLook, colourName, lookFromPixels, PATTERNS, PATTERN_LABEL, type Pattern, type PetLook, type Species } from "@/lib/pet/petLook";
import { cleanName } from "@/lib/pet/petCore";
import { PetStage } from "./PetStage";
import { useT, useTr } from "@/lib/i18n/store";

const SIZE = 96;

/** Reads a photo (File/Blob or a data/blob URL) into a square canvas: the middle of the picture, EXIF-rotated. */
async function loadSquare(src: Blob | string, size: number): Promise<HTMLCanvasElement> {
  let bmp: CanvasImageSource & { width: number; height: number };
  if (typeof src !== "string" && typeof createImageBitmap === "function") {
    try {
      bmp = await createImageBitmap(src, { imageOrientation: "from-image" });
    } catch {
      bmp = await viaImg(src);
    }
  } else bmp = await viaImg(src);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const s = Math.min(bmp.width, bmp.height);
  g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  return c;
}
function viaImg(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = typeof src === "string" ? src : URL.createObjectURL(src);
    const im = new Image();
    im.onload = () => {
      res(im);
      if (typeof src !== "string") setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    im.onerror = () => rej(new Error("That picture could not be opened"));
    im.src = url;
  });
}

const PRESETS: { label: string; fur: string; fur2: string; belly: string }[] = [
  { label: "Ginger", fur: "#d98a45", fur2: "#a85f25", belly: "#f6dcc0" },
  { label: "Black", fur: "#34313a", fur2: "#1c1a20", belly: "#6b6874" },
  { label: "Grey", fur: "#9ca3af", fur2: "#6b7280", belly: "#e5e7eb" },
  { label: "White", fur: "#f2efe8", fur2: "#cfc8b8", belly: "#ffffff" },
  { label: "Brown", fur: "#9a6b3f", fur2: "#6b4423", belly: "#e8cfae" },
  { label: "Cream", fur: "#e8c791", fur2: "#c79a5b", belly: "#fbeed6" },
];

export function PetScan({ initialPhoto, invite, existing, onBack, onAdopt }: { initialPhoto?: Blob | string | null; invite?: string | null; /** set when updating a pet that already exists: keeps its name and progress */ existing?: { name: string; species: Species } | null; onBack?: () => void; onAdopt: (species: Species, name: string, look: PetLook, avatar: string | null) => void }) {
  const [species, setSpecies] = useState<Species>(existing?.species ?? "cat");
  const [step, setStep] = useState<"pick" | "scan" | "result">("pick");
  const [photo, setPhoto] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const t = useT();
  const tr = useTr();
  const [look, setLook] = useState<PetLook>(() => cleanLook({ species: existing?.species ?? "cat" }));
  const [name, setName] = useState(existing?.name ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [scanned, setScanned] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  async function scan(src: Blob | string, sp: Species) {
    setErr(null);
    setStep("scan");
    try {
      const small = await loadSquare(src, SIZE);
      const px = small.getContext("2d")!.getImageData(0, 0, SIZE, SIZE);
      const big = await loadSquare(src, 160);
      const url = big.toDataURL("image/jpeg", 0.72);
      const l = lookFromPixels(px.data, SIZE, SIZE, sp);
      setPhoto(url);
      setAvatar(url);
      await new Promise((r) => setTimeout(r, 2200)); // let the scan animation play
      setLook(l);
      setScanned(true);
      setStep("result");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not read that picture");
      setStep("pick");
    }
  }
  useEffect(() => {
    if (initialPhoto && !started.current) {
      started.current = true;
      void scan(initialPhoto, species);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhoto]);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setErr("Please choose a photo");
    void scan(f, species);
  };
  const setSp = (sp: Species) => {
    setSpecies(sp);
    setLook((l) => cleanLook({ ...l, species: sp, nose: sp === "cat" ? "#f08aa0" : "#2b2321", ear: sp === "cat" ? "#f4a6b8" : l.fur2 }));
  };
  const preset = (p: (typeof PRESETS)[number]) => setLook((l) => cleanLook({ ...l, fur: p.fur, fur2: p.fur2, belly: p.belly, ear: l.species === "cat" ? "#f4a6b8" : p.fur2 }));

  return (
    <div className="nxp flex h-full min-h-0 flex-col overflow-y-auto bg-gradient-to-b from-[#1b1636] to-[#0e1226] text-white">
      <div className="flex items-center gap-2 px-3 pb-1 pt-3">
        {onBack && (
          <button onClick={onBack} className="grid size-9 place-items-center rounded-full bg-white/10 active:bg-white/20" aria-label={t("Back")}>
            <ChevronLeft className="size-5" />
          </button>
        )}
        <h2 className="text-lg font-extrabold">{existing ? t("New look for {name}", { name: existing.name }) : t("Adopt a pet")}</h2>
      </div>
      {invite && step === "pick" && <div className="mx-4 mt-1 rounded-2xl bg-pink-500/15 px-3 py-2 text-sm text-pink-100">🎉 <b>{invite}</b> {t("invited you to Nexus Pet. Scan your own cat or dog to start.")}</div>}

      {step === "pick" && (
        <div className="flex flex-1 flex-col items-center gap-4 px-5 pb-8 pt-4">
          <div className="grid w-full max-w-sm grid-cols-2 gap-3">
            {(["cat", "dog"] as Species[]).map((s) => (
              <button key={s} onClick={() => setSp(s)} className={`rounded-3xl border-2 p-3 text-center transition ${species === s ? "border-pink-400 bg-white/10" : "border-white/10 bg-white/5"}`}>
                <div className="mx-auto h-24 w-24">
                  <PetStage look={{ ...look, species: s }} mood={species === s ? "happy" : "content"} accs={[]} />
                </div>
                <div className="mt-1 font-bold">{s === "cat" ? t("Cat") : t("Dog")}</div>
              </button>
            ))}
          </div>
          <p className="max-w-sm text-center text-sm text-white/70">{t("Take a photo of your {species}. Nexus Pet reads its colours and markings and builds a cartoon version of it. It is a stylised look-alike, not a 3D scan.", { species: t(species) })}</p>
          {err && <div className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100">{tr(err)}</div>}
          <div className="grid w-full max-w-sm gap-2">
            <button onClick={() => cam.current?.click()} className="rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 py-3.5 text-base font-extrabold shadow-lg active:scale-[.98]">
              {t("📷 Take a photo")}
            </button>
            <button onClick={() => file.current?.click()} className="rounded-2xl bg-white/10 py-3 font-bold active:bg-white/20">
              {t("🖼️ Choose from gallery")}
            </button>
            <button
              onClick={() => {
                setScanned(false);
                setPhoto(null);
                setAvatar(null);
                setStep("result");
              }}
              className="py-2 text-sm text-white/60 underline underline-offset-4"
            >
              {t("No photo? Design it by hand")}
            </button>
          </div>
          <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          <p className="max-w-sm text-center text-[11px] text-white/40">{t("The photo stays on this device. Only a tiny thumbnail is kept for your pet's profile.")}</p>
        </div>
      )}

      {step === "scan" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-10">
          <div className="relative size-60 overflow-hidden rounded-3xl border border-white/20 bg-black/40">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center"><Loader2 className="size-8 animate-spin text-white/60" /></div>
            )}
            <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(255,255,255,.07) 0 1px,transparent 1px 6px)" }} />
            <div className="absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-pink-300 to-transparent shadow-[0_0_18px_6px_rgba(244,114,182,.7)]" style={{ animation: "nxp-scan 1.4s ease-in-out infinite alternate" }} />
            <style>{`@keyframes nxp-scan{from{top:2%}to{top:96%}}`}</style>
          </div>
          <div className="text-center">
            <div className="font-extrabold">{t("Scanning…")}</div>
            <div className="text-sm text-white/60">{t("Reading fur colours and markings")}</div>
          </div>
        </div>
      )}

      {step === "result" && (
        <div className="flex flex-1 flex-col items-center gap-3 px-5 pb-8 pt-2">
          <div className="relative h-52 w-52">
            <PetStage look={look} mood="happy" accs={[]} />
            {avatar && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="absolute -right-6 top-0 size-14 rotate-6 rounded-xl border-2 border-white object-cover shadow-lg" />
            )}
          </div>
          {scanned && (
            <div className="rounded-2xl bg-white/10 px-4 py-2 text-center text-sm">
              <b className="capitalize">{tr(colourName(look.fur))}</b> {t(species)} · {tr(PATTERN_LABEL[look.pattern])}
              <div className="text-[11px] text-white/50">{t("That's my best guess from the photo. Adjust anything below.")}</div>
            </div>
          )}
          <div className="w-full max-w-sm">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-white/50">{t("Coat")}</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.label} onClick={() => preset(p)} aria-label={tr(p.label)} className="size-9 rounded-full border-2 border-white/30" style={{ background: `linear-gradient(135deg,${p.fur} 55%,${p.belly} 55%)` }} />
              ))}
              <label className="grid size-9 cursor-pointer place-items-center rounded-full border-2 border-dashed border-white/40 text-xs">
                🎨
                <input type="color" value={look.fur} className="sr-only" onChange={(e) => setLook((l) => cleanLook({ ...l, fur: e.target.value, fur2: l.pattern === "solid" ? l.fur2 : l.fur2 }))} />
              </label>
            </div>
            <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-white/50">{t("Markings")}</div>
            <div className="flex flex-wrap gap-2">
              {PATTERNS.map((p: Pattern) => (
                <button key={p} onClick={() => setLook((l) => cleanLook({ ...l, pattern: p }))} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${look.pattern === p ? "bg-pink-500" : "bg-white/10"}`}>
                  {tr(PATTERN_LABEL[p])}
                </button>
              ))}
            </div>
            <div className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-white/50">{t("Name")}</div>
            <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder={species === "cat" ? "Mochi" : "Buddy"} className="w-full rounded-2xl bg-white/10 px-4 py-3 text-base font-bold outline-none ring-pink-400 focus:ring-2" />
          </div>
          <div className="mt-2 flex w-full max-w-sm gap-2">
            <button onClick={() => setStep("pick")} className="rounded-2xl bg-white/10 px-4 py-3 font-bold">{t("Redo")}</button>
            <button onClick={() => onAdopt(species, cleanName(name, species), look, avatar)} className="flex-1 rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 py-3 text-base font-extrabold shadow-lg active:scale-[.98]">
              {existing ? t("Save new look") : t("Adopt {name} 💖", { name: name.trim() || (species === "cat" ? "Mochi" : "Buddy") })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
