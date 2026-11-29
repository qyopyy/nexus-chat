import { autoScale, uiMultiplier } from "@/lib/uiFit";

export const FIT_KEY = "nexus.fit";

/** Pre-paint: sizes the interface for this exact screen before anything draws (no jump on load). Runs before ThemeBoot. */
export default function FitBoot() {
  const js =
    `(function(){try{var autoScale=${autoScale.toString()};var uiMultiplier=${uiMultiplier.toString()};` +
    `var c={};try{c=JSON.parse(localStorage.getItem(${JSON.stringify(FIT_KEY)})||"{}")}catch(e){}` +
    `var w=window.innerWidth,h=window.innerHeight,t=!!(window.matchMedia&&matchMedia("(pointer:coarse)").matches);` +
    `var m=uiMultiplier({w:w,h:h,touch:t},c.auto!==false,+c.pct||100);window.__nxMul=m;` +
    `document.documentElement.style.fontSize=(16*m)+"px";}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}
