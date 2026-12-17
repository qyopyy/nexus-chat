import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const COMMAND = /\b(drive|steer|engage|enable|activate|summon|honk|unlock|lock|remote start|start climate|turn on)\b/i;
const REFUSAL = "Nexus only reads this car. It cannot drive it, engage Autopilot, or send a command.";

/**
 * POST /api/tesla/assist { question, note }
 * Restates a note that was already computed from the car reading.
 * The model cannot add driving steps or vehicle commands.
 */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "tesla-assist", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { question?: unknown; note?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 300) : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 800) : "";
  if (!note) return wumpJson({ error: "Missing note" }, 400);
  if (COMMAND.test(question)) return wumpJson({ text: REFUSAL });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return wumpJson({ text: note, fallback: true });
  const system = "You are the passenger assist on a Nexus Tesla screen. Restate the note for the question in two short sentences. Do not add driving steps, stalk gestures, or any way to control the car. Do not say Nexus can drive, lock, honk, or start anything. If the note says Nexus cannot do something, keep that. No preamble.";
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.TRANSLATE_MODEL || "claude-haiku-5-5",
        max_tokens: 220,
        system,
        messages: [{ role: "user", content: `Question: ${question || "(none)"}\nNote:\n${note}` }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return wumpJson({ text: note, fallback: true });
    const payload = (await response.json()) as { content?: { type: string; text?: string }[] };
    const text = (payload.content ?? []).map((part) => (part.type === "text" ? part.text ?? "" : "")).join("").trim();
    if (!text || text.length > 500 || COMMAND.test(text)) return wumpJson({ text: note, fallback: true });
    return wumpJson({ text });
  } catch {
    return wumpJson({ text: note, fallback: true });
  }
}
