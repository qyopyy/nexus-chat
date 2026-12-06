export type MathStep = { question: string; answer: string; steps: string[]; blank: { x: number; y: number; width: number; height: number } | null };
export function parseWorksheet(value: unknown): MathStep[] | null {
  const items = (value as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.length || items.length > 50) return null;
  const result: MathStep[] = [];
  for (const item of items) {
    if (!item || typeof item.question !== "string" || typeof item.answer !== "string" || !Array.isArray(item.steps) || !item.steps.every((s:unknown) => typeof s === "string")) return null;
    const b = item.blank;
    const valid = b && [b.x,b.y,b.width,b.height].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      && b.width > 0 && b.height > 0 && b.x+b.width <= 1.001 && b.y+b.height <= 1.001;
    result.push({ question:item.question, answer:item.answer, steps:item.steps, blank:valid ? b : null });
  }
  return result;
}
