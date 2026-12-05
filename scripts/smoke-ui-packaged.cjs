/**
 * Paketlenmiş UI + IPC duman testi (dist + gerçek main handler’lar).
 */
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const root = path.join(__dirname, "..");
const desktop = path.join(root, "apps", "desktop");
const indexHtml = path.join(desktop, "dist", "index.html");
const preload = path.join(desktop, "electron", "preload.cjs");
const { listDrivesLocal } = require(path.join(
  desktop,
  "electron",
  "list-drives-local.cjs",
));
const outDir = path.join(root, ".data", "smoke-ui");
const shotPath = path.join(outDir, "ui-smoke.png");
const reportPath = path.join(outDir, "ui-smoke.json");

app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  if (!fs.existsSync(indexHtml)) {
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ ok: false, error: "index.html missing", indexHtml }, null, 2),
    );
    app.exit(1);
    return;
  }

  const html = fs.readFileSync(indexHtml, "utf8");
  const absoluteAsset =
    /src="\/assets\//.test(html) || /href="\/assets\//.test(html);
  if (absoluteAsset) {
    fs.writeFileSync(
      reportPath,
      JSON.stringify(
        {
          ok: false,
          error: "absolute /assets/ paths — set vite base: './'",
          indexHtml,
        },
        null,
        2,
      ),
    );
    app.exit(2);
    return;
  }

  ipcMain.handle("app:getMeta", async () => ({
    name: "ArkivDisk",
    version: app.getVersion() || "0.2.2",
    testdataPath: path.join(root, "testdata"),
    dbPath: path.join(root, ".data", "arkivdisk.db"),
    safeDefaults: { dryRun: true, safeMode: true, autoDeleteDuplicates: false },
  }));
  ipcMain.handle("drives:list", async () => listDrivesLocal());

  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    backgroundColor: "#e8edf2",
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const fail = [];
  win.webContents.on("did-fail-load", (_e, code, desc, url) => {
    fail.push({ code, desc, url });
  });

  await win.loadFile(indexHtml);
  await new Promise((r) => setTimeout(r, 2000));

  const info = await win.webContents.executeJavaScript(`({
    title: document.title,
    rootLen: (document.getElementById('root')?.innerHTML || '').length,
    brand: document.querySelector('.brand')?.textContent || '',
    hasNav: !!document.querySelector('.nav'),
    hasOnboard: !!document.querySelector('.onboard'),
    hasError: !!document.querySelector('.error'),
    errorText: document.querySelector('.error')?.textContent || '',
    driveCount: document.querySelectorAll('.drive').length,
  })`);

  const image = await win.webContents.capturePage();
  fs.writeFileSync(shotPath, image.toPNG());

  const report = {
    ok:
      info.rootLen > 50 &&
      !!info.hasNav &&
      !absoluteAsset &&
      fail.length === 0 &&
      !info.hasError &&
      info.driveCount > 0,
    info,
    fail,
    shotPath,
    indexHtml,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  app.exit(report.ok ? 0 : 3);
});
