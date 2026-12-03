/**
 * Phase5 duman: JPEG/PNG benzerlik, sınıflandırma, sandbox gerçek kopya.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { access } from "node:fs/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const service = path.join(root, "scripts", "scan-service.mjs");
const dbPath = path.join(root, ".data", "smoke-phase5.db");
const testdata = path.join(root, "testdata");
const target = path.join(root, ".data", "sandbox-copy");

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
send("start", { rootPath: testdata, dbPath, label: "phase5" });
await waitFor("started");
const done = await waitFor("done");
console.log(`scan=${done.progress.filesSeen}`);

send("similar:analyze", { dbPath, threshold: 12 });
const similar = await waitFor("similar");
console.log(`similar=${similar.groups.length}`);
if (similar.groups.length < 1) throw new Error("benzer grup yok");

send("classify:indexed", { dbPath });
const cls = await waitFor("classified_batch");
console.log(`classified=${cls.count}`);
if (!cls.results.some((r) => r.kind === "photo")) {
  throw new Error("photo sınıfı beklenirdi");
}

send("plan:create", { dbPath, targetRoot: target, dryRun: true });
const planMsg = await waitFor("plan");
send("plan:approve", { dbPath, planId: planMsg.plan.id });
await waitFor("plan");
send("plan:execute", {
  dbPath,
  planId: planMsg.plan.id,
  forceRealWrite: true,
  confirmPhrase: "GERCEK_KOPYA_ONAY",
});
const exec = await waitFor("plan_executed");
console.log(`realWrite=${exec.realWrite} dryRun=${exec.dryRun}`);
if (!exec.realWrite) throw new Error("gerçek yazma beklenirdi");

const sample = path.join(target, "Fotograflar", "grad-a.jpg");
await access(sample);
console.log("copied_sample_ok", sample);

send("quit");
await waitFor("bye");
console.log("PHASE5_SMOKE_OK");
