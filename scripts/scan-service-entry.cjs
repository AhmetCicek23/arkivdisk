/**
 * Electron ELECTRON_RUN_AS_NODE giriş noktası.
 * Paketlenmiş uygulamada resources/core-dist yolunu ayarlar.
 */
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

async function main() {
  const resources =
    process.env.DISK_YONETIMI_RESOURCES ||
    process.env.PORTABLE_EXECUTABLE_DIR ||
    null;

  let coreDist = process.env.DISK_YONETIMI_CORE_DIST;
  if (!coreDist) {
    const candidates = [
      resources ? path.join(resources, "core-dist") : null,
      path.join(__dirname, "..", "packages", "core", "dist"),
      path.join(process.cwd(), "packages", "core", "dist"),
    ].filter(Boolean);
    coreDist = candidates.find((c) => fs.existsSync(path.join(c, "index.js")));
  }

  if (coreDist) {
    process.env.DISK_YONETIMI_CORE_DIST = coreDist;
  }

  const serviceMjs = path.join(__dirname, "scan-service.mjs");
  await import(pathToFileURL(serviceMjs).href);
}

main().catch((err) => {
  process.stderr.write(String(err && err.stack ? err.stack : err) + "\n");
  process.exit(1);
});
