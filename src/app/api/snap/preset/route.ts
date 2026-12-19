import { rateLimit } from "@/lib/apiGuard";
import { cameraPreset } from "@/lib/cameraPreset";
import { snapProviderRequest } from "@/lib/snapAiProvider";
import { userFromRequest } from "@/lib/soundcloudServer";

export const maxDuration = 180;
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const limited = rateLimit(req, "snap-preset", 5, 60000);
  if (limited) return limited;
  if (!await userFromRequest(req)) return fail("Sign in to edit a photo.", 401);
  const preset = cameraPreset(new URL(req.url).searchParams.get("command") || "");
  if (!preset) return fail("Unknown camera preset.", 400);
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return fail("Image editing is not configured on this server.", 503);
  const reader = req.body?.getReader();
  if (!reader) return fail("Choose a photo first.", 400);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 850000) { await reader.cancel(); return fail("Photo exceeds the edit size limit.", 413); }
      chunks.push(new Uint8Array(value));
    }
  } finally { reader.releaseLock(); }
  const image = new Blob(chunks, { type: "image/jpeg" });
  const header = new Uint8Array(await image.slice(0, 3).arrayBuffer());
  if (header[0] !== 255 || header[1] !== 216 || header[2] !== 255) return fail("Expected a JPEG photo.", 400);
  const form = new FormData();
  form.set("image", image, "source.jpg");
  form.set("prompt", preset.prompt);
  form.set("model", process.env.OPENAI_SNAP_IMAGE_MODEL || "gpt-image-1.5");
  form.set("output_format", "jpeg");
  try {
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(160000)]);
    const response = await snapProviderRequest(() => fetch("https://api.openai.com/v1/images/edits", {
      method: "POST", headers: { Authorization: "Bearer " + key }, body: form, signal,
    }), signal);
    if (!response.ok) return response;
    const output = (await response.json()).data?.[0]?.b64_json;
    if (typeof output !== "string" || !output.startsWith("/9j/")) return fail("No edited photo was returned.", 502);
    return new Response(Buffer.from(output, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
  } catch { return fail("The image edit was interrupted. Try again.", 503); }
}
