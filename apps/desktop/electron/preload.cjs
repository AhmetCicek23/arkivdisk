const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("diskYonetimi", {
  getMeta: () => ipcRenderer.invoke("app:getMeta"),
  listDrives: () => ipcRenderer.invoke("drives:list"),
  getDefaultSettings: () => ipcRenderer.invoke("settings:defaults"),
});
