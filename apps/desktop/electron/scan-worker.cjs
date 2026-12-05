/**
 * Electron utilityProcess giriş noktası (stdin: ignore).
 * parentPort ile JSON komut/olay; ScanBridge postMessage kullanır.
 */
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

function resolveCoreDist() {
  if (process.env.DISK_YONETIMI_CORE_DIST) {
    return process.env.DISK_YONETIMI_CORE_DIST;
  }
  const resources =
    process.env.DISK_YONETIMI_RESOURCES || process.resourcesPath || "";
  const candidates = [
    resources ? path.join(resources, "core-dist") : null,
    path.join(__dirname, "..", "..", "..", "packages", "core", "dist"),
  ].filter(Boolean);
  return candidates.find((c) => fs.existsSync(path.join(c, "index.js")));
}

async function main() {
  const coreDist = resolveCoreDist();
  if (!coreDist) {
    throw new Error("core-dist bulunamadı (scan-worker).");
  }
  process.env.DISK_YONETIMI_CORE_DIST = coreDist;
  process.env.ARKIVDISK_IPC = "parentPort";

  const resources =
    process.env.DISK_YONETIMI_RESOURCES || process.resourcesPath || "";
  const serviceCandidates = [
    resources ? path.join(resources, "scripts", "scan-service.mjs") : null,
    path.join(__dirname, "..", "..", "..", "scripts", "scan-service.mjs"),
  ].filter(Boolean);

  const serviceMjs = serviceCandidates.find((c) => fs.existsSync(c));
  if (!serviceMjs) {
    throw new Error(`scan-service.mjs yok. candidates=${serviceCandidates.join(";")}`);
  }

  await import(pathToFileURL(serviceMjs).href);
}

main().catch((err) => {
  const msg = String(err && err.stack ? err.stack : err);
  try {
    if (process.parentPort) {
      process.parentPort.postMessage({ type: "error", message: msg });
    }
  } catch {
    /* ignore */
  }
  fs.writeSync(2, msg + "\n");
  process.exit(1);
});
