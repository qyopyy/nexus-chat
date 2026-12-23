/**
 * Thank-You Card Maker (slate 2026-12-23) — turn the advent gifts you opened
 * (or any kind moment) into a shareable thank-you card: pick a design, write
 * the message, render a real PNG on a canvas, download or copy it. Pure text
 * + design model here; the component owns the canvas.
 */

export type CardDesign = {
  id: string;
  name: string;
  bg: [string, string];
  fg: string;
  accent: string;
  emoji: string;
};

export const CARD_DESIGNS: CardDesign[] = [
  { id: "classic-red", name: "Classic Red", bg: ["#7f1d1d", "#450a0a"], fg: "#fff7ed", accent: "#fbbf24", emoji: "🎄" },
  { id: "midnight", name: "Midnight Pine", bg: ["#052e16", "#02120a"], fg: "#ecfdf5", accent: "#4ade80", emoji: "🌲" },
  { id: "frost", name: "Frost", bg: ["#0c4a6e", "#082f49"], fg: "#f0f9ff", accent: "#7dd3fc", emoji: "❄️" },
  { id: "gold", name: "Gold Foil", bg: ["#451a03", "#1c0a00"], fg: "#fef3c7", accent: "#f59e0b", emoji: "✨" },
  { id: "candy", name: "Candy Cane", bg: ["#881337", "#4c0519"], fg: "#fff1f2", accent: "#fda4af", emoji: "🍬" },
  { id: "aurora", name: "Aurora", bg: ["#1e1b4b", "#0f0529"], fg: "#ede9fe", accent: "#a78bfa", emoji: "🌌" },
];

export const CARD_TEMPLATES: { id: string; label: string; text: string }[] = [
  { id: "gift", label: "For a gift", text: "Thank you for the gift — it genuinely made my day. 🎁" },
  { id: "finale", label: "Finale door", text: "The big finale door! Thank you for making this December one to remember. 🌟" },
  { id: "support", label: "For support", text: "Thank you for being there this year — every stream, share and kind word counted. ❤️" },
  { id: "collab", label: "For a collaborator", text: "Thank you for creating with me this year. Here's to more music in the new one! 🎶" },
  { id: "blank", label: "Blank", text: "" },
];

export type ThankYouCard = {
  designId: string;
  to: string;
  from: string;
  message: string;
  giftLine: string; // e.g. "🎁 Day 24: … (Legendary)" — optional
};

export function cardLines(card: ThankYouCard): { title: string; body: string[]; footer: string } {
  const body = (card.message || "Thank you!").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6);
  return {
    title: card.to.trim() ? `Thank you, ${card.to.trim()}!` : "Thank you!",
    body: card.giftLine ? [...body, "", card.giftLine] : body,
    footer: card.from.trim() ? `— ${card.from.trim()}` : "— with thanks, via Nexus 🎄",
  };
}

/** Greedy word-wrap to a max character count (canvas has no wrapping). */
export function wrapText(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      if (line && line.length + 1 + w.length > maxChars) {
        out.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function designById(id: string): CardDesign {
  return CARD_DESIGNS.find((d) => d.id === id) ?? CARD_DESIGNS[0];
}
