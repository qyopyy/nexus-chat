import { snapProviderRequest } from "@/lib/snapAiProvider";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { canUseExtendedSnap, maxAskBytes, parseSnapAsk } from "@/lib/snapAsk";

export const maxDuration = 60;
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const limited = rateLimit(req, "snap-ask", 16, 60_000);
  if (limited) return limited;
  const session = await authenticatedRequest(req);
  if (!session) return fail("Sign in to Nexus to ask a question.", 401);
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return fail("Snap AI has not been configured on this Nexus server.", 503);
  const reader = req.body?.getReader();
  if (!reader) return fail("Missing question.", 400);
  const decoder = new TextDecoder();
  let length = 0;
  let json = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxAskBytes) { await reader.cancel(); return fail("Attachment is too large.", 413); }
      json += decoder.decode(value, { stream: true });
    }
    json += decoder.decode();
  } finally { reader.releaseLock(); }
  let body: ReturnType<typeof parseSnapAsk> = null;
  try { body = parseSnapAsk(JSON.parse(json)); } catch { /* malformed input */ }
  if (!body) return fail("Invalid question or attachment.", 400);
  if (body.extended) {
    const { data, error } = await session.client.from("profiles").select("site_role").eq("id", session.user.id).maybeSingle();
    if (error) return fail("Could not verify Extended mode access. Try again.", 503);
    if (!canUseExtendedSnap(data?.site_role)) return fail("Your account does not have Extended mode access.", 403);
  }
  const content: Record<string, string>[] = [{ type: "input_text", text: body.question }];
  for (const frame of body.frames) {
    if (frame.seconds !== undefined) content.push({ type: "input_text", text: `Video frame at ${frame.seconds.toFixed(2)} seconds` });
    content.push({ type: "input_image", image_url: frame.image, detail: "auto" });
  }
  const input = [...body.history.map(t => ({ role: t.role, content: t.text })), { role: "user", content }];
  try {
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(45_000)]);
    const response = await snapProviderRequest(() => fetch("https://api.openai.com/v1/responses", {
      method: "POST", cache: "no-store",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.OPENAI_SNAP_MODEL || "gpt-4.1-mini", store: false, max_output_tokens: body.limits.outputTokens,
        instructions: "You are Snap AI in Nexus Snap. Help with everyday questions in the user's language. For video questions you see only the supplied timestamped stills and have no audio. Be clear about details you cannot determine.",
        input }),
      signal,
    }), signal);
    if (!response.ok) return response;
    const result = await response.json() as { output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[] };
    const text = result.output?.filter(o => o.type === "message").flatMap(o => o.content || []).map(c => c.text || c.refusal || "").join("\n").trim();
    return text ? Response.json({ text }, { headers: { "Cache-Control": "no-store" } }) : fail("No answer was returned. Try rephrasing.", 502);
  } catch { return fail("The AI service was interrupted. Try again.", 503); }
}
