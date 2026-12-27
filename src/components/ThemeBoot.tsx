import { APPEARANCE_KEY, BG_ANIMS, DEFAULT_APPEARANCE, FONTS, THEMES, paint } from "@/lib/theme";
import { CHRISTMAS_THEME_ID, DEFAULT_THEME_ID, WINTER_SEASON } from "@/lib/winter";
import { NEWYEAR_SEASON, NEWYEAR_THEME_ID } from "@/lib/newYear";

/** Applies the saved theme before first paint (no flash of default colors). */
export default function ThemeBoot() {
  const js =
    `(function(){try{var s=localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)});` +
    `var a=Object.assign(${JSON.stringify(DEFAULT_APPEARANCE)},s?JSON.parse(s):{});` +
    // Mirrors resolveAppearance: Christmas is packed away; the New Year theme is the
    // seasonal default from 26 December to 2 January for whoever had the festive look.
    `a.snowFx="off";a.christmasLights=false;a.christmasSound=false;` +
    `var n=new Date(),m=n.getMonth(),d=n.getDate(),on=(m===11&&d>=26)||(m===0&&d<=2),x=a.theme===${JSON.stringify(CHRISTMAS_THEME_ID)};` +
    `if(a.themeChoiceSeason===${JSON.stringify(NEWYEAR_SEASON)}){if(x)a.theme=${JSON.stringify(NEWYEAR_THEME_ID)};}` +
    `else if(on&&!(a.themeChoiceSeason===${JSON.stringify(WINTER_SEASON)}&&!x))a.theme=${JSON.stringify(NEWYEAR_THEME_ID)};` +
    `else if(x)a.theme=${JSON.stringify(DEFAULT_THEME_ID)};` +
    `(${paint.toString()})(a,${JSON.stringify(THEMES)},${JSON.stringify(FONTS)},${JSON.stringify(BG_ANIMS)});}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: js }} />;
}
