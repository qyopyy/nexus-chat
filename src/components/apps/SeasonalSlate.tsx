"use client";

/**
 * Seasonal slate (2026-12-23) — the Thank-You Card Maker: pick one of the
 * advent gifts you opened (or write a free-standing thanks), choose a
 * design, and render a real PNG card on a canvas to download or share.
 */
import { useEffect, useRef, useState } from "react";
import { Heart, ImageDown } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import { loadMyGifts } from "@/lib/giftsClient";
import { RARITY_INFO, type LocalGiftState } from "@/lib/christmasGifts";
import { CARD_DESIGNS, CARD_TEMPLATES, cardLines, designById, wrapText, type ThankYouCard } from "@/lib/thankYou";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80";

function drawCard(canvas: HTMLCanvasElement, card: ThankYouCard) {
  const d = designById(card.designId);
  const { title, body, footer } = cardLines(card);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = (canvas.width = 1080);
  const H = (canvas.height = 1080);
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, d.bg[0]);
  grad.addColorStop(1, d.bg[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // falling snow dots
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  let s = 42;
  const rnd = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = d.accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.textAlign = "center";
  ctx.fillStyle = d.fg;
  ctx.font = "120px serif";
  ctx.fillText(d.emoji, W / 2, 240);
  ctx.font = "800 64px system-ui, sans-serif";
  for (const [i, line] of wrapText(title, 26).entries()) ctx.fillText(line, W / 2, 380 + i * 76);
  ctx.font = "400 40px system-ui, sans-serif";
  const lines = body.flatMap((l) => (l === "" ? [""] : wrapText(l, 34)));
  lines.slice(0, 8).forEach((line, i) => ctx.fillText(line, W / 2, 540 + i * 56));
  ctx.fillStyle = d.accent;
  ctx.font = "italic 600 38px system-ui, sans-serif";
  ctx.fillText(footer, W / 2, H - 110);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText("Made with Nexus 🎄", W / 2, H - 64);
}

export function ThankYouCards({ onBack, mobile }: P) {
  const userId = useApp((s) => s.userId);
  const [gifts, setGifts] = useState<LocalGiftState>({ claims: [], tokens: [] });
  const [card, setCard] = useState<ThankYouCard>({ designId: "classic-red", to: "", from: "", message: CARD_TEMPLATES[0].text, giftLine: "" });
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!userId) return;
    void loadMyGifts(userId).then((g) => setGifts(g.state));
  }, [userId]);

  useEffect(() => {
    if (canvasRef.current) drawCard(canvasRef.current, card);
  }, [card]);

  const design = designById(card.designId);
  return (
    <AppFrame title="Thank-You Card Maker" Icon={Heart} iconClass="text-[#e63946]" mobile={mobile} onBack={onBack} wide>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(box, "space-y-3")}>
          <div>
            <div className="mb-2 text-sm font-semibold text-sub">Design</div>
            <div className="flex flex-wrap gap-2">
              {CARD_DESIGNS.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setCard({ ...card, designId: d.id })}
                  className={cn("rounded-xl px-3 py-2 text-sm font-semibold ring-2", card.designId === d.id ? "ring-accent" : "ring-transparent")}
                  style={{ background: `linear-gradient(135deg, ${d.bg[0]}, ${d.bg[1]})`, color: d.fg }}
                >
                  {d.emoji} {d.name}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-sub">
              Thank who?
              <input value={card.to} onChange={(e) => setCard({ ...card, to: e.target.value })} className={cn(field, "mt-1")} placeholder="Anna" />
            </label>
            <label className="text-sm font-semibold text-sub">
              From
              <input value={card.from} onChange={(e) => setCard({ ...card, from: e.target.value })} className={cn(field, "mt-1")} placeholder="Your name" />
            </label>
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold text-sub">Start from a template</div>
            <div className="flex flex-wrap gap-2">
              {CARD_TEMPLATES.map((t) => (
                <button key={t.id} onClick={() => setCard({ ...card, message: t.text })} className={btnGhost}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm font-semibold text-sub">
            Message
            <textarea value={card.message} onChange={(e) => setCard({ ...card, message: e.target.value.slice(0, 400) })} rows={3} className={cn(field, "mt-1")} />
          </label>
          <label className="block text-sm font-semibold text-sub">
            Attach one of your advent gifts
            <select value={card.giftLine} onChange={(e) => setCard({ ...card, giftLine: e.target.value })} className={cn(field, "mt-1")}>
              <option value="">No gift line</option>
              {gifts.tokens.map((t) => (
                <option key={t.serial} value={`${t.emoji} ${t.day ? `Day ${t.day}: ` : ""}${t.name} (${RARITY_INFO[t.rarity].label}) — ${t.serial}`}>
                  {t.emoji} {t.day ? `Day ${t.day} · ` : ""}
                  {t.name} ({RARITY_INFO[t.rarity].label})
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className={btn}
              onClick={() => {
                const canvas = canvasRef.current;
                if (!canvas) return;
                canvas.toBlob((blob) => {
                  if (blob) void saveBlob(blob, "thank-you-card.png");
                }, "image/png");
              }}
            >
              <ImageDown className="mr-1 inline size-4" /> Download PNG
            </button>
            <button
              className={btnGhost}
              onClick={() => {
                const { title, body, footer } = cardLines(card);
                void navigator.clipboard?.writeText([title, ...body, footer].filter(Boolean).join("\n"));
                toast("Card text copied", "success");
              }}
            >
              Copy as text
            </button>
          </div>
          <p className="text-xs text-sub">Send it in a chat, post it, or print it — the card is a real 1080×1080 image, rendered on your device.</p>
        </div>
        <div className={cn(box, "flex items-center justify-center")}>
          <canvas ref={canvasRef} className="w-full max-w-[440px] rounded-2xl shadow-2xl" style={{ aspectRatio: "1" }} aria-label={`Thank-you card preview (${design.name})`} />
        </div>
      </div>
    </AppFrame>
  );
}
