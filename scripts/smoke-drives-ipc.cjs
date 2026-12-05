/**
 * Packaged scan-service / drives IPC duman testi.
 */
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const readline = require("node:readline");

const root = path.join(__dirname, "..");
const unpacked = path.join(root, "apps", "desktop", "release", "win-unpacked");
const exe = path.join(unpacked, "ArkivDisk.exe");
const resources = path.join(unpacked, "resources");
const entry = path.join(resources, "scripts", "scan-service-entry.cjs");
const mjs = path.join(resources, "scripts", "scan-service.mjs");
const coreDist = path.join(resources, "core-dist");

async function runOnce(label, bin, args, envExtra) {
  return new Promise((resolve) => {
    const env = { ...process.env, ...envExtra };
    const child = spawn(bin, args, {
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const lines = [];
    const errs = [];
    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => lines.push(line));
    child.stderr.on("data", (b) => errs.push(b.toString()));

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve({ label, ok: false, reason: "timeout", lines, errs: errs.join("") });
    }, 15000);

    rl.on("line", (line) => {
      try {
        const ev = JSON.parse(line);
        if (ev.type === "ready") {
          child.stdin.write(JSON.stringify({ cmd: "drives" }) + "\n");
        }
        if (ev.type === "drives") {
          clearTimeout(timer);
          child.stdin.write(JSON.stringify({ cmd: "quit" }) + "\n");
          setTimeout(() => {
            try {
              child.kill();
            } catch {
              /* ignore */
            }
            resolve({
              label,
              ok: true,
              driveCount: (ev.drives || []).length,
              lines,
              errs: errs.join(""),
            });
          }, 300);
        }
        if (ev.type === "error") {
          clearTimeout(timer);
          resolve({ label, ok: false, reason: ev.message, lines, errs: errs.join("") });
        }
      } catch {
        /* ignore non-json */
      }
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      if (!lines.some((l) => l.includes('"drives"'))) {
        resolve({
          label,
          ok: false,
          reason: `exit ${code}`,
          lines,
          errs: errs.join(""),
        });
      }
    });
  });
}

async function main() {
  const report = {
    exeExists: fs.existsSync(exe),
    entryExists: fs.existsSync(entry),
    mjsExists: fs.existsSync(mjs),
    coreExists: fs.existsSync(path.join(coreDist, "index.js")),
    runs: [],
  };

  if (!report.exeExists) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }

  report.runs.push(
    await runOnce(
      "electron-as-node + entry.cjs",
      exe,
      [entry],
      {
        ELECTRON_RUN_AS_NODE: "1",
        DISK_YONETIMI_CORE_DIST: coreDist,
        DISK_YONETIMI_RESOURCES: resources,
      },
    ),
  );

  report.runs.push(
    await runOnce(
      "electron-as-node + scan-service.mjs",
      exe,
      [mjs],
      {
        ELECTRON_RUN_AS_NODE: "1",
        DISK_YONETIMI_CORE_DIST: coreDist,
        DISK_YONETIMI_RESOURCES: resources,
      },
    ),
  );

  // Also test ScanBridge path preference
  const { ScanBridge } = require(path.join(
    root,
    "apps",
    "desktop",
    "electron",
    "scan-bridge.cjs",
  ));
  // Simulate packaged resourcesPath by patching env only — bridge uses process.resourcesPath from electron.
  // Fall back: direct request via local node if available.
  try {
    const nodeBin = process.execPath.includes("node") ? process.execPath : "node";
    report.runs.push(
      await runOnce("system-node + mjs", nodeBin, [mjs], {
        DISK_YONETIMI_CORE_DIST: coreDist,
        DISK_YONETIMI_RESOURCES: resources,
      }),
    );
  } catch (err) {
    report.runs.push({ label: "system-node", ok: false, reason: String(err) });
  }

  report.ok = report.runs.some((r) => r.ok);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
