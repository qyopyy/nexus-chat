/**
 * Server-only: renders the public Nexus Team invite landing page
 * (/team/<4-digit-code>) as plain HTML with OG embed tags, mirroring the
 * server invite page (/i/<code>). The Join button deep-links into the app
 * as /?teamjoin=<code>, which opens Apps → Teams with the code prefilled.
 */

export type TeamPreviewPage = {
  id: string;
  name: string;
  icon_color: string;
  icon_emoji: string;
  code: string;
  member_count: number;
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function shell(title: string, desc: string, origin: string, code: string, body: string) {
  const url = `${origin}/team/${encodeURIComponent(code)}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}"/>
<meta property="og:type" content="website"/>
<meta property="og:site_name" content="Nexus"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(desc)}"/>
<meta property="og:url" content="${esc(url)}"/>
<meta name="twitter:card" content="summary"/>
<meta name="robots" content="noindex"/>
<link rel="icon" href="/icon-1024.png"/>
<style>
*{box-sizing:border-box;margin:0}body{min-height:100dvh;display:grid;place-items:center;background:#0b0b0f;color:#f4f2ff;font:15px/1.5 "Segoe UI",system-ui,-apple-system,sans-serif;padding:20px}
.card{width:100%;max-width:400px;background:#14161c;border:1px solid rgba(255,255,255,.09);border-radius:24px;overflow:hidden;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.5)}
.band{height:84px}
.icon{width:76px;height:76px;margin:-38px auto 0;border-radius:22px;border:4px solid #14161c;display:grid;place-items:center;font-size:36px;box-shadow:0 10px 24px rgba(0,0,0,.4)}
.body{padding:14px 22px 24px}
.kicker{font-size:10px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:#faa61a}
h1{font-size:24px;font-weight:900;margin-top:4px;overflow-wrap:anywhere}
.meta{color:#9aa3b2;font-size:13px;margin-top:6px}
.code{display:inline-block;margin-top:12px;background:rgba(0,0,0,.35);border-radius:10px;padding:6px 14px;font-family:ui-monospace,Menlo,monospace;font-size:20px;font-weight:800;letter-spacing:.3em}
.btn{display:block;margin-top:18px;background:#faa61a;color:#000;font-weight:800;border-radius:999px;padding:12px;text-decoration:none}
.ghost{display:block;margin-top:10px;color:#9aa3b2;text-decoration:none;font-size:13px}
</style></head><body>${body}</body></html>`;
}

export function renderTeamPage(preview: TeamPreviewPage, origin: string): string {
  const joinUrl = `${origin}/?teamjoin=${encodeURIComponent(preview.code)}`;
  const desc = `Join ${preview.name} on Nexus — a team of ${preview.member_count}. Enter code ${preview.code} in Apps → Teams, or tap Join.`;
  const body = `<main class="card">
  <div class="band" style="background:linear-gradient(135deg, ${esc(preview.icon_color)}cc, #14161c)"></div>
  <div class="icon" style="background:${esc(preview.icon_color)}">${esc(preview.icon_emoji || "🏆")}</div>
  <div class="body">
    <div class="kicker">Team invite</div>
    <h1>${esc(preview.name)}</h1>
    <p class="meta">${preview.member_count.toLocaleString()} member${preview.member_count === 1 ? "" : "s"} · Nexus Teams</p>
    <div><span class="code">${esc(preview.code)}</span></div>
    <a class="btn" href="${esc(joinUrl)}">Join team</a>
    <a class="ghost" href="${esc(origin)}/">Open Nexus</a>
  </div>
</main>`;
  return shell(`${preview.name} — Nexus Team`, desc, origin, preview.code, body);
}

export function teamNotFound(origin: string, code: string): string {
  const body = `<main class="card">
  <div class="band" style="background:linear-gradient(135deg, #3a3f4bcc, #14161c)"></div>
  <div class="icon" style="background:#3a3f4b">🔍</div>
  <div class="body">
    <div class="kicker">Team invite</div>
    <h1>No team with that code</h1>
    <p class="meta">The code <b>${esc(code)}</b> doesn't match a Nexus Team — it may have been regenerated. Ask the team for their current code.</p>
    <a class="btn" href="${esc(origin)}/">Open Nexus</a>
  </div>
</main>`;
  return shell("Team not found — Nexus", "That team code doesn't match a Nexus Team.", origin, code, body);
}
