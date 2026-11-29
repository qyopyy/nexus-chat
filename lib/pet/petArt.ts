// The pet drawn as SVG (240 x 240, sitting, facing you). Input is validated so the string is always safe markup.
import { darken, lighten } from "./petColor";
import { cleanLook, type PetLook } from "./petLook";

export type Mood = "happy" | "content" | "excited" | "hungry" | "sad" | "sleepy" | "dirty" | "sleeping";
export const MOODS: Mood[] = ["happy", "content", "excited", "hungry", "sad", "sleepy", "dirty", "sleeping"];
export type AccId = "party" | "bow" | "glasses" | "crown" | "scarf" | "phones";
export const ACCS: AccId[] = ["party", "bow", "glasses", "crown", "scarf", "phones"];
const isAcc = (v: unknown): v is AccId => ACCS.includes(v as AccId);

const ink = "#2a2230";

function eyes(look: PetLook, mood: Mood): string {
  const L = 97;
  const R = 143;
  const y = 98;
  if (mood === "sleeping" || mood === "sleepy") return `<path d="M${L - 10} ${y + 2} q10 8 20 0 M${R - 10} ${y + 2} q10 8 20 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" class="pet-eyes"/>`;
  if (mood === "happy" || mood === "excited") {
    const open = mood === "excited";
    return open
      ? `<g class="pet-eyes">${[L, R].map((x) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="13" fill="${ink}"/><ellipse cx="${x}" cy="${y}" rx="8" ry="10" fill="${look.eye}"/><ellipse cx="${x}" cy="${y + 1}" rx="4.5" ry="7" fill="${ink}"/><circle cx="${x - 3}" cy="${y - 5}" r="3.4" fill="#fff"/><circle cx="${x + 4}" cy="${y + 4}" r="1.8" fill="#fff"/>`).join("")}</g>`
      : `<path d="M${L - 10} ${y + 5} q10 -14 20 0 M${R - 10} ${y + 5} q10 -14 20 0" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round" class="pet-eyes"/>`;
  }
  const sad = mood === "sad" || mood === "hungry";
  const ry = sad ? 11 : 12;
  const brow = sad ? `<path d="M${L - 11} ${y - 16} l17 5 M${R + 11} ${y - 16} l-17 5" stroke="${darken(look.fur, 0.45)}" stroke-width="4" stroke-linecap="round" fill="none"/>` : "";
  const pair = [L, R].map((x) => `<ellipse cx="${x}" cy="${y}" rx="10" ry="${ry}" fill="${ink}"/><ellipse cx="${x}" cy="${y}" rx="7.4" ry="${ry - 2}" fill="${look.eye}"/><ellipse cx="${x}" cy="${y + 1}" rx="4" ry="${ry - 5}" fill="${ink}"/><circle cx="${x - 2.5}" cy="${y - 4}" r="3" fill="#fff"/>`).join("");
  return `${brow}<g class="pet-eyes">${pair}</g>`;
}

function mouth(look: PetLook, mood: Mood): string {
  const dog = look.species === "dog";
  if (mood === "sleeping") return `<path d="M112 121 q8 4 16 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  if (mood === "happy" || mood === "excited") {
    const tongue = dog ? `<path d="M113 128 q7 14 14 0 z" fill="#ef7a8f" stroke="${ink}" stroke-width="2"/>` : "";
    return `<path d="M120 114 v6 M120 120 q-9 9 -17 1 M120 120 q9 9 17 1" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>${tongue}`;
  }
  if (mood === "hungry") return `<ellipse cx="120" cy="127" rx="6" ry="7" fill="${ink}"/><path d="M120 114 v5" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  if (mood === "sad" || mood === "dirty") return `<path d="M120 114 v4 M120 118 q-8 -6 -15 1 M120 118 q8 -6 15 1" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>`;
  return `<path d="M120 114 v5 M120 119 q-7 5 -13 1 M120 119 q7 5 13 1" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>`;
}

