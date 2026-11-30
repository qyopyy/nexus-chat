/**
 * Nexus Map for Windows. A thin window around the live map, same idea as the phone app.
 * Set MAP_URL to point at a preview. Location is allowed so walking time and the blue dot work.
 */
const { app, BrowserWindow, shell, session } = require("electron");
const path = require("path");

const START_URL = process.env.MAP_URL || process.env.NEXUS_URL || "https://nexusproject.cc/map";

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: "#0a1424",
    title: "Nexus Map",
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
    callback(["geolocation", "notifications", "clipboard-sanitized-write", "media"].includes(permission));
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      const home = new URL(START_URL);
      if (u.origin === home.origin) return { action: "allow" };
    } catch {
      /* open anything we cannot parse outside the window */
    }
    void shell.openExternal(url);
    return { action: "deny" };
  });

  win.once("ready-to-show", () => win.show());
  void win.loadURL(START_URL, { userAgent: win.webContents.getUserAgent() + " NexusMapDesktop" });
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
