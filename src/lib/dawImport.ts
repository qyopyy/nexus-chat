// 999 Studio — bringing a preset in from another app, by its recipe (1.102.0).
// Pure: no DOM, no network.
//
// Other apps do not hand their presets out. A BandLab preset, for one, is
// shared as a link that opens inside BandLab; the page behind it carries no
// settings, and there is no file to export. What a person does have is the
// recipe: the effects in their chain, in their own words, with a setting
// here and there ("AutoPitch Modern Rap", "Studio Reverb 30%", "Filter Echo
// 1/8"). readChain() turns such a list into the nearest rack this studio
// can build from its own effects, and says line by line what it made of
// each one, including what it had to leave out.
//
// It is a starting point to tune by ear, not a copy: the other app's
// effects are not these effects.

import { type DawFx, type DelayDiv, type ReverbType, type TuneStyle, TUNE_STYLES, cleanFx, defaultFx } from "./daw.ts";

export type RackModule = "AutoPitch" | "Noise remover" | "EQ" | "De-esser" | "Compressor" | "Drive" | "Filter" | "Chorus" | "Delay" | "Reverb";

export interface ChainLine {
  /** the line as it was written, tidied */
  text: string;
  /** the effect of ours it became, or null when it has no counterpart here */
  module: RackModule | null;
  /** what was set, or why it was left out */
  note: string;
}

export interface ChainImport {
  fx: DawFx;
  lines: ChainLine[];
  /** how many lines became part of the rack */
  used: number;
  /** a web address was pasted: the app it belongs to ("BandLab"), or "that site" */
  link: string | null;
}

export const CHAIN_TEXT_MAX = 4000;
export const CHAIN_LINES_MAX = 40;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** "30%" anywhere, or a bare 0–100 after a word like mix / wet / amount. Null when the line gives none. */
function amountIn(line: string): number | null {
  const p = /(\d{1,3}(?:[.,]\d+)?)\s*%/.exec(line);
  if (p) return clamp(parseFloat(p[1].replace(",", ".")) / 100, 0, 1);
  const w = /\b(?:mix|wet|amount|blend|level|depth|strength|send)\s*(?:at|of|to|:|=)?\s*(\d{1,3})\b(?!\s*(?:ms|hz|khz|db|s\b))/i.exec(line);
  return w ? clamp(parseInt(w[1], 10) / 100, 0, 1) : null;
}

const has = (line: string, re: RegExp) => re.test(line);

function hzIn(line: string): number | null {
  const k = /(\d+(?:[.,]\d+)?)\s*khz/i.exec(line);
  if (k) return parseFloat(k[1].replace(",", ".")) * 1000;
  const h = /(\d{2,5})\s*hz/i.exec(line);
  return h ? parseInt(h[1], 10) : null;
}

function msIn(line: string): number | null {
  const m = /(\d{1,4})\s*ms\b/i.exec(line);
  return m ? parseInt(m[1], 10) : null;
}

/** Hz → the low-cut knob (the inverse of lowCutHz in daw.ts). */
const lowCutKnob = (hz: number) => clamp(Math.log(clamp(hz, 20, 500) / 20) / Math.log(25), 0, 1);
/** Hz → the filter knob (the inverse of cutoffHz in daw.ts). */
const cutoffKnob = (hz: number) => clamp(Math.log(clamp(hz, 120, 18000) / 120) / Math.log(150), 0, 1);

const DIV_LABEL: Record<DelayDiv, string> = { "1/2": "1/2", "1/4": "1/4", "1/8d": "1/8 dot", "1/8": "1/8", "1/8t": "1/8 triplet", "1/16": "1/16" };

function delayDivIn(line: string): DelayDiv | null {
  const l = line.toLowerCase();
  if (/1\s*\/\s*8\s*(?:d\b|dot)|dotted\s*(?:eighth|8th)|dotted\s*1\s*\/\s*8/.test(l)) return "1/8d";
  if (/1\s*\/\s*8\s*t\b|triplet/.test(l)) return "1/8t";
  if (/1\s*\/\s*16|sixteenth|16th/.test(l)) return "1/16";
  if (/1\s*\/\s*8|eighth|8th/.test(l)) return "1/8";
  if (/1\s*\/\s*4|quarter/.test(l)) return "1/4";
  if (/1\s*\/\s*2|\bhalf\b/.test(l)) return "1/2";
  if (/slap/.test(l)) return "1/16";
  const ms = msIn(line);
  // No tempo is known here, so a time in milliseconds lands on the nearest note value at a middling tempo.
  if (ms !== null) return ms < 140 ? "1/16" : ms < 260 ? "1/8" : ms < 370 ? "1/8d" : ms < 600 ? "1/4" : "1/2";
  return null;
}

