const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;

async function loadCore() {
  // Workspace paketi ESM; dinamik import.
  const coreEntry = path.join(
    __dirname,
    "..",
    "..",
    "..",
    "packages",
    "core",
    "dist",
    "index.js",
  );
  return import(pathToFileURL(coreEntry).href);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "Disk Yönetimi",
    backgroundColor: "#f5f5f7",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";
  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

function registerIpc() {
  ipcMain.handle("app:getMeta", async () => ({
    name: "Disk Yönetimi",
    version: app.getVersion(),
    safeDefaults: {
      dryRun: true,
      safeMode: true,
      autoDeleteDuplicates: false,
    },
  }));

  ipcMain.handle("drives:list", async () => {
    const core = await loadCore();
    return core.listDrives();
  });

  ipcMain.handle("settings:defaults", async () => {
    const core = await loadCore();
    return core.DEFAULT_SETTINGS;
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
