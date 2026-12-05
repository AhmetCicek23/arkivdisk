const { app, BrowserWindow, ipcMain, Menu, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { ScanBridge } = require("./scan-bridge.cjs");
const { listDrivesLocal } = require("./list-drives-local.cjs");

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;
const bridge = new ScanBridge();

function resolvePaths() {
  if (app.isPackaged) {
    const userData = app.getPath("userData");
    const dataDir = path.join(userData, "data");
    const testdataPath = path.join(process.resourcesPath, "testdata");
    return {
      dataDir,
      testdataPath: fs.existsSync(testdataPath)
        ? testdataPath
        : path.join(dataDir, "testdata"),
      dbPath: path.join(dataDir, "arkivdisk.db"),
    };
  }
  const projectRoot = path.join(__dirname, "..", "..", "..");
  const dataDir = path.join(projectRoot, ".data");
  return {
    dataDir,
    testdataPath: path.join(projectRoot, "testdata"),
    dbPath: path.join(dataDir, "arkivdisk.db"),
  };
}

let paths = {
  dataDir: "",
  testdataPath: "",
  dbPath: "",
};

function ensureDataDir() {
  fs.mkdirSync(paths.dataDir, { recursive: true });
}

function sendHelp(kind) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("app:show-help", { kind: kind || "onboarding" });
    mainWindow.focus();
  }
}

