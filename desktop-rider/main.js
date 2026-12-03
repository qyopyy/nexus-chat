/**
 * Synth Rider for Windows and Mac. A window around the live game, same as the phone app.
 * Set RIDER_URL to point at a preview.
 */
const { app, BrowserWindow, shell, session } = require("electron");
const path = require("path");

const START_URL = process.env.RIDER_URL || process.env.NEXUS_URL || "https://nexusproject.cc/rider/app";
const HOME = new URL(START_URL);
const AUTH = /^https:\/\/(accounts\.spotify\.com|open\.spotify\.com|appleid\.apple\.com|accounts\.google\.com)\//i;

function fromHome(url) {
  try {
    return new URL(url).origin === HOME.origin;
  } catch {
    return false;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 800,
    minHeight: 520,
    backgroundColor: "#050018",
    title: "Synth Rider",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(["media", "fullscreen", "clipboard-sanitized-write", "notifications"].includes(permission));
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (fromHome(url) || AUTH.test(url)) return { action: "allow" };
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  win.once("ready-to-show", () => win.show());
  void win.loadURL(START_URL, { userAgent: win.webContents.getUserAgent() + " SynthRiderDesktop" });
  return win;
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
