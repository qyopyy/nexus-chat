"use client";

import { useRef, useState } from "react";
import { petSvg, type AccId, type Mood } from "@/lib/pet/petArt";

export const PET_CSS = `
.nxp .pet-svg{width:100%;height:100%;display:block;overflow:visible}
.nxp .pet-tail{transform-box:view-box;transform-origin:172px 198px;animation:nxp-wag 1.6s ease-in-out infinite}
.nxp .pet-eyes{transform-box:fill-box;transform-origin:center;animation:nxp-blink 5s infinite}
.nxp .pet-ear-l{transform-box:fill-box;transform-origin:85% 90%;animation:nxp-ear 7s ease-in-out infinite}
.nxp .pet-ear-r{transform-box:fill-box;transform-origin:15% 90%;animation:nxp-ear 7s ease-in-out 1.7s infinite}
.nxp .pet-zz{animation:nxp-zz 2.4s ease-in-out infinite}
.nxp .pet-sparkle{transform-box:fill-box;transform-origin:center;animation:nxp-pulse 1.2s ease-in-out infinite}
.nxp .pet-flies{animation:nxp-fly 3s ease-in-out infinite}
.nxp .m-excited .pet-tail{animation-duration:.45s}
.nxp .m-sad .pet-tail,.nxp .m-hungry .pet-tail,.nxp .m-sleeping .pet-tail,.nxp .m-sleepy .pet-tail{animation-duration:4s}
.nxp .m-sleeping .pet-eyes{animation:none}
.nxp .breathe{animation:nxp-breathe 3.4s ease-in-out infinite;transform-origin:50% 100%}
.nxp .m-excited.breathe{animation:nxp-hop .7s ease-in-out infinite}
.nxp .m-sleeping.breathe{animation-duration:5s}
.nxp .poke{animation:nxp-poke .35s ease-out}
.nxp .heart{position:absolute;pointer-events:none;font-size:24px;animation:nxp-heart 1.1s ease-out forwards}
.nxp .pop{position:absolute;pointer-events:none;font-weight:800;animation:nxp-heart .8s ease-out forwards}
@keyframes nxp-wag{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(9deg)}}
@keyframes nxp-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}
@keyframes nxp-ear{0%,90%,100%{transform:rotate(0)}94%{transform:rotate(-6deg)}97%{transform:rotate(3deg)}}
@keyframes nxp-zz{0%{opacity:0;transform:translateY(8px)}30%{opacity:1}100%{opacity:0;transform:translateY(-10px)}}
@keyframes nxp-pulse{0%,100%{transform:scale(.7);opacity:.6}50%{transform:scale(1.15);opacity:1}}
@keyframes nxp-fly{0%,100%{transform:translate(0,0)}50%{transform:translate(10px,-6px)}}
@keyframes nxp-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.015,1.03)}}
@keyframes nxp-hop{0%,100%{transform:translateY(0)}45%{transform:translateY(-12px)}}
@keyframes nxp-poke{0%{transform:scale(1)}40%{transform:scale(.93,1.06)}100%{transform:scale(1)}}
@keyframes nxp-heart{0%{opacity:0;transform:translateY(0) scale(.6)}15%{opacity:1}100%{opacity:0;transform:translateY(-70px) scale(1.2)}}
@media (prefers-reduced-motion:reduce){.nxp *{animation:none!important}}
`;

type Bit = { id: number; x: number; e: string };
let bitId = 1;

/** The pet itself. Tapping it fires `onPoke` (used for petting) and sends up a little heart. */
export function PetStage({ look, mood, accs, onPoke, className = "", hearts = true }: { look: unknown; mood: Mood; accs: AccId[]; onPoke?: () => void; className?: string; hearts?: boolean }) {
  const [bits, setBits] = useState<Bit[]>([]);
  const [poke, setPoke] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={wrap}
      className={`nxp relative select-none ${className}`}
      onPointerDown={(e) => {
        if (!onPoke) return;
        const r = wrap.current?.getBoundingClientRect();
        const x = r ? ((e.clientX - r.left) / r.width) * 100 : 50;
        const id = bitId++;
        if (hearts) setBits((b) => [...b.slice(-6), { id, x, e: mood === "sleeping" ? "💤" : "💗" }]);
        setPoke((n) => n + 1);
        setTimeout(() => setBits((b) => b.filter((z) => z.id !== id)), 1100);
        onPoke();
      }}
    >
      <style>{PET_CSS}</style>
      <div key={poke} className={`breathe m-${mood} ${poke ? "poke" : ""} h-full w-full`} style={{ touchAction: "manipulation", cursor: onPoke ? "pointer" : "default" }} dangerouslySetInnerHTML={{ __html: petSvg(look, mood, accs) }} />
      {bits.map((b) => (
        <span key={b.id} className="heart" style={{ left: `${b.x}%`, top: "30%" }}>
          {b.e}
        </span>
      ))}
    </div>
  );
}
