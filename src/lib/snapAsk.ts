export type SnapTurn = { role: "user" | "assistant"; text: string };
export type SnapFrame = { image: string; seconds?: number };
export const maxAskBytes = 3_900_000;
export const maxFrameChars = 850_000;

export function parseSnapAsk(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { question, history, frames } = value as Record<string, unknown>;
  if (typeof question !== "string" || !question.trim() || question.length > 3000) return null;
  if (!Array.isArray(history) || history.length > 12 || !Array.isArray(frames) || frames.length > 4) return null;
  const turns: SnapTurn[] = [];
  for (const t of history) {
    if (!t || !["user", "assistant"].includes(t.role) || typeof t.text !== "string" || t.text.length > 8000) return null;
    turns.push({ role: t.role, text: t.text });
  }
  const media: SnapFrame[] = [];
  for (const f of frames) {
    if (!f || typeof f.image !== "string" || f.image.length > maxFrameChars ||
        !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(f.image)) return null;
    if (f.seconds !== undefined && (!Number.isFinite(f.seconds) || f.seconds < 0)) return null;
    media.push({ image: f.image, seconds: f.seconds });
  }
  return { question: question.trim(), history: turns, frames: media };
}
