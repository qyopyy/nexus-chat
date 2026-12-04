import { episodeSource, isDirectVideo, subvitoUrl } from "@/lib/subvita";

const error = (message: string, status: number) => Response.json({ error: message }, { status });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const url = subvitoUrl(params.get("url") || "");
  if (!url) return error("Enter a SubVito episode or video link.", 400);
  try {
    if (params.get("download") === "1") {
      if (!isDirectVideo(url.href)) return error("Open an episode first to find its video.", 400);
      const range = request.headers.get("range");
      const upstream = await fetch(url, {
        redirect: "error", cache: "no-store", signal: request.signal,
        headers: range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : {},
      });
      const type = upstream.headers.get("content-type")?.split(";")[0] || "";
      if (!upstream.ok || !upstream.body || !(type.startsWith("video/") || type === "application/octet-stream")) {
        await upstream.body?.cancel();
        return error("SubVito could not serve this video file.", upstream.status === 416 ? 416 : 502);
      }
      const filename = url.pathname.split("/").pop()!.replace(/[^a-zA-Z0-9._-]/g, "_");
      const headers = new Headers({ "content-type": type, "content-disposition": `attachment; filename="${filename}"`, "cache-control": "no-store" });
      for (const key of ["content-range", "accept-ranges", "content-length"]) {
        const value = upstream.headers.get(key);
        if (value && !upstream.headers.has("content-encoding")) headers.set(key, value);
      }
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    if (isDirectVideo(url.href)) return Response.json({ src: url.href });
    // Follow canonical page redirects only after validating each destination.
    let page = url;
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetch(page, { redirect: "manual", signal: AbortSignal.timeout(10000) });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        const next = location && subvitoUrl(new URL(location, page).href);
        if (!next) break;
        page = next;
        continue;
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
        await response.body?.cancel();
        break;
      }
      const src = episodeSource(await response.text(), page);
      if (src) return Response.json({ src });
      break;
    }
    return error("This page has no supported video file. Open it on SubVito to continue.", 422);
  } catch {
    return error("SubVito could not be reached. Try again or open the original link.", 502);
  }
}
