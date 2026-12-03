const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("nexusDesktop", {
  ping: () => true,
  platform: process.platform,
});
