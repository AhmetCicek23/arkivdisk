const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");

/**
 * Tarama servisi için Node çözümlemesi:
 * 1) ELECTRON_RUN_AS_NODE ile Electron ikilisi (gömülü Node / node:sqlite OK)
 * 2) DISK_YONETIMI_NODE env
 * 3) resources/runtime/node/node.exe (opsiyonel portable)
 * 4) sistem node (geliştirme yedek)
 */
function resolveNodeBinary() {
  if (process.env.DISK_YONETIMI_NODE && fs.existsSync(process.env.DISK_YONETIMI_NODE)) {
    return { bin: process.env.DISK_YONETIMI_NODE, mode: "env" };
  }

  // Paketlenmiş veya electron.exe — ELECTRON_RUN_AS_NODE ile çalıştır
  const execPath = process.execPath;
  if (/electron/i.test(execPath) || app?.isPackaged) {
    return { bin: execPath, mode: "electron-as-node", env: { ELECTRON_RUN_AS_NODE: "1" } };
  }

  const portable = path.join(
    process.resourcesPath || path.join(__dirname, "..", "..", ".."),
    "runtime",
    "node",
    "node.exe",
  );
  if (fs.existsSync(portable)) {
    return { bin: portable, mode: "portable-node" };
  }

  const system = "C:\\Program Files\\nodejs\\node.exe";
  if (fs.existsSync(system)) {
    return { bin: system, mode: "system-node" };
  }

  return { bin: "node", mode: "path-node" };
}

function resolveServiceScript() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "scripts", "scan-service.mjs"));
    candidates.push(path.join(process.resourcesPath, "scripts", "scan-service-entry.cjs"));
  }
  candidates.push(path.join(__dirname, "..", "..", "..", "scripts", "scan-service.mjs"));
  candidates.push(path.join(__dirname, "..", "..", "..", "scripts", "scan-service-entry.cjs"));

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function resolveCoreDist() {
  if (process.resourcesPath) {
    const packed = path.join(process.resourcesPath, "core-dist");
    if (fs.existsSync(packed)) return packed;
  }
  return path.join(__dirname, "..", "..", "..", "packages", "core", "dist");
}

module.exports = {
  resolveNodeBinary,
  resolveServiceScript,
  resolveCoreDist,
};
