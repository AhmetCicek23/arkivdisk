const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("diskYonetimi", {
  getMeta: () => ipcRenderer.invoke("app:getMeta"),
  listDrives: () => ipcRenderer.invoke("drives:list"),
  getDefaultSettings: () => ipcRenderer.invoke("settings:defaults"),
  startScan: (options) => ipcRenderer.invoke("scan:start", options),
  pauseScan: () => ipcRenderer.invoke("scan:pause"),
  resumeScan: () => ipcRenderer.invoke("scan:resume"),
  cancelScan: () => ipcRenderer.invoke("scan:cancel"),
  listDuplicates: () => ipcRenderer.invoke("duplicates:list"),
  onScanProgress: (handler) => {
    const listener = (_event, progress) => handler(progress);
    ipcRenderer.on("scan:progress", listener);
    return () => ipcRenderer.removeListener("scan:progress", listener);
  },
});
