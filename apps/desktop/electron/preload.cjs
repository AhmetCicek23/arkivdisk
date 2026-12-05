const { contextBridge, ipcRenderer } = require("electron");

const api = {
  getMeta: () => ipcRenderer.invoke("app:getMeta"),
  listDrives: () => ipcRenderer.invoke("drives:list"),
  pickFolder: (options) => ipcRenderer.invoke("dialog:pickFolder", options || {}),
  getDefaultSettings: () => ipcRenderer.invoke("settings:defaults"),
  startScan: (options) => ipcRenderer.invoke("scan:start", options),
  pauseScan: () => ipcRenderer.invoke("scan:pause"),
  resumeScan: () => ipcRenderer.invoke("scan:resume"),
  cancelScan: () => ipcRenderer.invoke("scan:cancel"),
  listDuplicates: () => ipcRenderer.invoke("duplicates:list"),
  analyzeSimilar: (options) => ipcRenderer.invoke("similar:analyze", options),
  listSimilar: () => ipcRenderer.invoke("similar:list"),
  createPlan: (options) => ipcRenderer.invoke("plan:create", options),
  approvePlan: (planId) => ipcRenderer.invoke("plan:approve", planId),
  executePlan: (planId, options) =>
    ipcRenderer.invoke("plan:execute", planId, options || {}),
  classifyIndexed: () => ipcRenderer.invoke("classify:indexed"),
  listRecycle: () => ipcRenderer.invoke("recycle:list"),
  previewRecycle: (sourcePath) =>
    ipcRenderer.invoke("recycle:preview", sourcePath),
  moveToRecycle: (sourcePath, options) =>
    ipcRenderer.invoke("recycle:move", sourcePath, options || {}),
  restoreRecycle: (itemId, options) =>
    ipcRenderer.invoke("recycle:restore", itemId, options || {}),
  evaluateDiskLink: (payload) =>
    ipcRenderer.invoke("diskLink:evaluate", payload || {}),
  listHistory: (options) => ipcRenderer.invoke("history:list", options || {}),
  analyzeVersions: () => ipcRenderer.invoke("versions:analyze"),
  listVersions: () => ipcRenderer.invoke("versions:list"),
  planDiskOrganize: (options) => ipcRenderer.invoke("organize:plan", options || {}),
  applyDiskOrganize: (options) => ipcRenderer.invoke("organize:apply", options || {}),
  undoDiskOrganize: (planId) => ipcRenderer.invoke("organize:undo", planId),
  onDiskOrganizeProgress: (handler) => {
    const listener = (_event, progress) => handler(progress);
    ipcRenderer.on("organize:progress", listener);
    return () => ipcRenderer.removeListener("organize:progress", listener);
  },
  onScanProgress: (handler) => {
    const listener = (_event, progress) => handler(progress);
    ipcRenderer.on("scan:progress", listener);
    return () => ipcRenderer.removeListener("scan:progress", listener);
  },
  onShowHelp: (handler) => {
    const listener = (_event, payload) => handler(payload || { kind: "onboarding" });
    ipcRenderer.on("app:show-help", listener);
    return () => ipcRenderer.removeListener("app:show-help", listener);
  },
};

contextBridge.exposeInMainWorld("arkivDisk", api);
// Geçici uyumluluk — eski preload adı
contextBridge.exposeInMainWorld("diskYonetimi", api);
