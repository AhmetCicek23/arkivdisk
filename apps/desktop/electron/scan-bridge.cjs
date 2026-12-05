const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const readline = require("node:readline");
const {
  resolveNodeBinary,
  resolveServiceScript,
  resolveCoreDist,
  listNodeCandidates,
} = require("./runtime-paths.cjs");

/**
 * Tarama servisi köprüsü.
 * Kurulu (NSIS) uygulamada aynı ArkivDisk.exe'yi ELECTRON_RUN_AS_NODE ile
 * spawn etmek bazen "ready" vermeden asılıyor → utilityProcess + sistem node yedekleri.
 */
class ScanBridge {
  constructor() {
    this.child = null;
    this.rl = null;
    this.listeners = new Set();
    this.ready = null;
    this.runtimeInfo = null;
    this._starting = null;
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) fn(event);
  }

  _attachLines(stdout) {
    this.rl = readline.createInterface({ input: stdout });
    this.rl.on("line", (line) => {
      try {
        const event = JSON.parse(line);
        this.emit(event);
      } catch (err) {
        this.emit({ type: "parse_error", message: String(err), line });
      }
    });
  }

  _waitReady(label, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Tarama servisi zaman aşımı (${label}).`));
      }, timeoutMs);
      const off = this.onEvent((event) => {
        if (event.type === "ready") {
          clearTimeout(timer);
          off();
          resolve({ ...event, runtime: this.runtimeInfo });
        }
      });
    });
  }

  _cleanupChild() {
    try {
      if (this.rl) this.rl.close();
    } catch {
      /* ignore */
    }
    this.rl = null;
    if (this.child) {
      try {
        if (typeof this.child.kill === "function") this.child.kill();
      } catch {
        /* ignore */
      }
    }
    this.child = null;
    this.ready = null;
  }

  async _tryUtilityProcess(service, coreDist) {
    let utilityProcess;
    try {
      ({ utilityProcess } = require("electron"));
    } catch {
      return null;
    }
    if (!utilityProcess || typeof utilityProcess.fork !== "function") {
      return null;
    }

    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      DISK_YONETIMI_CORE_DIST: coreDist,
      DISK_YONETIMI_RESOURCES: process.resourcesPath || "",
    };

    this.runtimeInfo = {
      mode: "utilityProcess",
      service,
      coreDist,
      bin: "utilityProcess.fork",
    };

    const child = utilityProcess.fork(service, [], {
      stdio: ["pipe", "pipe", "pipe"],
      env,
      serviceName: "arkivdisk-scan",
    });
    this.child = child;

    if (child.stderr) {
      child.stderr.on("data", (buf) => {
        this.emit({ type: "stderr", message: buf.toString() });
      });
    }
    child.on("exit", (code) => {
      this.emit({ type: "service_exit", code });
      this.child = null;
      this.rl = null;
      this.ready = null;
      this._starting = null;
    });

    if (!child.stdout) {
      throw new Error("utilityProcess stdout yok");
    }
    this._attachLines(child.stdout);
    // utilityProcess stdin: child may expose postMessage; for pipe mode use stdin
    this._stdinWrite = (msg) => {
      if (child.stdin && child.stdin.write) child.stdin.write(msg);
      else throw new Error("utilityProcess stdin yazılamıyor");
    };

    return this._waitReady(
      `mode=utilityProcess, service=${service}`,
      10000,
    );
  }

  async _trySpawn(bin, service, coreDist, mode, extraEnv = {}) {
    const env = {
      ...process.env,
      ...extraEnv,
      DISK_YONETIMI_CORE_DIST: coreDist,
      DISK_YONETIMI_RESOURCES: process.resourcesPath || "",
    };

    this.runtimeInfo = { mode, bin, service, coreDist };

    const child = spawn(bin, [service], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env,
      cwd: path.dirname(service),
    });
    this.child = child;
    this._stdinWrite = (msg) => child.stdin.write(msg);

    child.stderr.on("data", (buf) => {
      this.emit({ type: "stderr", message: buf.toString() });
    });
    child.on("error", (err) => {
      this.emit({ type: "stderr", message: String(err) });
    });
    child.on("exit", (code) => {
      this.emit({ type: "service_exit", code });
      this.child = null;
      this.rl = null;
      this.ready = null;
      this._starting = null;
    });

    this._attachLines(child.stdout);
    return this._waitReady(`mode=${mode}, bin=${bin}`, 10000);
  }

  async ensureStarted() {
    if (this.child && this.ready) return this.ready;
    if (this._starting) return this._starting;

    this._starting = (async () => {
      const service = resolveServiceScript();
      const coreDist = resolveCoreDist();

      if (!service || !fs.existsSync(service)) {
        throw new Error(
          `Tarama servisi bulunamadı (service=${service || "?"}).`,
        );
      }
      if (!fs.existsSync(path.join(coreDist, "index.js"))) {
        throw new Error(`core-dist yok: ${coreDist}`);
      }

      const attempts = [];

      // 1) Sistem / env / portable node — kurulu ArkivDisk.exe spawn timeout'unu aşar
      const candidates = listNodeCandidates().filter(
        (c) => c.mode !== "electron-as-node",
      );
      for (const cand of candidates) {
        try {
          const ready = await this._trySpawn(
            cand.bin,
            service,
            coreDist,
            cand.mode,
            cand.env || {},
          );
          this.ready = Promise.resolve(ready);
          return ready;
        } catch (err) {
          attempts.push(`${cand.mode}: ${err.message}`);
          this._cleanupChild();
        }
      }

      // 2) utilityProcess (Electron gömülü; stdin destekliyorsa)
      try {
        const ready = await this._tryUtilityProcess(service, coreDist);
        if (ready) {
          this.ready = Promise.resolve(ready);
          return ready;
        }
      } catch (err) {
        attempts.push(`utilityProcess: ${err.message}`);
        this._cleanupChild();
      }

      // 3) Son çare: ELECTRON_RUN_AS_NODE (unpacked'te OK; kurulu NSIS'te riskli)
      const electronCand = listNodeCandidates().find(
        (c) => c.mode === "electron-as-node",
      );
      if (electronCand) {
        try {
          const ready = await this._trySpawn(
            electronCand.bin,
            service,
            coreDist,
            electronCand.mode,
            electronCand.env || {},
          );
          this.ready = Promise.resolve(ready);
          return ready;
        } catch (err) {
          attempts.push(`${electronCand.mode}: ${err.message}`);
          this._cleanupChild();
        }
      }

      throw new Error(
        `Tarama servisi başlatılamadı. Denemeler: ${attempts.join(" | ")}`,
      );
    })();

    try {
      return await this._starting;
    } finally {
      // ready settled; allow retry after full failure
      if (!this.child) this._starting = null;
    }
  }

  async send(cmd, payload = {}) {
    await this.ensureStarted();
    const message = JSON.stringify({ cmd, ...payload }) + "\n";
    if (!this._stdinWrite) {
      throw new Error("Tarama servisi stdin hazır değil.");
    }
    this._stdinWrite(message);
  }

  async request(cmd, payload = {}, matchType, timeoutMs = 120000) {
    await this.ensureStarted();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Komut zaman aşımı: ${cmd}`));
      }, timeoutMs);
      const off = this.onEvent((event) => {
        if (event.type === "error") {
          clearTimeout(timer);
          off();
          reject(new Error(event.message || "Servis hatası"));
          return;
        }
        if (event.type === matchType) {
          clearTimeout(timer);
          off();
          resolve(event);
        }
      });
      this.send(cmd, payload).catch((err) => {
        clearTimeout(timer);
        off();
        reject(err);
      });
    });
  }
}

module.exports = { ScanBridge, resolveNodeBinary, resolveServiceScript };
