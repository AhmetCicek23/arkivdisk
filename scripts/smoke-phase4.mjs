/**
 * Phase4 duman testi — pHash, plan dry-run, recycle preview. Yıkıcı yok.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const service = path.join(root, "scripts", "scan-service.mjs");
const dbPath = path.join(root, ".data", "smoke-phase4.db");
const testdata = path.join(root, "testdata");

const child = spawn(process.execPath, [service], {
  stdio: ["pipe", "pipe", "inherit"],
});
const rl = readline.createInterface({ input: child.stdout });

function send(cmd, extra = {}) {
  child.stdin.write(JSON.stringify({ cmd, ...extra }) + "\n");
}

function waitFor(type, timeoutMs = 120000) {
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
send("start", { rootPath: testdata, dbPath, label: "phase4" });
await waitFor("started");
const done = await waitFor("done");
console.log(`scan files=${done.progress.filesSeen} dups=${done.duplicateCount}`);

send("similar:analyze", { dbPath, threshold: 10 });
const similar = await waitFor("similar");
console.log(`similar_groups=${similar.groups.length}`);
if (similar.groups.length < 1) throw new Error("benzer grup bekleniyordu");

send("plan:create", {
  dbPath,
  targetRoot: path.join(root, ".data", "preview-target"),
  dryRun: true,
});
const planMsg = await waitFor("plan");
console.log(`plan_items=${planMsg.plan.itemCount}`);
send("plan:approve", { dbPath, planId: planMsg.plan.id });
await waitFor("plan");
send("plan:execute", { dbPath, planId: planMsg.plan.id, dryRun: true });
const exec = await waitFor("plan_executed");
if (!exec.dryRun) throw new Error("dryRun false olmamalı");
console.log(`plan_dry_run_results=${exec.results.length}`);

const victim = path.join(testdata, "kaynak-b", "rapor-kopya.txt");
send("recycle:preview", {
  dbPath,
  sourcePath: victim,
  recycleRoot: path.join(root, ".data", "recycle"),
});
const rec = await waitFor("recycle_preview");
if (!rec.dryRun) throw new Error("recycle dryRun bekleniyordu");
console.log(`recycle_preview=${rec.message.slice(0, 60)}`);

send("quit");
await waitFor("bye");
console.log("PHASE4_SMOKE_OK");
