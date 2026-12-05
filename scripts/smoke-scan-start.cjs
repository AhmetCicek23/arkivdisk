/**
 * Main-process tarama duman testi (core-host, spawn yok).
 */
const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");

const root = path.join(__dirname, "..");
const { createCoreHost, configure } = require(path.join(
  root,
  "apps",
  "desktop",
  "electron",
  "core-host.cjs",
));

app.whenReady().then(async () => {
  const dataDir = path.join(root, ".data");
  const testdataPath = path.join(root, "testdata");
  const dbPath = path.join(dataDir, "smoke-v030.db");
  try {
    fs.unlinkSync(dbPath);
  } catch {
    /* ignore */
  }

  configure({
    dataDir,
    testdataPath,
    projectRoot: root,
  });

  const progressEvents = [];
  const host = createCoreHost((ev) => {
    if (ev.type === "progress") progressEvents.push(ev.progress.phase);
  });

  try {
    const drives = await host.listDrives();
    const result = await host.startScan({
      rootPath: testdataPath,
      dbPath,
      label: "ornek-klasor",
      computeHash: true,
    });
    const report = {
      ok: true,
      driveCount: drives.length,
      filesSeen: result.progress?.filesSeen,
      duplicateCount: result.duplicateCount,
      progressPhases: [...new Set(progressEvents)],
      mode: "main-process-core-host",
    };
    console.log(JSON.stringify(report, null, 2));
    app.exit(result.progress?.filesSeen > 0 ? 0 : 2);
  } catch (err) {
    console.log(
      JSON.stringify(
        { ok: false, error: err instanceof Error ? err.message : String(err) },
        null,
        2,
      ),
    );
    app.exit(1);
  }
});
