/**
 * Paketlenmiş UI yükleme duman testi: dist/index.html + göreli asset.
 * Çıktı: screenshot PNG + DOM özeti.
 */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const root = path.join(__dirname, "..");
const indexHtml = path.join(root, "apps", "desktop", "dist", "index.html");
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
  const absoluteAsset = /src="\/assets\//.test(html) || /href="\/assets\//.test(html);
  if (absoluteAsset) {
    fs.writeFileSync(
      reportPath,
      JSON.stringify(
        {
          ok: false,
          error: "absolute /assets/ paths in index.html — set vite base: './'",
          indexHtml,
        },
        null,
        2,
      ),
    );
    app.exit(2);
    return;
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    backgroundColor: "#e8edf2",
    webPreferences: {
      preload: path.join(root, "apps", "desktop", "electron", "preload.cjs"),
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
  await new Promise((r) => setTimeout(r, 1500));

  const info = await win.webContents.executeJavaScript(`({
    title: document.title,
    rootLen: (document.getElementById('root')?.innerHTML || '').length,
    brand: document.querySelector('.brand')?.textContent || '',
    hasNav: !!document.querySelector('.nav'),
    hasOnboard: !!document.querySelector('.onboard'),
  })`);

  const image = await win.webContents.capturePage();
  fs.writeFileSync(shotPath, image.toPNG());

  const report = {
    ok: info.rootLen > 50 && !!info.hasNav && !absoluteAsset && fail.length === 0,
    info,
    fail,
    shotPath,
    indexHtml,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  app.exit(report.ok ? 0 : 3);
});
