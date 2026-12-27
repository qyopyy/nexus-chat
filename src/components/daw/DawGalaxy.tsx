"use client";

// 999 Studio — the frame every screen of the studio sits in, and its
// backdrop (1.104.0): a purple spiral galaxy. The galaxy is painted once
// into a canvas (dawGalaxy.ts decides where everything goes) and stretched
// to cover the window, so it costs nothing while a song plays. Two thin
// layers of stars twinkle over it on the screens where nobody is recording.
//
// While a song is open the frame is marked data-working: the stylesheet
// then lifts the sky above the Nexus-wide decorations (snow, garlands), so
// nothing drifts behind a waveform, and stills the twinkle.
//
// The frame also carries the look (1.107.0): data-look is the theme,
// data-motion the style of motion, data-speed how fast it runs. The choice
// lives on this device (dawLook.ts) and is changed in Look and motion.

import { type ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NEBULA_SHRINK, type SkyTone, galaxyCanvasSize, galaxyStillFits, paintGalaxy, paintNebula, paintStars, planGalaxy } from "@/lib/dawGalaxy";
import { DEFAULT_LOOK, type DawLook, LOOK_EVENT, LOOK_KEY, cleanLook, parseLook, themeOf } from "@/lib/dawLook";

const WorkingContext = createContext<(on: boolean) => void>(() => undefined);
const LookContext = createContext<{ look: DawLook; setLook: (patch: Partial<DawLook>) => void }>({ look: DEFAULT_LOOK, setLook: () => undefined });

/** The studio's look, and how to change it. Changing it shows at once and is kept on this device. */
export function useDawLook() {
  return useContext(LookContext);
}

/**
 * Runs while the page's HTML is being read, before anything is painted:
 * puts the stored look on the frame, so a studio opened from its home-screen
 * icon never shows the default colours for a moment first. (On a page that
 * is built in the browser there is no HTML to run it from; the effect below
 * does the same before that page's first paint.)
 */
const BOOT = `(function(){try{var e=document.currentScript.parentElement,l=JSON.parse(localStorage.getItem(${JSON.stringify(LOOK_KEY)})||"{}");if(l.theme)e.setAttribute("data-look",l.theme);if(l.motion)e.setAttribute("data-motion",l.motion);if(l.speed)e.setAttribute("data-speed",l.speed)}catch(_){}})()`;

function storedLook(): DawLook {
  try {
    return parseLook(window.localStorage.getItem(LOOK_KEY));
  } catch {
    return { ...DEFAULT_LOOK }; // storage is off (private mode): the defaults, for this visit
  }
}

/** The studio's frame: its theme, the sky behind every screen, and whether a song is open in it. */
export function DawScope({ children }: { children: ReactNode }) {
  const [working, setWorking] = useState(false);
  const [look, setLookState] = useState<DawLook>(DEFAULT_LOOK);

  useLayoutEffect(() => {
    setLookState(storedLook());
    // another studio frame on the page, or another tab, changed it
    const sync = () => setLookState(storedLook());
    window.addEventListener(LOOK_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(LOOK_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // The bar around the page (the iPhone's status bar, the browser's toolbar) takes the theme's page colour.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.getAttribute("content");
    meta.setAttribute("content", themeOf(look.theme).swatch.ink);
    return () => {
      if (before) meta.setAttribute("content", before);
    };
  }, [look.theme]);

  const setLook = useCallback((patch: Partial<DawLook>) => {
    setLookState((prev) => {
      const next = cleanLook({ ...prev, ...patch });
      try {
        window.localStorage.setItem(LOOK_KEY, JSON.stringify(next));
      } catch {
        /* storage is off: the look still changes for this visit */
      }
      window.setTimeout(() => window.dispatchEvent(new Event(LOOK_EVENT)), 0);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ look, setLook }), [look, setLook]);
  const tone = themeOf(look.theme).sky;
  return (
    <div className="daw-scope" data-daw-theme="999" data-look={look.theme} data-motion={look.motion} data-speed={look.speed} data-working={working ? "" : undefined} suppressHydrationWarning>
      {/* Runs only as the page's HTML is read. In the browser React never runs a script it creates, and says so
          in development: there it is marked as plain text (the pattern from Next's own guide on the flash before hydration). */}
      <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BOOT }} />
      <DawGalaxy turn={tone.turn} keep={tone.keep} />
      <LookContext.Provider value={value}>
        <WorkingContext.Provider value={setWorking}>{children}</WorkingContext.Provider>
      </LookContext.Provider>
    </div>
  );
}

/** Call from the screen a song is worked on: marks the frame for as long as that screen is up. */
export function useStudioOpen(): void {
  const setWorking = useContext(WorkingContext);
  useEffect(() => {
    setWorking(true);
    return () => setWorking(false);
  }, [setWorking]);
}

/**
 * Paint the sky for a window of w × h CSS pixels into the canvas. The soft
 * nebula goes onto a small canvas first and is stretched over the big one,
 * then the stars are put on top at full size: to the eye the same picture,
 * in under half the time (measured in Chrome at phone, tablet and computer
 * sizes). False when the device has no canvas to paint on.
 */
function paintSky(canvas: HTMLCanvasElement, w: number, h: number, tone: SkyTone): boolean {
  const size = galaxyCanvasSize(w, h, window.devicePixelRatio);
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext("2d");
  if (!g) return false;
  const plan = planGalaxy(w, h);
  const soft = document.createElement("canvas");
  soft.width = Math.max(1, Math.ceil(size.width / NEBULA_SHRINK));
  soft.height = Math.max(1, Math.ceil(size.height / NEBULA_SHRINK));
  const sg = soft.getContext("2d");
  if (!sg) {
    paintGalaxy(g, plan, size.scale, tone);
    return true;
  }
  paintNebula(sg, plan, soft.width / plan.w, tone);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.globalCompositeOperation = "source-over";
  g.drawImage(soft, 0, 0, size.width, size.height);
  paintStars(g, plan, size.scale, tone);
  return true;
}

function DawGalaxy({ turn, keep }: SkyTone) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(false);
  /** whether this canvas has had a sky yet: the first one waits for a quiet moment, a change of theme does not */
  const everPainted = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const tone = { turn, keep };
    /** the window the sky was last painted for */
    let sky = { w: 0, h: 0 };
    let timer = 0;
    let idle = 0;
    const paint = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < 1 || h < 1 || galaxyStillFits(sky.w, sky.h, w, h)) return;
      try {
        if (!paintSky(canvas, w, h, tone)) return; // no canvas: the stylesheet's own gradient stays
        sky = { w, h };
        everPainted.current = true;
        setPainted(true);
      } catch {
        /* a canvas the device refuses (out of memory): the gradient stays */
      }
    };
    // The first sky waits for a quiet moment: the page is already deep violet (the stylesheet's gradient),
    // and opening the studio matters more than its backdrop. Not every browser can say when it is idle.
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (everPainted.current) paint(); // a new theme: the sky changes with the rest of the studio
    else if (ric) idle = ric(paint, { timeout: 700 });
    else timer = window.setTimeout(paint, 60);
    // A phone's address bar sliding away is not a new sky; turning the phone or enlarging the window is.
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(paint, 180);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      if (idle) (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idle);
      window.removeEventListener("resize", onResize);
    };
  }, [turn, keep]);

  return (
    <div className="dw-sky" aria-hidden="true">
      <canvas ref={ref} className={`dw-sky-canvas${painted ? " is-on" : ""}`} />
      <span className="dw-sky-stars" />
      <span className="dw-sky-stars is-far" />
    </div>
  );
}
