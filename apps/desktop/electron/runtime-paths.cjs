const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");

/**
 * Tarama servisi için Node çözümlemesi.
 * Kurulu NSIS’te aynı ArkivDisk.exe’yi ELECTRON_RUN_AS_NODE ile spawn etmek
 * zaman aşımına düşebiliyor → aday listesinde sistem node önde.
 */
function resolveNodeBinary() {
  const candidates = listNodeCandidates();
  return candidates[0] || { bin: "node", mode: "path-node" };
}

function listNodeCandidates() {
  /** @type {Array<{ bin: string, mode: string, env?: Record<string, string> }>} */
  const out = [];

  if (process.env.DISK_YONETIMI_NODE && fs.existsSync(process.env.DISK_YONETIMI_NODE)) {
    out.push({ bin: process.env.DISK_YONETIMI_NODE, mode: "env" });
  }

  const systemNodes = [
    "C:\\Program Files\\nodejs\\node.exe",
    "C:\\Program Files (x86)\\nodejs\\node.exe",
  ];
  for (const bin of systemNodes) {
    if (fs.existsSync(bin)) {
      out.push({ bin, mode: "system-node" });
    }
  }

  const portable = path.join(
    process.resourcesPath || path.join(__dirname, "..", "..", ".."),
    "runtime",
    "node",
    "node.exe",
  );
  if (fs.existsSync(portable)) {
    out.push({ bin: portable, mode: "portable-node" });
  }

  // En sonda: Electron ikilisi (unpacked / electron.exe için iyi; kurulu exe'te riskli)
  const execPath = process.execPath;
  if (/electron/i.test(execPath) || app?.isPackaged) {
    out.push({
      bin: execPath,
      mode: "electron-as-node",
      env: { ELECTRON_RUN_AS_NODE: "1" },
    });
  }

  if (out.length === 0) {
    out.push({ bin: "node", mode: "path-node" });
  }
  return out;
}

function resolveServiceScript() {
  const candidates = [];
  // Packaged: ELECTRON_RUN_AS_NODE / utilityProcess için CJS giriş önce
  if (process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, "scripts", "scan-service-entry.cjs"),
    );
    candidates.push(
      path.join(process.resourcesPath, "scripts", "scan-service.mjs"),
    );
  }
  candidates.push(
    path.join(__dirname, "..", "..", "..", "scripts", "scan-service-entry.cjs"),
  );
  candidates.push(
    path.join(__dirname, "..", "..", "..", "scripts", "scan-service.mjs"),
  );

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function resolveCoreDist() {
  // 1) Packaged: resources/core-dist = dist + node_modules (jpeg-js, pngjs, exifr, piexifjs).
  //    Kendi kendine yeten tek kaynak; asar içine güvenme.
  if (process.resourcesPath && app?.isPackaged) {
    const packed = path.join(process.resourcesPath, "core-dist");
    if (fs.existsSync(path.join(packed, "index.js"))) return packed;
  }

  // 2) Geliştirme: tsc dist (bağımlılıklar kök node_modules'tan çözülür)
  return path.join(__dirname, "..", "..", "..", "packages", "core", "dist");
}

module.exports = {
  resolveNodeBinary,
  listNodeCandidates,
  resolveServiceScript,
  resolveCoreDist,
};
