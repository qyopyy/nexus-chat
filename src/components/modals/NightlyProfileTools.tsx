"use client";

import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { updateMyProfile } from "@/lib/data";
import { usePrefs, setPref } from "@/lib/prefs";
import {
  ALL_GRADIENT_PRESETS, AVATAR_SHAPES, avatarShapeStyle, bannerGradient, bannerGradient3,
  buildShareCard, parseBannerGradient, type AvatarShape,
} from "@/lib/nightly25Profile";
import { cn } from "@/lib/utils";

const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">{children}</div>;

/**
 * v1.87.0 profile tools (Settings → My Account):
 * banner gradient editor (two colours + angle, saved to your own
 * banner_color), avatar frame shapes (device pref) and a profile
 * share card rendered to a PNG on a canvas.
 */
export default function NightlyProfileTools() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const shape = usePrefs((s) => s.avatarShape);
  const stored = parseBannerGradient(me?.banner_color);
  const [from, setFrom] = useState(stored?.from ?? "#5865f2");
  const [to, setTo] = useState(stored?.to ?? "#1e1f22");
  const [mid, setMid] = useState(stored?.mid ?? "#eb459e");
  const [useMid, setUseMid] = useState(stored?.mid != null);
  const [angle, setAngle] = useState(stored?.angle ?? 135);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  if (!me) return null;

  const preview = useMid ? bannerGradient3(from, mid, to, angle) : bannerGradient(from, to, angle);

  const applyGradient = async () => {
    await updateMyProfile({ banner_color: preview, banner_url: null });
    toast("Banner gradient saved");
  };

  const downloadShareCard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const card = buildShareCard({ displayName: me.display_name, username: me.username, bio: me.bio, bannerColor: me.banner_color });
    ctx.fillStyle = "#0b0b12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = stored ? from : (me.avatar_color ?? "#5865f2");
    ctx.fillRect(0, 0, canvas.width, 150);
    if (stored) {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, 150);
      grad.addColorStop(0, stored.from);
      grad.addColorStop(1, stored.to);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, 150);
    }
    ctx.beginPath();
    ctx.arc(70, 150, 46, 0, Math.PI * 2);
    ctx.fillStyle = me.avatar_color ?? "#5865f2";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(card.initials, 70, 163);
    ctx.textAlign = "left";
    ctx.font = "bold 40px system-ui, sans-serif";
    ctx.fillText(card.displayName, 140, 140);
    ctx.font = "24px system-ui, sans-serif";
    ctx.fillStyle = "#c9c9d4";
    card.lines.forEach((line, i) => ctx.fillText(line, 140, 185 + i * 34));
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `nexus-profile-${me.username}.png`;
    a.click();
    toast("Share card downloaded");
  };

  return (
    <div className="space-y-6">
      <div>
        <Label>Banner gradient editor</Label>
        <div className="h-20 rounded-xl ring-1 ring-line" style={{ background: preview }} aria-label="Gradient preview" />
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold text-sub">
            From
            <input type="color" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-16 cursor-pointer rounded-lg bg-rail" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-sub">
            To
            <input type="color" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-16 cursor-pointer rounded-lg bg-rail" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-sub">
            <span className="flex items-center gap-1.5">
              Mid
              <input type="checkbox" checked={useMid} onChange={(e) => setUseMid(e.target.checked)} aria-label="Use a mid colour" className="size-3.5 accent-[#5865f2]" />
            </span>
            <input type="color" value={mid} onChange={(e) => setMid(e.target.value)} disabled={!useMid} className="h-9 w-16 cursor-pointer rounded-lg bg-rail disabled:opacity-40" />
          </label>
          <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-semibold text-sub">
            Angle · {angle}°
            <input type="range" min={0} max={359} value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
          </label>
          <button onClick={() => void applyGradient()} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
            Save banner
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {ALL_GRADIENT_PRESETS.map((p) => (
            <button
              key={p.name}
              onClick={() => {
                setFrom(p.from);
                setTo(p.to);
                setAngle(p.angle);
                if (p.mid) {
                  setMid(p.mid);
                  setUseMid(true);
                } else {
                  setUseMid(false);
                }
              }}
              className="rounded-full px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/20"
              style={{ background: p.mid ? bannerGradient3(p.from, p.mid, p.to, p.angle) : bannerGradient(p.from, p.to, p.angle) }}
            >
              {p.name}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-sub">Pack 2 is here: six new presets (Blood studio, Ultraviolet, Deep ocean…) — the ones with a middle band are three-stop gradients, and the new Mid picker lets you blend your own.</p>
        <p className="mt-2 text-xs text-sub">Saved to your own profile banner — it replaces a banner picture until you upload one again.</p>
      </div>

      <div>
        <Label>Avatar frame shape</Label>
        <div className="flex flex-wrap gap-2">
          {AVATAR_SHAPES.map((s) => (
            <button
              key={s.id}
              onClick={() => setPref("avatarShape", s.id as AvatarShape)}
              className={cn("flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold", shape === s.id ? "bg-accent text-white" : "bg-side text-sub")}
              aria-pressed={shape === s.id}
            >
              <span className="grid size-6 place-items-center bg-gradient-to-br from-indigo-400 to-fuchsia-500 text-[9px] text-white" style={avatarShapeStyle(s.id)}>
                {me.display_name.slice(0, 1).toUpperCase()}
              </span>
              {s.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-sub">Your avatar renders in this shape everywhere on this device. Other people keep the classic circle.</p>
      </div>

      <div>
        <Label>Profile share card</Label>
        <div className="flex items-center gap-3 rounded-xl bg-rail p-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full text-lg font-black text-white" style={{ background: me.avatar_color ?? "#5865f2" }}>
            {buildShareCard({ displayName: me.display_name, username: me.username }).initials}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold">{me.display_name}</div>
            <div className="truncate text-sm text-sub">@{me.username} · on Nexus Chat</div>
          </div>
          <button onClick={downloadShareCard} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
            <Download className="size-4" /> PNG
          </button>
        </div>
        <canvas ref={canvasRef} width={800} height={320} className="hidden" aria-hidden="true" />
      </div>
    </div>
  );
}
