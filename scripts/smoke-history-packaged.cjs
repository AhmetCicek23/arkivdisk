/**
 * Packaged core yükleme + history:list + scan smoke.
 * 1) asar @arkivdisk/core yolu
 * 2) resources/core-dist bundle
 */
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { app } = require("electron");

const root = path.join(__dirname, "..");
const unpacked = path.join(root, "apps", "desktop", "release", "win-unpacked");
const asarCore = path.join(
  unpacked,
  "resources",
  "app.asar",
  "node_modules",
  "@arkivdisk",
  "core",
  "dist",
  "index.js",
);
const bundleCore = path.join(
  unpacked,
  "resources",
  "core-dist",
  "index.js",
);

async function tryLoad(label, indexJs) {
  if (!fs.existsSync(indexJs)) {
    return { label, ok: false, error: "missing " + indexJs };
  }
  try {
    const mod = await import(pathToFileURL(indexJs).href);
    const dbPath = path.join(root, ".data", `smoke-hist-${label}.db`);
    try {
      fs.unlinkSync(dbPath);
    } catch {
      /* ignore */
    }
    const db = mod.openDatabase(dbPath);
    mod.recordHistoryEvent(db, {
      eventType: "smoke",
      detail: { label },
    });
    const events = mod.listHistoryEvents(db, { limit: 10 });
    db.close?.();
    return {
      label,
      ok: true,
      eventCount: events.length,
      hasJpegDecode: typeof mod.loadGrayImage === "function",
    };
  } catch (err) {
    return {
      label,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

app.whenReady().then(async () => {
  const results = [
    await tryLoad("asar-core", asarCore),
    await tryLoad("bundle-core-dist", bundleCore),
  ];
  const ok = results.some((r) => r.ok);
  console.log(JSON.stringify({ ok, results }, null, 2));
  app.exit(ok ? 0 : 1);
});