function pattern(look: PetLook): { head: string; body: string } {
  const d = darken(look.fur2, 0.1);
  if (look.pattern === "tabby")
    return {
      head: `<path d="M120 46 v14 M104 50 l4 12 M136 50 l-4 12" stroke="${d}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M64 98 h14 M64 110 h12 M176 98 h-14 M176 110 h-12" stroke="${d}" stroke-width="4.5" stroke-linecap="round" fill="none"/>`,
      body: `<path d="M68 150 q10 4 18 -2 M64 168 q12 6 24 0 M66 186 q12 6 22 0 M172 150 q-10 4 -18 -2 M176 168 q-12 6 -24 0 M174 186 q-12 6 -22 0" stroke="${d}" stroke-width="5.5" stroke-linecap="round" fill="none"/>`,
    };
  if (look.pattern === "spots")
    return {
      head: `<ellipse cx="90" cy="84" rx="25" ry="23" fill="${look.fur2}" opacity=".95"/>`,
      body: `<ellipse cx="164" cy="170" rx="19" ry="25" fill="${look.fur2}"/><ellipse cx="82" cy="196" rx="12" ry="9" fill="${look.fur2}"/>`,
    };
  if (look.pattern === "bicolor")
    return {
      head: `<path d="M120 50 C104 66 106 84 120 100 C134 84 136 66 120 50 Z" fill="${look.belly}"/>`,
      body: `<ellipse cx="120" cy="170" rx="38" ry="46" fill="${look.belly}"/>`,
    };
  return { head: "", body: "" };
}

function acc(id: AccId): { front: string; back?: string } {
  switch (id) {
    case "party":
      return { front: `<g class="pet-acc"><path d="M98 54 L120 2 L142 54 Z" fill="#f472b6" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M106 40 l24 -10 M110 28 l16 -7" stroke="#fde047" stroke-width="4" stroke-linecap="round"/><circle cx="120" cy="3" r="7" fill="#fde047" stroke="${ink}" stroke-width="2"/></g>` };
    case "crown":
      return { front: `<g class="pet-acc"><path d="M92 54 L96 22 L108 40 L120 16 L132 40 L144 22 L148 54 Z" fill="#facc15" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="96" cy="22" r="4" fill="#ef4444"/><circle cx="120" cy="16" r="4.5" fill="#3b82f6"/><circle cx="144" cy="22" r="4" fill="#22c55e"/></g>` };
    case "bow":
      return { front: `<g class="pet-acc"><path d="M120 150 L98 138 L98 162 Z M120 150 L142 138 L142 162 Z" fill="#ef4444" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="120" cy="150" r="7" fill="#b91c1c" stroke="${ink}" stroke-width="2.5"/></g>` };
    case "scarf":
      return { front: `<g class="pet-acc"><path d="M74 146 Q120 168 166 146 L170 160 Q120 182 70 160 Z" fill="#38bdf8" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M146 160 l8 34 l16 -6 l-6 -30 Z" fill="#0ea5e9" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><path d="M92 156 l4 8 M112 162 l3 8 M134 160 l2 8" stroke="#e0f2fe" stroke-width="3" stroke-linecap="round"/></g>` };
    case "glasses":
      return { front: `<g class="pet-acc" fill="rgba(147,197,253,.28)" stroke="${ink}" stroke-width="4"><circle cx="97" cy="98" r="19"/><circle cx="143" cy="98" r="19"/><path d="M116 96 q4 -4 8 0" fill="none"/><path d="M78 94 l-14 -6 M162 94 l14 -6" fill="none" stroke-linecap="round"/></g>` };
    case "phones":
      return { front: `<g class="pet-acc"><path d="M66 90 C62 38 178 38 174 90" fill="none" stroke="#1f2937" stroke-width="8" stroke-linecap="round"/><rect x="54" y="82" width="20" height="34" rx="9" fill="#ef4444" stroke="${ink}" stroke-width="2.5"/><rect x="166" y="82" width="20" height="34" rx="9" fill="#ef4444" stroke="${ink}" stroke-width="2.5"/></g>` };
  }
}

