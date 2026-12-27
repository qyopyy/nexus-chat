"use client";

// 999 Studio — Look and motion (1.107.0): the sheet where the studio's
// theme, its style of motion and the speed of that motion are chosen. Every
// choice shows at once on the studio behind the sheet and is kept on this
// device (dawLook.ts holds the lists; DawGalaxy.tsx puts the choice on the
// studio's frame; daw.css holds the colours and the keyframes).

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { DAW_MOTIONS, DAW_SPEEDS, DAW_THEMES, type DawMotionId, type DawSpeedId, type DawThemeId } from "@/lib/dawLook";
import { Sheet } from "./DawDialogs";
import { useDawLook } from "./DawGalaxy";
import { Seg } from "./Knob";

/** True while the device asks for less motion: the studio then keeps still whatever is chosen here. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return reduced;
}

export function LookSheet({ onClose }: { onClose: () => void }) {
  const { look, setLook } = useDawLook();
  const reduced = useReducedMotion();
  const theme = DAW_THEMES.find((t) => t.id === look.theme) ?? DAW_THEMES[0];
  const motion = DAW_MOTIONS.find((m) => m.id === look.motion) ?? DAW_MOTIONS[0];

  return (
    <Sheet title="Look and motion" onClose={onClose}>
      <div className="dw-look">
        <section className="dw-look-part" aria-labelledby="dw-look-theme">
          <h3 id="dw-look-theme">Theme</h3>
          <div className="dw-look-themes" role="radiogroup" aria-labelledby="dw-look-theme">
            {DAW_THEMES.map((t) => {
              const on = t.id === look.theme;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`dw-theme${on ? " is-on" : ""}`}
                  data-theme-pick={t.id}
                  onClick={() => setLook({ theme: t.id as DawThemeId })}
                >
                  {/* a small picture of the studio in this theme: page, a surface, the accent, a line of text */}
                  <span className="dw-theme-art" style={{ background: t.swatch.ink }} aria-hidden="true">
                    <span className="dw-theme-glow" style={{ background: `radial-gradient(circle at 78% 18%, ${t.swatch.accent}, transparent 62%)` }} />
                    <span className="dw-theme-bar" style={{ background: t.swatch.rail }}>
                      <i style={{ background: t.swatch.accent }} />
                      <i style={{ background: t.swatch.bone }} />
                    </span>
                  </span>
                  <span className="dw-theme-name">
                    {t.name}
                    {on ? <Check size={14} aria-hidden="true" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="dw-dim">{theme.about}</p>
        </section>

        <section className="dw-look-part" aria-labelledby="dw-look-motion">
          <h3 id="dw-look-motion">Motion</h3>
          <div className="dw-look-motions" role="radiogroup" aria-labelledby="dw-look-motion">
            {DAW_MOTIONS.map((m) => {
              const on = m.id === look.motion;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`dw-motion${on ? " is-on" : ""}`}
                  data-motion-pick={m.id}
                  onClick={() => setLook({ motion: m.id as DawMotionId })}
                >
                  {/* what this motion does, shown over and over on a small card */}
                  <span className="dw-motion-demo" data-demo={m.id} aria-hidden="true">
                    <i />
                  </span>
                  <span className="dw-motion-name">{m.name}</span>
                </button>
              );
            })}
          </div>
          <p className="dw-dim">{motion.about}</p>
        </section>

        <section className="dw-look-part" aria-labelledby="dw-look-speed">
          <h3 id="dw-look-speed">Speed</h3>
          <Seg value={look.speed} options={DAW_SPEEDS.map((s) => ({ id: s.id as DawSpeedId, label: s.name }))} onChange={(v) => setLook({ speed: v })} label="How fast things move" />
          {reduced ? (
            <p className="dw-hint">This device is set to reduce motion, so the studio keeps still whatever is chosen here. Themes are not affected.</p>
          ) : (
            <p className="dw-hint">Kept on this device. Play, record and the meters are never slowed down or animated by this.</p>
          )}
        </section>
      </div>
    </Sheet>
  );
}