function buildAppMenu() {
  const template = [
    {
      label: "Dosya",
      submenu: [
        {
          label: "Çıkış",
          accelerator: process.platform === "darwin" ? "Cmd+Q" : "Alt+F4",
          click: () => app.quit(),
        },
      ],
    },
    {
      label: "Düzenle",
      submenu: [
        { role: "undo", label: "Geri al" },
        { role: "redo", label: "Yinele" },
        { type: "separator" },
        { role: "cut", label: "Kes" },
        { role: "copy", label: "Kopyala" },
        { role: "paste", label: "Yapıştır" },
        { role: "selectAll", label: "Tümünü seç" },
      ],
    },
    {
      label: "Görünüm",
      submenu: [
        { role: "reload", label: "Yenile" },
        { role: "togglefullscreen", label: "Tam ekran" },
        { type: "separator" },
        { role: "resetZoom", label: "Zoom sıfırla" },
        { role: "zoomIn", label: "Yakınlaştır" },
        { role: "zoomOut", label: "Uzaklaştır" },
        { type: "separator" },
        {
          label: "Geliştirici araçları",
          accelerator: "Ctrl+Shift+I",
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.toggleDevTools();
            }
          },
        },
      ],
    },
    {
      label: "Pencere",
      submenu: [
        { role: "minimize", label: "Küçült" },
        { role: "close", label: "Kapat" },
      ],
    },
    {
      label: "Yardım",
      submenu: [
        {
          label: "İlk kurulum rehberi",
          click: () => sendHelp("onboarding"),
        },
        {
          label: "Yardım / güvenli akış",
          click: () => sendHelp("onboarding"),
        },
        { type: "separator" },
        {
          label: "GitHub deposu",
          click: () =>
            shell.openExternal("https://github.com/AhmetCicek23/arkivdisk"),
        },
        {
          label: "ArkivDisk hakkında",
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send("app:show-help", { kind: "about" });
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPath = path.join(__dirname, "..", "build", "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "ArkivDisk",
    backgroundColor: "#e8edf2",
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const indexHtml = path.join(__dirname, "..", "dist", "index.html");
  const devUrl = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";

  mainWindow.webContents.on("did-fail-load", (_e, code, desc, url) => {
    console.error("[ArkivDisk] did-fail-load", { code, desc, url, indexHtml });
  });

  mainWindow.webContents.on("render-process-gone", (_e, details) => {
    console.error("[ArkivDisk] render-process-gone", details);
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl).catch((err) => {
      console.error("[ArkivDisk] loadURL failed", err);
    });
  } else if (!fs.existsSync(indexHtml)) {
    console.error("[ArkivDisk] index.html missing:", indexHtml);
    mainWindow.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          "<h1>ArkivDisk</h1><p>Arayüz dosyası bulunamadı (dist/index.html).</p>",
        ),
    );
  } else {
    mainWindow.loadFile(indexHtml).catch((err) => {
      console.error("[ArkivDisk] loadFile failed", err);
    });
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
    name: "ArkivDisk",
    version: app.getVersion(),
    testdataPath: paths.testdataPath,
    dbPath: paths.dbPath,
    safeDefaults: {
      dryRun: true,
      safeMode: true,
      autoDeleteDuplicates: false,
    },
  }));

  ipcMain.handle("drives:list", async () => {
    // Genel bakış: tarama servisi olmadan doğrudan listele (packaged güvenilir yol)
    try {
      return await listDrivesLocal();
    } catch (localErr) {
      console.error("[ArkivDisk] listDrivesLocal failed, bridge fallback", localErr);
      const event = await bridge.request("drives", {}, "drives", 60000);
      return event.drives;
    }
  });

  ipcMain.handle("settings:defaults", async () => {
    // Bridge’e ihtiyaç yok — güvenli varsayılanlar sabit
    return {
      language: "tr",
      theme: "system",
      dryRun: true,
      safeMode: true,
      autoDeleteDuplicates: false,
      protectSystemFolders: true,
      autoScanOnAttach: true,
      defaultTransferMode: "copy",
      aiEnabled: false,
      hashAlgorithm: "sha256",
      similarityThreshold: 10,
    };
  });

  ipcMain.handle("scan:start", async (_evt, options = {}) => {
    ensureDataDir();
    const rootPath = options.rootPath || paths.testdataPath;
    await bridge.send("start", {
      rootPath,
      dbPath: paths.dbPath,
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
      { dbPath: paths.dbPath },
      "duplicates",
      30000,
    );
    return event.groups;
  });

  ipcMain.handle("similar:analyze", async (_evt, options = {}) => {
    ensureDataDir();
    const event = await bridge.request(
      "similar:analyze",
      { dbPath: paths.dbPath, threshold: options.threshold },
      "similar",
      120000,
    );
    return event.groups;
  });

  ipcMain.handle("similar:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "similar:list",
      { dbPath: paths.dbPath },
      "similar",
      30000,
    );
    return event.groups;
  });

  ipcMain.handle("plan:create", async (_evt, options = {}) => {
    ensureDataDir();
    const targetRoot =
      options.targetRoot || path.join(paths.dataDir, "preview-target");
    const event = await bridge.request(
      "plan:create",
      {
        dbPath: paths.dbPath,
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
      { dbPath: paths.dbPath, planId },
      "plan",
      30000,
    );
    return event.plan;
  });

  ipcMain.handle("plan:execute", async (_evt, planId, options = {}) => {
    const event = await bridge.request(
      "plan:execute",
      {
        dbPath: paths.dbPath,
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
      { dbPath: paths.dbPath },
      "classified_batch",
      120000,
    );
    return event.results;
  });

  ipcMain.handle("recycle:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "recycle:list",
      { dbPath: paths.dbPath },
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
        dbPath: paths.dbPath,
        sourcePath,
        recycleRoot: path.join(paths.dataDir, "recycle"),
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
        dbPath: paths.dbPath,
        sourcePath,
        recycleRoot: path.join(paths.dataDir, "recycle"),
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
        dbPath: paths.dbPath,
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
      { dbPath: paths.dbPath, limit: options.limit ?? 100 },
      "history",
      30000,
    );
    return event.events;
  });

  ipcMain.handle("versions:analyze", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "versions:analyze",
      { dbPath: paths.dbPath },
      "versions",
      60000,
    );
    return event.families;
  });

  ipcMain.handle("versions:list", async () => {
    ensureDataDir();
    const event = await bridge.request(
      "versions:list",
      { dbPath: paths.dbPath },
      "versions",
      30000,
    );
    return event.families;
  });
}

app.whenReady().then(() => {
  paths = resolvePaths();
  ensureDataDir();
  buildAppMenu();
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
