const { app, BrowserWindow, ipcMain, Menu, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { listDrivesLocal } = require("./list-drives-local.cjs");
const { createCoreHost, configure, approveRoot } = require("./core-host.cjs");

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;
/** @type {ReturnType<typeof createCoreHost> | null} */
let host = null;

function resolvePaths() {
  if (app.isPackaged) {
    const userData = app.getPath("userData");
    const dataDir = path.join(userData, "data");
    const testdataPath = path.join(process.resourcesPath, "testdata");
    return {
      dataDir,
      testdataPath: fs.existsSync(testdataPath)
        ? testdataPath
        : path.join(dataDir, "ornek-klasor"),
      dbPath: path.join(dataDir, "arkivdisk.db"),
      // safe-paths: testdata resources altında; .data için extraRoots
      projectRoot: process.resourcesPath,
    };
  }
  const projectRoot = path.join(__dirname, "..", "..", "..");
  const dataDir = path.join(projectRoot, ".data");
  return {
    dataDir,
    testdataPath: path.join(projectRoot, "testdata"),
    dbPath: path.join(dataDir, "arkivdisk.db"),
    projectRoot,
  };
}

let paths = {
  dataDir: "",
  testdataPath: "",
  dbPath: "",
  projectRoot: "",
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

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl).catch((err) => {
      console.error("[ArkivDisk] loadURL failed", err);
    });
  } else if (!fs.existsSync(indexHtml)) {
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

function forwardProgress(event) {
  if (
    event?.type === "progress" &&
    mainWindow &&
    !mainWindow.isDestroyed()
  ) {
    mainWindow.webContents.send("scan:progress", event.progress);
  }
  if (event?.type === "organize" && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("organize:progress", event.progress);
  }
}

function registerIpc() {
  host = createCoreHost(forwardProgress);

  ipcMain.handle("app:getMeta", async () => ({
    name: "ArkivDisk",
    version: app.getVersion(),
    testdataPath: paths.testdataPath,
    sampleFolderLabel: "Örnek klasör",
    dbPath: paths.dbPath,
    safeDefaults: {
      dryRun: true,
      safeMode: true,
      autoDeleteDuplicates: false,
    },
  }));

  ipcMain.handle("drives:list", async () => listDrivesLocal());

  ipcMain.handle("dialog:pickFolder", async (_evt, options = {}) => {
    const win = BrowserWindow.getFocusedWindow() || mainWindow;
    const res = await dialog.showOpenDialog(win, {
      title: options.title || "Klasör seçin",
      properties: ["openDirectory", "createDirectory"],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const picked = res.filePaths[0];
    if (options.approve !== false) approveRoot(picked);
    return picked;
  });

  ipcMain.handle("settings:defaults", async () => host.getSettings());

  ipcMain.handle("scan:start", async (_evt, options = {}) => {
    ensureDataDir();
    return host.startScan({
      rootPath: options.rootPath || paths.testdataPath,
      dbPath: paths.dbPath,
      label: options.label || "ornek-klasor",
      computeHash: true,
    });
  });

  ipcMain.handle("scan:pause", async () => host.pauseScan());
  ipcMain.handle("scan:resume", async () => host.resumeScan());
  ipcMain.handle("scan:cancel", async () => host.cancelScan());

  ipcMain.handle("duplicates:list", async () => {
    ensureDataDir();
    return host.listDuplicates(paths.dbPath);
  });

  ipcMain.handle("similar:analyze", async (_evt, options = {}) => {
    ensureDataDir();
    return host.analyzeSimilar(paths.dbPath, options.threshold);
  });

  ipcMain.handle("similar:list", async () => {
    ensureDataDir();
    return host.listSimilar(paths.dbPath);
  });

  ipcMain.handle("plan:create", async (_evt, options = {}) => {
    ensureDataDir();
    return host.createPlan(paths.dbPath, {
      targetRoot: options.targetRoot || path.join(paths.dataDir, "preview-target"),
      dryRun: true,
      defaultAction: options.defaultAction || "copy",
    });
  });

  ipcMain.handle("plan:approve", async (_evt, planId) =>
    host.approvePlan(paths.dbPath, planId),
  );

  ipcMain.handle("plan:execute", async (_evt, planId, options = {}) =>
    host.executePlan(paths.dbPath, planId, options || {}),
  );

  ipcMain.handle("classify:indexed", async () => {
    ensureDataDir();
    return host.classifyIndexed(paths.dbPath);
  });

  ipcMain.handle("recycle:list", async () => {
    ensureDataDir();
    return host.listRecycle(paths.dbPath);
  });

  ipcMain.handle("recycle:preview", async (_evt, sourcePath) => {
    ensureDataDir();
    return host.previewRecycle(paths.dbPath, sourcePath);
  });

  ipcMain.handle("recycle:move", async (_evt, sourcePath, options = {}) => {
    ensureDataDir();
    return host.moveToRecycle(paths.dbPath, sourcePath, options || {});
  });

  ipcMain.handle("recycle:restore", async (_evt, itemId, options = {}) => {
    ensureDataDir();
    return host.restoreRecycle(paths.dbPath, itemId, options || {});
  });

  ipcMain.handle("diskLink:evaluate", async (_evt, payload = {}) =>
    host.evaluateDiskLink(payload || {}),
  );

  ipcMain.handle("history:list", async (_evt, options = {}) => {
    ensureDataDir();
    return host.listHistory(paths.dbPath, options.limit ?? 100);
  });

  ipcMain.handle("versions:analyze", async () => {
    ensureDataDir();
    return host.analyzeVersions(paths.dbPath);
  });

  ipcMain.handle("organize:plan", async (_evt, options = {}) => {
    ensureDataDir();
    return host.planDiskOrganize(paths.dbPath, options || {});
  });

  ipcMain.handle("organize:apply", async (_evt, options = {}) => {
    ensureDataDir();
    return host.applyDiskOrganize(paths.dbPath, options || {});
  });

  ipcMain.handle("organize:undo", async (_evt, planId) => {
    ensureDataDir();
    return host.undoDiskOrganize(paths.dbPath, planId);
  });

  ipcMain.handle("versions:list", async () => {
    ensureDataDir();
    return host.listVersions(paths.dbPath);
  });
}

app.whenReady().then(() => {
  paths = resolvePaths();
  configure(paths);
  ensureDataDir();
  buildAppMenu();
  registerIpc();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
