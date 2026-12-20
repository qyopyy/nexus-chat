import { APPEARANCE_KEY, BG_ANIMS, DEFAULT_APPEARANCE, FONTS, THEMES, paint } from "@/lib/theme";
import { CHRISTMAS_THEME_ID, WINTER_SEASON } from "@/lib/winter";

/** Applies the saved theme before first paint (no flash of default colors). */
export default function ThemeBoot() {
  const js =
    `(function(){try{var s=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)});` +
    `var a=Object.assign(${JSON.stringify(DEFAULT_APPEARANCE)},s?JSON.parse(s):{});` +
    // Seasonal default (mirrors resolveAppearance): Winter Christmas until
    // the user explicitly picks a theme in Settings.
    `if(a.snowFxChoice)a.snowFx=a.snowFxChoice;` +
    `if(a.christmasLightsChoice!==null&&a.christmasLightsChoice!==undefined)a.christmasLights=a.christmasLightsChoice;` +
    `if(a.themeChoiceSeason!==${JSON.stringify(WINTER_SEASON)}){a.theme=${JSON.stringify(CHRISTMAS_THEME_ID)};` +
    `if(!a.snowFxChoice&&(!a.snowFx||a.snowFx==="off"))a.snowFx="light";` +
    `if(a.christmasLightsChoice===null||a.christmasLightsChoice===undefined)a.christmasLights=true;}` +
    // Christmas sound on by default; explicit Settings choice wins.
    `a.christmasSound=a.christmasSoundChoice!==false;` +
    `(${paint.toString()})(a,${JSON.stringify(THEMES)},${JSON.stringify(FONTS)},${JSON.stringify(BG_ANIMS)});}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}
