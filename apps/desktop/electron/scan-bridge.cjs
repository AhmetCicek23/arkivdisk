const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const readline = require("node:readline");
const {
  resolveServiceScript,
  resolveCoreDist,
  listNodeCandidates,
} = require("./runtime-paths.cjs");

/**
 * Tarama servisi köprüsü.
 * Birincil: Electron utilityProcess + parentPort (stdin: ignore).
 * Yedek: sistem node + stdio (writeSync ready).
 */
class ScanBridge {
  constructor() {
    this.child = null;
    this.rl = null;
    this.listeners = new Set();
    this.ready = null;
    this.runtimeInfo = null;
    this._starting = null;
    this._mode = null;
    this._stdinWrite = null;
    this._postMessage = null;
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) fn(event);
  }

  _attachStdout(stdout) {
    this.rl = readline.createInterface({ input: stdout });
    this.rl.on("line", (line) => {
      try {
        this.emit(JSON.parse(line));
      } catch (err) {
        this.emit({ type: "parse_error", message: String(err), line });
      }
    });
  }

  _waitReady(label, timeoutMs = 15000) {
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
        if (event.type === "error" && !this.ready) {
          // boot error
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
    this._stdinWrite = null;
    this._postMessage = null;
    this._mode = null;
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

  _serviceEnv(coreDist) {
    const { app } = require("electron");
    const resources = process.resourcesPath || "";
    const dataDir = app?.isPackaged
      ? path.join(app.getPath("userData"), "data")
      : path.join(__dirname, "..", "..", "..", ".data");
    const testdata = fs.existsSync(path.join(resources, "testdata"))
      ? path.join(resources, "testdata")
      : path.join(__dirname, "..", "..", "..", "testdata");
    return {
      ...process.env,
      DISK_YONETIMI_CORE_DIST: coreDist,
      DISK_YONETIMI_RESOURCES: resources,
      DISK_YONETIMI_DATA_DIR: dataDir,
      DISK_YONETIMI_TESTDATA: testdata,
    };
  }

  _workerScript() {
    const local = path.join(__dirname, "scan-worker.cjs");
    if (fs.existsSync(local)) return local;
    return resolveServiceScript();
  }

  async _tryUtilityProcess(coreDist) {
    let utilityProcess;
    try {
      ({ utilityProcess } = require("electron"));
    } catch {
      return null;
    }
    if (!utilityProcess || typeof utilityProcess.fork !== "function") {
      return null;
    }

    const service = this._workerScript();
    const env = {
      ...this._serviceEnv(coreDist),
      ARKIVDISK_IPC: "parentPort",
    };

    this.runtimeInfo = {
      mode: "utilityProcess",
      service,
      coreDist,
      bin: "utilityProcess.fork",
    };
    this._mode = "utilityProcess";

    const child = utilityProcess.fork(service, [], {
      // Electron: stdin yalnızca ignore
      stdio: ["ignore", "pipe", "pipe"],
      env,
      serviceName: "arkivdisk-scan",
    });
    this.child = child;
    this._postMessage = (msg) => child.postMessage(msg);

    child.on("message", (msg) => {
      if (msg && typeof msg === "object") this.emit(msg);
    });
    if (child.stderr) {
      child.stderr.on("data", (buf) => {
        this.emit({ type: "stderr", message: buf.toString() });
      });
    }
    // stdout yedek (eski servis stdio yazarsa)
    if (child.stdout) this._attachStdout(child.stdout);

    child.on("exit", (code) => {
      this.emit({ type: "service_exit", code });
      this.child = null;
      this.rl = null;
      this.ready = null;
      this._starting = null;
      this._postMessage = null;
    });

    return this._waitReady(`mode=utilityProcess, service=${service}`, 20000);
  }

  async _trySpawn(bin, service, coreDist, mode, extraEnv = {}) {
    const env = {
      ...this._serviceEnv(coreDist),
      ...extraEnv,
      ARKIVDISK_IPC: "stdio",
    };

    this.runtimeInfo = { mode, bin, service, coreDist };
    this._mode = mode;

    const child = spawn(bin, [service], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env,
      cwd: path.dirname(service),
    });
    this.child = child;
    this._stdinWrite = (msg) => {
      child.stdin.write(JSON.stringify(msg) + "\n");
    };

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
      this._stdinWrite = null;
    });

    this._attachStdout(child.stdout);
    return this._waitReady(`mode=${mode}, bin=${bin}`, 15000);
  }

  async ensureStarted() {
    if (this.child && this.ready) return this.ready;
    if (this._starting) return this._starting;

    this._starting = (async () => {
      const coreDist = resolveCoreDist();
      if (!fs.existsSync(path.join(coreDist, "index.js"))) {
        throw new Error(`core-dist yok: ${coreDist}`);
      }

      const attempts = [];

      // 1) utilityProcess + parentPort (kurulu/portable birincil)
      try {
        const ready = await this._tryUtilityProcess(coreDist);
        if (ready) {
          this.ready = Promise.resolve(ready);
          return ready;
        }
      } catch (err) {
        attempts.push(`utilityProcess: ${err.message}`);
        this._cleanupChild();
      }

      // 2) sistem / env node + stdio
      const service = resolveServiceScript();
      if (!service || !fs.existsSync(service)) {
        throw new Error(
          `Tarama servisi bulunamadı. Denemeler: ${attempts.join(" | ")}`,
        );
      }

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

      // 3) electron-as-node son çare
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
      if (!this.child) this._starting = null;
    }
  }

  async send(cmd, payload = {}) {
    await this.ensureStarted();
    const message = { cmd, ...payload };
    if (this._mode === "utilityProcess" && this._postMessage) {
      this._postMessage(message);
      return;
    }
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

module.exports = { ScanBridge };
