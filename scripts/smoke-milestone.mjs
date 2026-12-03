/**
 * Kilometre taşı duman testi — yıkıcı işlem yok; yalnızca testdata.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const node = process.execPath;
const service = path.join(root, "scripts", "scan-service.mjs");
const dbPath = path.join(root, ".data", "smoke.db");
const testdata = path.join(root, "testdata");

const child = spawn(node, [service], { stdio: ["pipe", "pipe", "inherit"] });
const rl = readline.createInterface({ input: child.stdout });

function send(cmd, extra = {}) {
  child.stdin.write(JSON.stringify({ cmd, ...extra }) + "\n");
}

function waitFor(type, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${type}`)), timeoutMs);
    const onLine = (line) => {
      const msg = JSON.parse(line);
      if (msg.type === "error") {
        clearTimeout(t);
        rl.off("line", onLine);
        reject(new Error(msg.message));
      }
      if (msg.type === type) {
        clearTimeout(t);
        rl.off("line", onLine);
        resolve(msg);
      }
    };
    rl.on("line", onLine);
  });
}

await waitFor("ready");
send("drives");
const drives = await waitFor("drives");
console.log(`drives=${drives.drives.length}`);

send("start", { rootPath: testdata, dbPath, label: "smoke" });
await waitFor("started");
const done = await waitFor("done", 120000);
console.log(
  `scan files=${done.progress.filesSeen} dups=${done.duplicateCount} reclaim=${done.reclaimableBytes}`,
);

send("duplicates", { dbPath });
const dups = await waitFor("duplicates");
console.log(`groups=${dups.groups.length}`);
if (dups.groups.length < 1) throw new Error("mükerrer grup bekleniyordu");

send("quit");
await waitFor("bye");
console.log("SMOKE_OK");
