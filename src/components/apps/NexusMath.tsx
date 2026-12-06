"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Calculator } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { prepareSnapMedia } from "@/lib/snapAskMedia";
import { parseWorksheet, type MathStep } from "@/lib/mathWorksheet";

const field = "w-full rounded-xl border border-line bg-input px-3 py-2 text-txt";
const button = "rounded-xl bg-accent px-4 py-2 font-semibold text-white disabled:opacity-50";

async function filledSheet(image: string, items: MathStep[]) {
  const img = new Image();
  img.src = image;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device couldn’t render the filled worksheet.");
  ctx.drawImage(img, 0, 0);
  ctx.textBaseline = "middle";
  for (const {blank,answer} of items) {
    if (!blank) continue;
    const w = blank.width * canvas.width;
    const h = blank.height * canvas.height;
    const x = blank.x * canvas.width;
    const y = blank.y * canvas.height;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(x,y,w,h);
    ctx.font = "600 " + Math.max(1,Math.floor(h*0.78)) + "px sans-serif";
    ctx.fillStyle = "#12358c";
    ctx.fillText(answer,x+w*0.03,y+h*0.5,w*0.94);
  }
  return canvas.toDataURL("image/png");
}

export default function NexusMath({onBack}: {onBack: () => void}) {
  const [code,setCode] = useState("");
  const [open,setOpen] = useState(false);
  const [question,setQuestion] = useState("");
  const [photo,setPhoto] = useState("");
  const [items,setItems] = useState<MathStep[]>([]);
  const [filled,setFilled] = useState("");
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  function clearAnswer() { setItems([]); setFilled(""); setError(""); }
  async function perform(label: string, work: (signal: AbortSignal) => Promise<void>) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller; setBusy(label); setError("");
    try { await work(controller.signal); }
    catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Request failed."); }
    finally { task.current = null; if (!controller.signal.aborted) setBusy(""); }
  }
  async function submit(signal: AbortSignal) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Sign in to Nexus first.");
    const r = await fetch(open ? "/api/math" : "/api/math?action=unlock",{
      method:"POST",signal,headers:{Authorization:"Bearer "+data.session.access_token,"x-math-passcode":code,"Content-Type":"application/json"},
      body:open ? JSON.stringify({question,image:photo || null}) : undefined,
    });
    const result = await r.json().catch(() => null);
    signal.throwIfAborted();
    if (!r.ok) {
      if (r.status === 403 || r.status === 401) {setOpen(false);setCode("");}
      throw new Error(result?.error || "Couldn’t contact Nexus Math.");
    }
    if (!open) {setOpen(true);return;}
    const solution = parseWorksheet(result);
    if (!solution) throw new Error("No readable solution was returned.");
    setItems(solution); setFilled("");
    if (photo && solution.some(s => s.blank)) {
      const rendered = await filledSheet(photo,solution);
      signal.throwIfAborted(); setFilled(rendered);
    }
  }
  return <div className="h-full overflow-y-auto bg-chat p-4 text-txt">
    <main className="mx-auto max-w-xl space-y-4 pb-8">
      <header className="flex items-center gap-3"><button type="button" aria-label="Back to apps" onClick={onBack}><ArrowLeft /></button>
        <Calculator aria-hidden className="text-accent" /><h1 className="flex-1 text-xl font-bold">Nexus Math</h1>
        {open && <button type="button" disabled={!!busy} onClick={() => {setOpen(false);setCode("");setPhoto("");setQuestion("");clearAnswer();}}>Lock</button>}
      </header>
      <form className="space-y-3 rounded-2xl bg-side p-4" onSubmit={e=>{e.preventDefault();void perform(open ? "Solving…" : "Unlocking…",submit);}}>
        {!open ? <label className="block space-y-2"><span>Admin passcode</span><input type="password" autoComplete="off" inputMode="numeric" className={field} disabled={!!busy} value={code} onChange={e=>setCode(e.target.value)} /></label> :
          <>
            <label className="block space-y-2"><span>Math question</span><textarea rows={3} maxLength={3000} className={field} placeholder="Solve 3x + 5 = 20" value={question} disabled={!!busy} onChange={e=>{setQuestion(e.target.value);clearAnswer();}} /></label>
            <label className="block space-y-2"><span>Worksheet photo</span><input type="file" accept="image/*" className="block max-w-full" disabled={!!busy}
              onChange={e=>{const f=e.target.files?.[0];e.target.value="";if (!f) return;
                void perform("Reading photo…",async signal=>{
                  if (!f.type.startsWith("image/")) throw new Error("Choose an image file.");
                  const [frame] = await prepareSnapMedia(f,signal);
                  signal.throwIfAborted();clearAnswer();setPhoto(frame.image);
                });}} /></label>
            {photo && <div><img src={photo} alt="Worksheet to solve" className="max-h-52 max-w-full rounded-lg" /><button type="button" disabled={!!busy} onClick={()=>{setPhoto("");clearAnswer();}} className="mt-1 text-sm underline">Remove photo</button></div>}
            <p className="text-xs text-sub">Solve sends your question and selected photo to OpenAI.</p>
          </>}
        <button className={button} disabled={!!busy || (open ? !question.trim() && !photo : !code)}>{busy || (open ? "Solve" : "Unlock math")}</button>
        {error && <p role="alert" className="text-sm text-dnd">{error}</p>}
      </form>
      {items.length > 0 && <section aria-label="Solutions" className="space-y-3">{items.map((s,i)=><article key={i} className="rounded-2xl bg-panel p-4">
        <h2 className="font-semibold">{s.question}</h2><p className="my-2 text-lg font-bold">{s.answer}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">{s.steps.map((step,n)=><li key={n}>{step}</li>)}</ol>
      </article>)}</section>}
      {filled && <section className="space-y-2"><h2 className="font-semibold">Filled worksheet</h2><img src={filled} alt="Worksheet with answers in the detected blanks" className="w-full rounded-xl" />
        <a href={filled} download="nexus-math-worksheet.png" className="inline-block underline">Download filled worksheet</a></section>}
    </main>
  </div>;
}
