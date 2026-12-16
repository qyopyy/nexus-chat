import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { clipField, SOUNDCLOUD_PROXY_MAX } from "@/lib/originalsCore";
import { cookieOptions, flagEnabled, liveSession, SC_COOKIE, soundCloudConfigured, userFromRequest } from "@/lib/soundcloudServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cookieValue(req: Request) {
  const cookie = req.headers.get("cookie") || "";
  const raw = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SC_COOKIE}=`));
  return raw ? decodeURIComponent(raw.slice(SC_COOKIE.length + 1)) : undefined;
}

export async function POST(req: Request) {
  const limited = rateLimit(req, "sc-upload", 8, 10 * 60_000);
  if (limited) return limited;
  if (!soundCloudConfigured()) return NextResponse.json({ error: "SoundCloud isn't configured" }, { status: 503 });
  if (!(await flagEnabled("soundcloud_import"))) return NextResponse.json({ error: "SoundCloud is turned off" }, { status: 403 });
  const user = await userFromRequest(req);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { session, sealed } = await liveSession(cookieValue(req));
  const finish = (body: unknown, status = 200) => {
    const res = NextResponse.json(body, { status });
    if (sealed) res.cookies.set(SC_COOKIE, sealed, cookieOptions(60 * 60 * 24 * 30));
    return res;
  };
  if (!session || session.userId !== user.id) return finish({ error: "Connect SoundCloud first" }, 401);
  const form = await req.formData();
  const audio = form.get("audio");
  const artwork = form.get("artwork");
  const title = clipField(String(form.get("title") ?? ""), 100);
  const description = clipField(String(form.get("description") ?? ""), 2000);
  const sharing = form.get("sharing") === "public" ? "public" : "private";
  if (!(audio instanceof File) || audio.size <= 0) return finish({ error: "Choose an audio file" }, 400);
  if (audio.size > SOUNDCLOUD_PROXY_MAX) return finish({ error: "That file is over 4 MB. Nexus converts longer songs to 128 kbps MP3 before sending." }, 413);
  if (!/^audio\//.test(audio.type) && !/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(audio.name)) {
    return finish({ error: "SoundCloud needs an audio file (MP3, WAV, M4A, AAC, OGG, or FLAC)." }, 400);
  }
  const out = new FormData();
  out.set("track[title]", title || "Untitled");
  out.set("track[description]", description);
  out.set("track[sharing]", sharing);
  out.set("track[asset_data]", audio, audio.name || "track.mp3");
  if (artwork instanceof File && artwork.size > 0 && artwork.size < 8 * 1024 * 1024 && /^image\//.test(artwork.type)) {
    out.set("track[artwork_data]", artwork, artwork.name || "cover.jpg");
  }
  const res = await fetch("https://api.soundcloud.com/tracks", {
    method: "POST",
    headers: { Authorization: `OAuth ${session.access}`, Accept: "application/json; charset=utf-8" },
    body: out,
  });
  const data = (await res.json().catch(() => null)) as { permalink_url?: string; title?: string; errors?: { error_message?: string }[]; error?: string } | null;
  if (!res.ok) {
    const message = data?.errors?.[0]?.error_message || data?.error || `SoundCloud refused the upload (${res.status})`;
    return finish({ error: message }, res.status === 401 ? 401 : 502);
  }
  return finish({ title: data?.title || title, url: data?.permalink_url || "" });
}
