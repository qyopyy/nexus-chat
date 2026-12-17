/** HTML for the iOS 12 WKWebView shells. The page itself stays ES5. */

const CSS = `
html, body { margin: 0; height: 100%; background: #07060f; color: #f3f6ff; font: 16px -apple-system, BlinkMacSystemFont, sans-serif; }
body { min-height: 100%; min-height: -webkit-fill-available; }
button, input { font: inherit; }
.screen { position: absolute; top: 0; right: 0; bottom: 0; left: 0; }
.pad { padding: 16px; padding-top: 28px; }
h1 { margin: 0 0 8px; font-size: 28px; }
.muted, .note { color: #b7c7bf; font-size: 13px; line-height: 1.4; }
form input, .composer input { display: block; width: 100%; box-sizing: border-box; margin: 0 0 10px; padding: 12px; border-radius: 12px; border: 0; background: #10241c; color: white; }
button, .send { border: 0; border-radius: 999px; padding: 10px 14px; background: #141026; color: #f3f6ff; font-weight: 700; }
button.on { background: #ff2bd6; color: white; }
.err { color: #fecaca; min-height: 1.2em; font-size: 13px; }
#map { position: absolute; top: 0; right: 0; bottom: 168px; left: 0; background: #12101c; overflow: hidden; }
.dock { position: absolute; right: 0; bottom: 0; left: 0; height: 168px; background: rgba(7, 6, 16, 0.94); border-top: 1px solid #00e5ff; padding: 8px 12px; box-sizing: border-box; }
.row { margin-bottom: 8px; }
.row button { margin-right: 6px; }
#list { max-height: 52px; overflow: auto; font-size: 13px; }
#list ul { margin: 0; padding-left: 18px; }
#friends button { display: block; width: 100%; text-align: left; margin-bottom: 8px; background: #10241c; }
#thread { display: none; position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: #07140e; }
#messages { position: absolute; top: 52px; right: 0; bottom: 64px; left: 0; overflow: auto; padding: 12px; }
#messages p { margin: 0 0 8px; padding: 8px 10px; border-radius: 12px; max-width: 80%; }
#messages .me { background: #ff2bd6; margin-left: 20%; }
#messages .them { background: #141026; }
.composer { position: absolute; right: 0; bottom: 0; left: 0; display: block; padding: 10px; box-sizing: border-box; }
.composer input { width: 68%; display: inline-block; margin: 0; }
.composer button { width: 28%; }
.top { height: 44px; line-height: 44px; padding: 0 12px; font-weight: 700; }
`;

function page(title: string, body: string, script: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${title}</title>
<style>${CSS}</style>
</head>
<body>
${body}
<script>window.NX_URL=${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_URL || "")};window.NX_KEY=${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "")};</script>
<script src="/legacy/common.js"></script>
<script src="${script}"></script>
</body>
</html>`;
}

export function legacyWumpHtml() {
  return page(
    "Wump",
    `<div id="auth" class="screen pad">
      <h1>Wump</h1>
      <p class="note">iPhone 5s / iOS 12. Live map uses regular map pictures, not the newer 3D map. Sign in with the same Nexus email.</p>
      <form id="login">
        <input id="email" type="email" autocomplete="username" placeholder="Email">
        <input id="password" type="password" autocomplete="current-password" placeholder="Password">
        <button type="submit">Sign in</button>
      </form>
      <p id="auth-error" class="err"></p>
    </div>
    <div id="app" class="screen" style="display:none">
      <div id="map"></div>
      <div class="dock">
        <div id="status" class="muted">Finding the map…</div>
        <div id="list"></div>
        <div class="row">
          <button type="button" id="live">Go Live</button>
          <button type="button" id="zin">+</button>
          <button type="button" id="zout">−</button>
          <button type="button" id="signout">Sign out</button>
        </div>
        <div class="row">
          <button type="button" data-mode="precise">Precise</button>
          <button type="button" data-mode="blurred" class="on">Blurred</button>
          <button type="button" data-mode="frozen">Frozen</button>
          <button type="button" data-mode="ghost">Ghost</button>
        </div>
      </div>
    </div>`,
    "/legacy/wump.js",
  );
}

export function legacyNexusHtml() {
  return page(
    "Nexus",
    `<div id="auth" class="screen pad">
      <h1>Nexus</h1>
      <p class="note">iPhone 5s / iOS 12. Text chats with friends you already have. Voice, video, photos, and encrypted messages need a newer iPhone.</p>
      <form id="login">
        <input id="email" type="email" autocomplete="username" placeholder="Email">
        <input id="password" type="password" autocomplete="current-password" placeholder="Password">
        <button type="submit">Sign in</button>
      </form>
      <p id="auth-error" class="err"></p>
    </div>
    <div id="app" class="screen" style="display:none">
      <div class="pad">
        <h1>Friends</h1>
        <p class="note">Opens a normal text chat. Encrypted messages are shown as locked, not guessed.</p>
        <div id="friends"></div>
        <button type="button" id="signout">Sign out</button>
      </div>
      <div id="thread">
        <div class="top"><button type="button" id="close-thread">Back</button> <span id="thread-title"></span></div>
        <div id="messages"></div>
        <div class="composer">
          <input id="composer" placeholder="Message">
          <button type="button" id="send" class="send">Send</button>
        </div>
        <p id="send-error" class="err pad"></p>
      </div>
    </div>`,
    "/legacy/nexus.js",
  );
}