const STYLE_LABEL = Object.fromEntries(TUNE_STYLES.map((s) => [s.id, s.label])) as Record<TuneStyle, string>;

/** Effects other apps have that this rack does not. */
const MISSING: [RegExp, string][] = [
  [/formant|pitch\s*shift/i, "formant or pitch shifter"],
  [/tremolo|vibrato|auto-?\s*pan/i, "tremolo, vibrato or auto-pan"],
  [/vocoder|talk\s*box/i, "vocoder"],
];

type Draft = { fx: DawFx; on: Set<RackModule> };

function applyLine(d: Draft, raw: string): ChainLine {
  const text = raw;
  const l = raw.toLowerCase();
  const amt = amountIn(raw);
  const fx = d.fx;
  const again = (m: RackModule) => (d.on.has(m) ? " (added to the one above)" : "");
  const mark = (m: RackModule, note: string): ChainLine => {
    const line = { text, module: m, note: note + again(m) };
    d.on.add(m);
    return line;
  };

  // Echoes first: "Tape Delay" and "Filter Echo" are delays, not tape or a filter.
  if (has(l, /delay|echo|slap|ping[\s-]*pong|\bthrow/)) {
    const div = delayDivIn(raw) ?? (d.on.has("Delay") ? fx.delayDiv : "1/8d");
    const slap = /slap/.test(l);
    const fbm = /(?:feedback|repeats?)\s*(?:at|of|to|:|=)?\s*(\d{1,3})\s*%?/i.exec(raw);
    const wet = amt ?? (has(l, /throw|subtle|light|touch/) ? 0.12 : has(l, /heavy|long|wash|big/) ? 0.3 : 0.18);
    fx.delayOn = true;
    fx.delayDiv = div;
    fx.delayAmt = d.on.has("Delay") ? Math.max(fx.delayAmt, wet) : wet;
    fx.delayFb = fbm ? clamp(parseInt(fbm[1], 10) / 100, 0, 0.9) : slap ? 0.1 : d.on.has("Delay") ? fx.delayFb : 0.35;
    return mark("Delay", `${DIV_LABEL[div]}, ${pct(fx.delayAmt)} wet`);
  }

  if (has(l, /auto[\s-]*pitch|auto[\s-]*tune|pitch\s*correct|\btun(?:e|er|ing)\b|harmoni[sz]er|\bharmony\b/)) {
    const style: TuneStyle = has(l, /robot/)
      ? "robot"
      : has(l, /duet|harmon/)
        ? "duet"
        : has(l, /octave/)
          ? "octave"
          : has(l, /hard|modern\s*rap|\btrap\b|t-?pain|instant|snap|fast|rage/)
            ? "hard"
            : has(l, /natural|subtle|soft|light|gentle|slow|transparent/)
              ? "natural"
              : "classic";
    const base = TUNE_STYLES.find((s) => s.id === style) ?? TUNE_STYLES[1];
    const ms = msIn(raw);
    fx.tuneOn = true;
    fx.tuneStyle = style;
    fx.tuneAmt = amt ?? base.amt;
    fx.tuneSpeed = ms !== null ? clamp(ms / 250, 0, 1) : base.speed;
    fx.tuneKey = has(l, /chromatic/) ? "chromatic" : "song";
    return mark("AutoPitch", `${STYLE_LABEL[style]}, ${pct(fx.tuneAmt)}${fx.tuneKey === "chromatic" ? ", any note" : ""}`);
  }

  if (has(l, /reverb|\bverb\b|\bplate\b|\bhall\b|\broom\b|chamber|\bspring\b|shimmer|ambien|cathedral|church/)) {
    const type: ReverbType = has(l, /hall|cathedral|church|shimmer|large|big|huge/) ? "hall" : has(l, /room|small|ambien|chamber|spring|short/) ? "room" : "plate";
    const send = amt ?? (has(l, /large|big|wash|huge|long|wet|shimmer|cathedral|church/) ? 0.4 : has(l, /small|short|subtle|light|touch/) ? 0.12 : 0.2);
    if (!d.on.has("Reverb")) fx.reverbType = type;
    fx.reverbOn = true;
    fx.reverbAmt = d.on.has("Reverb") ? Math.max(fx.reverbAmt, send) : send;
    return mark("Reverb", `${fx.reverbType[0].toUpperCase()}${fx.reverbType.slice(1)}, ${pct(fx.reverbAmt)}`);
  }

  if (has(l, /de-?\s*ess|sibilan/)) {
    const v = amt ?? (has(l, /heavy|hard|strong/) ? 0.75 : has(l, /light|gentle|soft|subtle/) ? 0.3 : 0.5);
    fx.deessOn = true;
    fx.deessAmt = d.on.has("De-esser") ? Math.max(fx.deessAmt, v) : v;
    return mark("De-esser", pct(fx.deessAmt));
  }

  if (has(l, /\bgate\b|noise\s*(?:reduc|remov|suppress|cancel|clean)|de-?\s*nois/)) {
    const v = amt ?? (has(l, /heavy|hard|strong/) ? 0.65 : has(l, /light|gentle|soft|subtle/) ? 0.25 : 0.4);
    fx.gateOn = true;
    fx.gateAmt = d.on.has("Noise remover") ? Math.max(fx.gateAmt, v) : v;
    return mark("Noise remover", pct(fx.gateAmt));
  }

  if (has(l, /compress|\bcomp\b|limit(?:er|ing)|level+er|\bglue\b|ba-?2a|la-?2a|\b1176\b|\bfet\b|\bopto|squash|squeeze/)) {
    const v = amt ?? (has(l, /heavy|hard|aggressive|slam|squash|crush|limit|pinned/) ? 0.8 : has(l, /light|gentle|soft|subtle|slow|warm|level+er|opto|2a/) ? 0.45 : 0.6);
    fx.compOn = true;
    fx.compAmt = d.on.has("Compressor") ? Math.max(fx.compAmt, v) : v;
    return mark("Compressor", pct(fx.compAmt));
  }

  if (has(l, /telephone|\bphone\b|\bradio\b|band[\s-]*pass|walkie/)) {
    fx.lowCut = Math.max(fx.lowCut, 0.86);
    fx.cutoff = Math.min(fx.cutoff, 0.62);
    fx.reso = Math.max(fx.reso, 0.25);
    return mark("Filter", "band-limited, like a phone");
  }

  if (has(l, /low[\s-]*pass|\blpf\b|high[\s-]*cut|\bfilter\b/) && !has(l, /high[\s-]*pass|low[\s-]*cut/)) {
    const hz = hzIn(raw);
    fx.cutoff = Math.min(fx.cutoff, hz !== null ? cutoffKnob(hz) : 0.75);
    fx.reso = Math.max(fx.reso, has(l, /reso|peak|sweep/) ? 0.35 : 0.12);
    return mark("Filter", hz !== null ? `top rolled off near ${hz >= 1000 ? `${Math.round(hz / 100) / 10} kHz` : `${hz} Hz`}` : "top rolled off");
  }

  if (has(l, /\beq\d?\b|\beq[\s-]?\d|equali[sz]|graphic|parametric|high[\s-]*pass|low[\s-]*cut|\bhpf\b|presence|\bair\b|bright|shelf|tone\b/)) {
    const hz = has(l, /high[\s-]*pass|low[\s-]*cut|\bhpf\b/) ? hzIn(raw) : null;
    const dark = has(l, /dark|warm|mellow|smooth/);
    fx.lowCut = Math.max(fx.lowCut, hz !== null ? lowCutKnob(hz) : 0.5);
    if (dark) {
      fx.eqHigh = Math.min(fx.eqHigh, -0.15);
      fx.eqLow = Math.max(fx.eqLow, 0.1);
    } else {
      fx.eqHigh = Math.max(fx.eqHigh, has(l, /bright|air|presence|crisp|sparkle|shine/) ? 0.32 : 0.18);
    }
    if (has(l, /\bmid|nasal|honk|forward|cut\s*through/)) fx.eqMid = Math.max(fx.eqMid, 0.15);
    return mark("EQ", `${hz !== null ? `low cut near ${hz} Hz` : "low cut"}, ${dark ? "softer top" : "brighter top"}`);
  }

  if (has(l, /satur|\btape\b|overdrive|\bdrive\b|distort|fuzz|\bclip|crush|\bgrit|lo-?\s*fi|\bamp\b|exciter|warmth/)) {
    // "light overdrive" is a little drive, whatever the effect is called
    const v = amt ?? (has(l, /fuzz|clip|crush|blown|heavy|hard|destroy/) ? 0.7 : has(l, /light|gentle|soft|subtle|touch|slight|mild/) ? 0.22 : has(l, /distort|overdrive|\bamp\b|grit/) ? 0.5 : 0.22);
    fx.driveOn = true;
    fx.driveAmt = d.on.has("Drive") ? Math.max(fx.driveAmt, v) : v;
    if (has(l, /lo-?\s*fi/)) fx.cutoff = Math.min(fx.cutoff, 0.72);
    return mark("Drive", pct(fx.driveAmt));
  }

  if (has(l, /chorus|doubl|widen|\bwide\b|stereo|ensemble|flang|phaser|detune|dimension/)) {
    const v = amt ?? (has(l, /doubl|widen|\bwide\b|stereo/) ? 0.5 : has(l, /flang|phaser/) ? 0.35 : 0.3);
    fx.chorusOn = true;
    fx.chorusAmt = d.on.has("Chorus") ? Math.max(fx.chorusAmt, v) : v;
    return mark("Chorus", pct(fx.chorusAmt));
  }

  for (const [re, what] of MISSING) if (re.test(l)) return { text, module: null, note: `999 Studio has no ${what}: left out` };
  return { text, module: null, note: "Not an effect this studio knows by that name: left out" };
}

