const { contextBridge, ipcRenderer } = require("electron");

// window.resizeTo cannot go below 100×100; the main process can.
contextBridge.exposeInMainWorld("flockNative", {
  setBounds: (frame, bounds) => ipcRenderer.send("flock:bounds", frame, bounds),
});
