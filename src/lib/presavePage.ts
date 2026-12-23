/**
 * Pre-save / Release Countdown page builder (slate 2026-12-23) — build a
 * small standalone landing page for an upcoming release: artwork emoji,
 * title, artist, a live countdown to release day and one smart-link button
 * per platform. Exports a single self-contained HTML file (no external
 * assets) plus copy-ready share text. Pure; device-local.
 */

export type PresaveLink = { platform: string; url: string };
export type PresavePage = {
  id: string;
  title: string;
  artist: string;
  /** release moment, local ISO (yyyy-mm-ddThh:mm) */
  releaseAt: string;
  emoji: string;
  accent: string; // hex accent for the page
  blurb: string;
  links: PresaveLink[];
  updatedAt: number;
};

export const PRESAVE_PLATFORMS = ["Spotify", "Apple Music", "YouTube", "SoundCloud", "Beatport", "Bandcamp", "Tidal", "Deezer", "Other"] as const;

let seq = 0;
export function presaveId(): string {
  seq += 1;
  return `ps${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyPresave(): PresavePage {
  const d = new Date(Date.now() + 14 * 86400_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    id: presaveId(),
    title: "",
    artist: "",
    releaseAt: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
    emoji: "💿",
    accent: "#e63946",
    blurb: "",
    links: [{ platform: "Spotify", url: "" }],
    updatedAt: Date.now(),
  };
}

export type Countdown = { past: boolean; days: number; hours: number; minutes: number; seconds: number; totalSeconds: number };

export function countdownTo(releaseAt: string, now: number = Date.now()): Countdown {
  const target = new Date(releaseAt).getTime();
  const diff = Math.floor((target - now) / 1000);
  if (!Number.isFinite(target) || diff <= 0) return { past: true, days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  return {
    past: false,
    days: Math.floor(diff / 86400),
    hours: Math.floor((diff % 86400) / 3600),
    minutes: Math.floor((diff % 3600) / 60),
    seconds: diff % 60,
    totalSeconds: diff,
  };
}

export function validatePresave(page: PresavePage): string[] {
  const issues: string[] = [];
  if (!page.title.trim()) issues.push("Add the release title");
  if (!page.artist.trim()) issues.push("Add the artist name");
  if (!Number.isFinite(new Date(page.releaseAt).getTime())) issues.push("Pick a valid release date and time");
  const filled = page.links.filter((l) => l.url.trim());
  if (filled.length === 0) issues.push("Add at least one pre-save / smart link");
  for (const l of filled) {
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(l.url.trim())) issues.push(`The ${l.platform} link doesn't look like a URL`);
  }
  return issues;
}

const escHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A complete, dependency-free HTML page the artist can host anywhere. */
export function presaveHtml(page: PresavePage): string {
  const accent = /^#[0-9a-f]{6}$/i.test(page.accent) ? page.accent : "#e63946";
  const target = new Date(page.releaseAt).getTime();
  const links = page.links
    .filter((l) => /^https?:\/\//i.test(l.url.trim()))
    .map((l) => `      <a class="btn" href="${escHtml(l.url.trim())}" target="_blank" rel="noopener">${escHtml(l.platform)} — Pre-save</a>`)
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(page.title)} — ${escHtml(page.artist)} · Pre-save</title>
<meta property="og:title" content="${escHtml(page.title)} — ${escHtml(page.artist)}">
<meta property="og:description" content="${escHtml(page.blurb || "Pre-save the new release")}">
<style>
  :root { color-scheme: dark; }
  body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:#0b0b10; color:#f5f5f7;
         min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; }
  .card { max-width:520px; width:100%; text-align:center; background:#14141c; border:1px solid #262633; border-radius:24px; padding:36px 28px; }
  .art { font-size:84px; line-height:1; }
  h1 { margin:16px 0 4px; font-size:30px; }
  .artist { color:#a1a1aa; font-size:17px; margin:0 0 8px; }
  .blurb { color:#d4d4d8; font-size:15px; line-height:1.5; }
  .count { display:flex; gap:10px; justify-content:center; margin:24px 0; }
  .cell { background:#1d1d28; border-radius:14px; padding:10px 0; width:72px; }
  .num { font-size:26px; font-weight:800; color:${accent}; font-variant-numeric: tabular-nums; }
  .lbl { font-size:11px; letter-spacing:.12em; text-transform:uppercase; color:#a1a1aa; }
  .btn { display:block; margin:10px auto; max-width:340px; padding:13px 18px; border-radius:999px; background:${accent};
         color:#fff; text-decoration:none; font-weight:700; }
  .out { font-size:22px; font-weight:800; color:${accent}; margin:24px 0 8px; }
  footer { margin-top:22px; color:#63636e; font-size:12px; }
</style>
</head>
<body>
  <main class="card">
    <div class="art">${escHtml(page.emoji || "💿")}</div>
    <h1>${escHtml(page.title)}</h1>
    <p class="artist">${escHtml(page.artist)}</p>
    ${page.blurb ? `<p class="blurb">${escHtml(page.blurb)}</p>` : ""}
    <div id="wrap"></div>
    <div id="links">
${links}
    </div>
    <footer>Made with Nexus — Pre-save Page Builder</footer>
  </main>
<script>
  var target = ${Number.isFinite(target) ? target : 0};
  var wrap = document.getElementById("wrap");
  function pad(n){ return String(n).padStart(2,"0"); }
  function tick(){
    var diff = Math.floor((target - Date.now())/1000);
    if (diff <= 0) { wrap.innerHTML = '<div class="out">OUT NOW</div>'; return; }
    var d = Math.floor(diff/86400), h = Math.floor(diff%86400/3600), m = Math.floor(diff%3600/60), s = diff%60;
    wrap.innerHTML = '<div class="count">' +
      '<div class="cell"><div class="num">'+d+'</div><div class="lbl">days</div></div>' +
      '<div class="cell"><div class="num">'+pad(h)+'</div><div class="lbl">hrs</div></div>' +
      '<div class="cell"><div class="num">'+pad(m)+'</div><div class="lbl">min</div></div>' +
      '<div class="cell"><div class="num">'+pad(s)+'</div><div class="lbl">sec</div></div></div>';
    setTimeout(tick, 1000);
  }
  tick();
</script>
</body>
</html>`;
}

export function presaveShareText(page: PresavePage): string {
  const cd = countdownTo(page.releaseAt);
  const when = cd.past ? "OUT NOW" : `out in ${cd.days}d ${cd.hours}h`;
  const first = page.links.find((l) => l.url.trim());
  return [`${page.emoji || "💿"} ${page.title} — ${page.artist}`, `${when} · ${new Date(page.releaseAt).toLocaleDateString()}`, page.blurb, first ? `Pre-save: ${first.url.trim()}` : ""]
    .filter(Boolean)
    .join("\n");
}

const KEY = "nexus.presaves.v1";

export function loadPresaves(): PresavePage[] {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PresavePage[];
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === "string" && Array.isArray(p.links)) : [];
  } catch {
    return [];
  }
}

export function savePresaves(pages: PresavePage[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(pages.slice(0, 30)));
  } catch {
    /* in-memory only */
  }
}
