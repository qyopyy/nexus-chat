const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('NexusDesktopAPI', {
  platform: process.platform,
  saveToDisk: (jsonStr) => ipcRenderer.invoke('save-game-disk', jsonStr)
});
