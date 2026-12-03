const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { ScanBridge } = require("./scan-bridge.cjs");

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;
const bridge = new ScanBridge();

const projectRoot = path.join(__dirname, "..", "..", "..");
const testdataPath = path.join(projectRoot, "testdata");
const dataDir = path.join(projectRoot, ".data");
const dbPath = path.join(dataDir, "disk-yonetimi.db");

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function createWindow() {
  const iconPath = path.join(__dirname, "..", "build", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "Disk Yönetimi",
    backgroundColor: "#f5f5f7",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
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

function forwardToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function registerIpc() {
  bridge.onEvent((event) => {
    if (event.type === "progress") {
      forwardToRenderer("scan:progress", event.progress);
    } else if (event.type === "stderr") {
      forwardToRenderer("scan:log", event.message);
    }
  });

  ipcMain.handle("app:getMeta", async () => ({
    name: "Disk Yönetimi",
    version: app.getVersion(),
    testdataPath,
    dbPath,
    safeDefaults: {
      dryRun: true,
      safeMode: true,
      autoDeleteDuplicates: false,
    },
  }));

  ipcMain.handle("drives:list", async () => {
    const event = await bridge.request("drives", {}, "drives", 60000);
    return event.drives;
  });

  ipcMain.handle("settings:defaults", async () => {
    const event = await bridge.request("settings", {}, "settings", 15000);
    return event.settings;
  });

  ipcMain.handle("scan:start", async (_evt, options = {}) => {
    ensureDataDir();
    const rootPath = options.rootPath || testdataPath;
    await bridge.send("start", {
      rootPath,
      dbPath,
      label: options.label || "testdata",
      computeHash: true,
    });

    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        off();
        reject(new Error("Tarama zaman aşımı."));
      }, 10 * 60 * 1000);

      const off = bridge.onEvent((event) => {
        if (event.type === "error") {
          clearTimeout(timeout);
          off();
          reject(new Error(event.message || "Tarama hatası"));
        }
        if (event.type === "done") {
          clearTimeout(timeout);
          off();
          resolve(event);
        }
      });
    });
  });

  ipcMain.handle("scan:pause", async () => {
    await bridge.send("pause");
    return { ok: true };
  });

  ipcMain.handle("scan:resume", async () => {
    await bridge.send("resume");
    return { ok: true };
  });

  ipcMain.handle("scan:cancel", async () => {
    await bridge.send("cancel");
    return { ok: true };
  });

  ipcMain.handle("duplicates:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "duplicates",
      { dbPath },
      "duplicates",
      30000,
    );
    return event.groups;
  });

  ipcMain.handle("similar:analyze", async (_evt, options = {}) => {
    ensureDataDir();
    const event = await bridge.request(
      "similar:analyze",
      { dbPath, threshold: options.threshold },
      "similar",
      120000,
    );
    return event.groups;
  });

  ipcMain.handle("similar:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "similar:list",
      { dbPath },
      "similar",
      30000,
    );
    return event.groups;
  });

  ipcMain.handle("plan:create", async (_evt, options = {}) => {
    ensureDataDir();
    const targetRoot =
      options.targetRoot || path.join(dataDir, "preview-target");
    const event = await bridge.request(
      "plan:create",
      {
        dbPath,
        targetRoot,
        dryRun: true,
        defaultAction: options.defaultAction || "copy",
      },
      "plan",
      60000,
    );
    return event.plan;
  });

  ipcMain.handle("plan:approve", async (_evt, planId) => {
    const event = await bridge.request(
      "plan:approve",
      { dbPath, planId },
      "plan",
      30000,
    );
    return event.plan;
  });

  ipcMain.handle("plan:execute", async (_evt, planId, options = {}) => {
    const event = await bridge.request(
      "plan:execute",
      {
        dbPath,
        planId,
        dryRun: !options.forceRealWrite,
        forceRealWrite: !!options.forceRealWrite,
        confirmPhrase: options.confirmPhrase || "",
      },
      "plan_executed",
      120000,
    );
    return event;
  });

  ipcMain.handle("classify:indexed", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "classify:indexed",
      { dbPath },
      "classified_batch",
      120000,
    );
    return event.results;
  });

  ipcMain.handle("recycle:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "recycle:list",
      { dbPath },
      "recycle",
      30000,
    );
    return event.items;
  });

  ipcMain.handle("recycle:preview", async (_evt, sourcePath) => {
    ensureDataDir();
    const event = await bridge.request(
      "recycle:preview",
      {
        dbPath,
        sourcePath,
        recycleRoot: path.join(dataDir, "recycle"),
      },
      "recycle_preview",
      30000,
    );
    return event;
  });

  ipcMain.handle("recycle:move", async (_evt, sourcePath, options = {}) => {
    ensureDataDir();
    const event = await bridge.request(
      "recycle:move",
      {
        dbPath,
        sourcePath,
        recycleRoot: path.join(dataDir, "recycle"),
        forceRealWrite: !!options.forceRealWrite,
        confirmPhrase: options.confirmPhrase || "",
      },
      "recycle_moved",
      60000,
    );
    return event;
  });

  ipcMain.handle("recycle:restore", async (_evt, itemId, options = {}) => {
    ensureDataDir();
    const event = await bridge.request(
      "recycle:restore",
      {
        dbPath,
        itemId,
        forceRealWrite: !!options.forceRealWrite,
        confirmPhrase: options.confirmPhrase || "",
      },
      "recycle_restored",
      60000,
    );
    return event;
  });

  ipcMain.handle("diskLink:evaluate", async (_evt, payload = {}) => {
    const event = await bridge.request(
      "disk-link:evaluate",
      {
        sources: payload.sources || [],
        target: payload.target || null,
        presentDrives: payload.presentDrives || [],
        wasPausedForDisconnect: !!payload.wasPausedForDisconnect,
      },
      "disk_link",
      15000,
    );
    return event.state;
  });

  ipcMain.handle("history:list", async (_evt, options = {}) => {
    ensureDataDir();
    const event = await bridge.request(
      "history:list",
      { dbPath, limit: options.limit ?? 100 },
      "history",
      30000,
    );
    return event.events;
  });

  ipcMain.handle("versions:analyze", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "versions:analyze",
      { dbPath },
      "versions",
      60000,
    );
    return event.families;
  });

  ipcMain.handle("versions:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "versions:list",
      { dbPath },
      "versions",
      30000,
    );
    return event.families;
  });
}

app.whenReady().then(() => {
  ensureDataDir();
  registerIpc();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  bridge.send("quit").catch(() => {});
  if (process.platform !== "darwin") app.quit();
});
