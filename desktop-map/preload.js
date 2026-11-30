const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("nexusDesktop", {
  ping: () => true,
  platform: process.platform,
});

window.addEventListener("DOMContentLoaded", () => {
  document.documentElement.dataset.nexusDesktop = "1";
});