/** SVG markup for the pet. `accs` that are not known are ignored. */
export function petSvg(lookIn: unknown, mood: Mood = "content", accsIn: unknown[] = []): string {
  const look = cleanLook(lookIn);
  const m: Mood = MOODS.includes(mood) ? mood : "content";
  const accs = [...new Set(accsIn.filter(isAcc))];
  const cat = look.species === "cat";
  const pat = pattern(look);
  const earColor = look.ear;
  const dirty = m === "dirty" ? `<g opacity=".55" fill="#7a5a3a"><circle cx="90" cy="176" r="5"/><circle cx="150" cy="162" r="4"/><circle cx="130" cy="196" r="5"/><circle cx="104" cy="70" r="3.5"/><circle cx="148" cy="112" r="3"/></g><g class="pet-flies" fill="none" stroke="#6b7280" stroke-width="2"><path d="M40 60 q6 -8 12 0 q6 -8 12 0"/><path d="M180 44 q6 -8 12 0 q6 -8 12 0"/></g>` : "";
  const ears = cat
    ? `<g class="pet-ear-l"><path d="M66 78 L74 26 L116 50 Z" fill="${look.fur}"/><path d="M76 66 L80 40 L102 54 Z" fill="${earColor}"/></g><g class="pet-ear-r"><path d="M174 78 L166 26 L124 50 Z" fill="${look.fur}"/><path d="M164 66 L160 40 L138 54 Z" fill="${earColor}"/></g>`
    : `<g class="pet-ear-l"><ellipse cx="66" cy="92" rx="21" ry="40" transform="rotate(14 66 92)" fill="${earColor}"/></g><g class="pet-ear-r"><ellipse cx="174" cy="92" rx="21" ry="40" transform="rotate(-14 174 92)" fill="${earColor}"/></g>`;
  const tail = cat
    ? `<g class="pet-tail"><path d="M168 200 C206 204 214 160 196 142 C190 136 196 126 204 128" fill="none" stroke="${look.fur}" stroke-width="17" stroke-linecap="round"/><path d="M200 130 l4 -3" stroke="${look.fur2}" stroke-width="17" stroke-linecap="round"/></g>`
    : `<g class="pet-tail"><path d="M170 198 C196 196 206 170 198 150" fill="none" stroke="${look.fur}" stroke-width="19" stroke-linecap="round"/></g>`;
  const muzzle = cat ? `<ellipse cx="120" cy="118" rx="22" ry="15" fill="${look.belly}"/>` : `<ellipse cx="120" cy="120" rx="27" ry="21" fill="${look.belly}"/>`;
  const nose = cat ? `<path d="M113 107 h14 l-7 8 z" fill="${look.nose}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>` : `<ellipse cx="120" cy="108" rx="10.5" ry="7.5" fill="${look.nose}"/><ellipse cx="117" cy="105.5" rx="3.5" ry="2" fill="#fff" opacity=".45"/>`;
  const whiskers = cat ? `<g stroke="${lighten(ink, 0.2)}" stroke-width="2" stroke-linecap="round" opacity=".8"><path d="M96 116 l-34 -6 M96 122 l-34 4 M144 116 l34 -6 M144 122 l34 4"/></g>` : "";
  const blush = m === "happy" || m === "excited" ? `<ellipse cx="80" cy="116" rx="9" ry="6" fill="#fb7185" opacity=".35"/><ellipse cx="160" cy="116" rx="9" ry="6" fill="#fb7185" opacity=".35"/>` : "";
  const zz = m === "sleeping" ? `<g class="pet-zz" font-family="system-ui,sans-serif" font-weight="800" fill="#bfdbfe"><text x="172" y="60" font-size="26">Z</text><text x="192" y="38" font-size="20">z</text><text x="206" y="20" font-size="15">z</text></g>` : "";
  const sweat = m === "hungry" ? `<path d="M170 76 q6 12 0 18 q-6 -6 0 -18 z" fill="#7dd3fc" stroke="#38bdf8" stroke-width="1.5"/>` : "";
  const sparkle = m === "excited" ? `<g class="pet-sparkle" fill="#fde047"><path d="M36 70 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 z"/><path d="M204 96 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z"/></g>` : "";
  const back = accs.map((a) => acc(a).back ?? "").join("");
  const front = accs.filter((a) => a === "scarf" || a === "bow").map((a) => acc(a).front).join("");
  const top = accs.filter((a) => a !== "scarf" && a !== "bow").map((a) => acc(a).front).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="${cat ? "Cat" : "Dog"}" class="pet-svg">` +
    `<ellipse cx="120" cy="226" rx="70" ry="9" fill="#000" opacity=".22"/>` +
    back +
    tail +
    `<ellipse cx="120" cy="172" rx="58" ry="52" fill="${look.fur}"/><ellipse cx="120" cy="184" rx="35" ry="35" fill="${look.belly}"/>` +
    pat.body +
    `<ellipse cx="94" cy="216" rx="18" ry="11" fill="${look.belly}" stroke="${darken(look.fur, 0.2)}" stroke-width="2"/><ellipse cx="146" cy="216" rx="18" ry="11" fill="${look.belly}" stroke="${darken(look.fur, 0.2)}" stroke-width="2"/>` +
    ears +
    (cat ? `<ellipse cx="120" cy="100" rx="60" ry="52" fill="${look.fur}"/>` : `<circle cx="120" cy="98" r="56" fill="${look.fur}"/>`) +
    pat.head +
    muzzle +
    blush +
    eyes(look, m) +
    nose +
    mouth(look, m) +
    whiskers +
    front +
    top +
    dirty +
    sweat +
    sparkle +
    zz +
    `</svg>`
  );
}
