const { spawn } = require("node:child_process");
const path = require("node:path");
const readline = require("node:readline");
const {
  resolveNodeBinary,
  resolveServiceScript,
  resolveCoreDist,
} = require("./runtime-paths.cjs");

class ScanBridge {
  constructor() {
    this.child = null;
    this.rl = null;
    this.listeners = new Set();
    this.ready = null;
    this.runtimeInfo = null;
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) fn(event);
  }

  ensureStarted() {
    if (this.child) return this.ready;

    const node = resolveNodeBinary();
    const service = resolveServiceScript();
    const coreDist = resolveCoreDist();
    this.runtimeInfo = { ...node, service, coreDist };

    const env = {
      ...process.env,
      ...(node.env || {}),
      DISK_YONETIMI_CORE_DIST: coreDist,
      DISK_YONETIMI_RESOURCES: process.resourcesPath || "",
    };

    this.child = spawn(node.bin, [service], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env,
    });

    this.child.stderr.on("data", (buf) => {
      this.emit({ type: "stderr", message: buf.toString() });
    });

    this.child.on("exit", (code) => {
      this.emit({ type: "service_exit", code });
      this.child = null;
      this.rl = null;
      this.ready = null;
    });

    this.rl = readline.createInterface({ input: this.child.stdout });
    this.rl.on("line", (line) => {
      try {
        const event = JSON.parse(line);
        this.emit(event);
      } catch (err) {
        this.emit({ type: "parse_error", message: String(err), line });
      }
    });

    this.ready = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        off();
        reject(
          new Error(
            `Tarama servisi zaman aşımı (mode=${node.mode}, bin=${node.bin}).`,
          ),
        );
      }, 20000);
      const off = this.onEvent((event) => {
        if (event.type === "ready") {
          clearTimeout(timeout);
          off();
          resolve({ ...event, runtime: this.runtimeInfo });
        }
      });
    });

    return this.ready;
  }

  async send(cmd, payload = {}) {
    await this.ensureStarted();
    const message = JSON.stringify({ cmd, ...payload }) + "\n";
    this.child.stdin.write(message);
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