const LINK = /https?:\/\/[^\s<>"']+/gi;

/** The app a pasted address belongs to, for the sentence that says it cannot be read. */
function linkOwner(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "bandlab.com" || host.endsWith(".bandlab.com")) return "BandLab";
    if (host === "soundtrap.com" || host.endsWith(".soundtrap.com")) return "Soundtrap";
    return "that site";
  } catch {
    return "that site";
  }
}

/** Cut a recipe into its effects: one per line, or strung together with arrows, bars, semicolons or commas. */
export function chainParts(text: string): string[] {
  const out: string[] = [];
  for (const row of text.replace(/\r/g, "\n").split(/\n|→|->|=>|›|»|\s>\s|;|\|/)) {
    // commas inside brackets belong to the effect's own description
    const pieces: string[] = [];
    let depth = 0;
    let piece = "";
    for (const ch of row) {
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        pieces.push(piece);
        piece = "";
      } else piece += ch;
    }
    pieces.push(piece);
    let cur = "";
    const kind = (part: string): string | null => applyLine({ fx: defaultFx(), on: new Set() }, part).module ?? (MISSING.find(([re]) => re.test(part))?.[1] ?? null);
    for (const piece of pieces) {
      // A comma starts a new effect only when what follows names another one: "EQ, reverb" is two,
      // "Compressor, 8 dB" and "EQ bright, high-pass 120 Hz" are one each.
      const next = kind(piece);
      if (cur && next !== null && next !== kind(cur)) {
        out.push(cur);
        cur = piece;
      } else {
        cur = cur ? `${cur},${piece}` : piece;
      }
    }
    if (cur) out.push(cur);
  }
  return out
    .map((p) =>
      p
        .replace(/^\s*(?:[-–—•*·]+|\(?\d{1,2}[.):]?(?=\s|[A-Za-z]))\s*/, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120),
    )
    .filter((p) => /[A-Za-z]/.test(p))
    .slice(0, CHAIN_LINES_MAX);
}

/**
 * Read a recipe and build the nearest rack. Nothing is fetched: a web
 * address in the text is taken out and reported in `link`, because the page
 * behind a preset link carries no settings to read.
 */
export function readChain(text: string): ChainImport {
  const clean = (text ?? "").slice(0, CHAIN_TEXT_MAX);
  const links = clean.match(LINK) ?? [];
  const d: Draft = { fx: defaultFx(), on: new Set() };
  const lines = chainParts(clean.replace(LINK, " ")).map((part) => applyLine(d, part));
  return { fx: { ...cleanFx(d.fx), preset: "" }, lines, used: lines.filter((l) => l.module !== null).length, link: links[0] ? linkOwner(links[0]) : null };
}
