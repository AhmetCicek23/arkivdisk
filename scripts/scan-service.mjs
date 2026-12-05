/**
 * Tarama servisi — utilityProcess (parentPort) veya stdin/stdout JSON.
 * Silme/format yok.
 */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import readline from "node:readline";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const coreDist =
  process.env.DISK_YONETIMI_CORE_DIST ||
  path.join(rootDir, "packages", "core", "dist");
const core = await import(
  pathToFileURL(path.join(coreDist, "index.js")).href
);

const TESTDATA =
  process.env.DISK_YONETIMI_TESTDATA || path.join(rootDir, "testdata");

/** @type {import('../packages/core/dist/index.js').ScanSession | null} */
let activeSession = null;
/** @type {import('../packages/core/dist/index.js').AppDatabase | null} */
let db = null;

const useParentPort = !!process.parentPort;

function send(obj) {
  if (useParentPort) {
    process.parentPort.postMessage(obj);
    return;
  }
  // Pipe buffer’da kalmasın (Windows spawn ready timeout)
  fs.writeSync(1, JSON.stringify(obj) + "\n");
}

const DATA_DIR =
  process.env.DISK_YONETIMI_DATA_DIR || path.join(rootDir, ".data");

function assertUnderAllowed(rootPath, label = "yol") {
  const resolved = path.resolve(rootPath);
  const allowedRoots = [path.resolve(TESTDATA), path.resolve(DATA_DIR)];
  if (process.env.DISK_YONETIMI_DATA_DIR) {
    allowedRoots.push(path.resolve(process.env.DISK_YONETIMI_DATA_DIR));
  }
  const ok = allowedRoots.some(
    (allowed) =>
      resolved === allowed ||
      resolved.toLowerCase().startsWith(allowed.toLowerCase() + path.sep),
  );
  if (!ok) {
    throw new Error(
      `Güvenlik: ${label} yalnızca testdata veya .data altında izinli.`,
    );
  }
  return resolved;
}

function assertSafeRoot(rootPath) {
  return assertUnderAllowed(rootPath, "tarama kökü");
}

function ensureDb(dbPath) {
  if (db && dbPath) {
    // aynı süreçte tek db
  }
  if (!db) {
    const target =
      dbPath || path.join(rootDir, ".data", "arkivdisk.db");
    db = core.openDatabase(target);
  }
  return db;
}

async function handle(msg) {
  switch (msg.cmd) {
    case "ping":
      send({ type: "pong", testdata: TESTDATA });
      break;
    case "drives": {
      const drives = await core.listDrives();
      send({ type: "drives", drives });
      break;
    }
    case "start": {
      if (activeSession) {
        send({ type: "error", message: "Zaten aktif tarama var." });
        break;
      }
      const rootPath = assertSafeRoot(msg.rootPath || TESTDATA);
      const database = ensureDb(msg.dbPath);
      activeSession = new core.ScanSession({
        db: database,
        rootPath,
        label: msg.label || "testdata",
        computeHash: msg.computeHash !== false,
        onProgress: (progress) => send({ type: "progress", progress }),
      });
      send({ type: "started", sessionId: activeSession.sessionId, rootPath });
      core.recordHistoryEvent(database, {
        eventType: "scan_started",
        detail: { sessionId: activeSession.sessionId, rootPath },
      });
      try {
        const result = await activeSession.run();
        const duplicateCount = result.duplicateGroups.length;
        const reclaimableBytes = result.duplicateGroups.reduce(
          (s, g) => s + g.reclaimableBytes,
          0,
        );
        core.recordHistoryEvent(database, {
          eventType: "scan_done",
          detail: {
            sessionId: result.sessionId,
            filesSeen: result.progress.filesSeen,
            duplicateCount,
            reclaimableBytes,
          },
        });
        send({
          type: "done",
          sessionId: result.sessionId,
          driveId: result.driveId,
          progress: result.progress,
          duplicateCount,
          reclaimableBytes,
        });
      } catch (err) {
        core.recordHistoryEvent(database, {
          eventType: "scan_error",
          detail: {
            message: err instanceof Error ? err.message : String(err),
          },
        });
        send({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        activeSession = null;
      }
      break;
    }
    case "pause":
      activeSession?.pause();
      send({ type: "control", action: "pause", ok: !!activeSession });
      break;
    case "resume":
      activeSession?.resume();
      send({ type: "control", action: "resume", ok: !!activeSession });
      break;
    case "cancel":
      activeSession?.cancel();
      send({ type: "control", action: "cancel", ok: !!activeSession });
      break;
    case "duplicates": {
      const database = ensureDb(msg.dbPath);
      const groups = core.listDuplicateGroupsFromDb(database);
      send({ type: "duplicates", groups });
      break;
    }
    case "similar:analyze": {
      const database = ensureDb(msg.dbPath);
      const groups = await core.analyzeSimilarImages(database, {
        threshold: msg.threshold ?? core.DEFAULT_SETTINGS.similarityThreshold,
      });
      send({
        type: "similar",
        groups: groups.map((g) => ({
          id: g.id,
          threshold: g.threshold,
          members: g.members.map((m) => ({
            id: m.id,
            path: m.path,
            hash:
              typeof m.hash === "bigint"
                ? m.hash.toString(16).padStart(16, "0")
                : String(m.hash),
          })),
        })),
      });
      break;
    }
    case "similar:list": {
      const database = ensureDb(msg.dbPath);
      send({
        type: "similar",
        groups: core.listSimilarityGroupsFromDb(database),
      });
      break;
    }
    case "plan:create": {
      const database = ensureDb(msg.dbPath);
      const targetRoot = assertUnderAllowed(
        msg.targetRoot || path.join(DATA_DIR, "preview-target"),
        "hedef",
      );
      const plan = core.createPlanFromIndexedFiles(database, {
        targetRoot,
        dryRun: msg.dryRun !== false,
        defaultAction: msg.defaultAction || "copy",
      });
      core.recordHistoryEvent(database, {
        eventType: "plan_created",
        planId: plan.id,
        detail: { itemCount: plan.itemCount, targetRoot: plan.targetRoot },
      });
      send({ type: "plan", plan });
      break;
    }
    case "plan:get": {
      const database = ensureDb(msg.dbPath);
      const plan = core.loadOperationPlan(database, msg.planId);
      if (!plan) throw new Error("Plan bulunamadı.");
      send({ type: "plan", plan });
      break;
    }
    case "plan:approve": {
      const database = ensureDb(msg.dbPath);
      core.approveOperationPlan(database, msg.planId);
      const plan = core.loadOperationPlan(database, msg.planId);
      send({ type: "plan", plan });
      break;
    }
    case "plan:execute": {
      const database = ensureDb(msg.dbPath);
      const wantReal =
        msg.forceRealWrite === true &&
        msg.confirmPhrase === core.REAL_WRITE_CONFIRM_PHRASE;

      const plan = core.loadOperationPlan(database, msg.planId);
      if (!plan) throw new Error("Plan bulunamadı.");

      // Hedef güvenlik: tüm targetPath'ler allowed kökte olmalı
      for (const item of plan.items) {
        if (item.targetPath) {
          core.assertAllowedWriteTarget(item.targetPath, rootDir);
        }
      }

      if (wantReal) {
        // Açık onay: planı gerçek yazmaya aç + dryRun kapalı settings
        core.approveOperationPlan(database, msg.planId, {
          allowRealWrite: true,
        });
      }

      const settings = {
        ...core.DEFAULT_SETTINGS,
        dryRun: !wantReal,
      };

      const result = await core.executeOperationPlan(
        database,
        msg.planId,
        settings,
      );
      core.recordHistoryEvent(database, {
        eventType: wantReal && !result.dryRun ? "plan_real_copy" : "plan_dry_run",
        planId: msg.planId,
        detail: {
          dryRun: result.dryRun,
          resultCount: result.results.length,
        },
      });
      send({
        type: "plan_executed",
        dryRun: result.dryRun,
        realWrite: wantReal && !result.dryRun,
        results: result.results,
        plan: core.loadOperationPlan(database, msg.planId),
      });
      break;
    }
    case "classify:file": {
      const filePath = assertUnderAllowed(msg.path, "sınıflandırma");
      const result = await core.classifyFile(filePath);
      send({ type: "classified", result });
      break;
    }
    case "classify:indexed": {
      const database = ensureDb(msg.dbPath);
      const rows = database
        .prepare(`SELECT full_path AS fullPath FROM files ORDER BY full_path`)
        .all();
      const results = [];
      for (const row of rows) {
        results.push(await core.classifyFile(row.fullPath));
      }
      send({ type: "classified_batch", results, count: results.length });
      break;
    }
    case "recycle:list": {
      const database = ensureDb(msg.dbPath);
      send({ type: "recycle", items: core.listRecycleItems(database) });
      break;
    }
    case "recycle:preview": {
      const database = ensureDb(msg.dbPath);
      const sourcePath = assertUnderAllowed(msg.sourcePath, "kaynak");
      const recycleRoot = assertUnderAllowed(
        msg.recycleRoot || path.join(DATA_DIR, "recycle"),
        "geri dönüşüm",
      );
      const out = await core.moveToRecycle(database, {
        sourcePath,
        recycleRoot,
        settings: core.DEFAULT_SETTINGS,
        recordPreview: true,
        projectRoot: rootDir,
      });
      core.recordHistoryEvent(database, {
        eventType: "recycle_preview",
        detail: { sourcePath, recyclePath: out.item.recyclePath },
      });
      send({ type: "recycle_preview", ...out });
      break;
    }
    case "recycle:move": {
      const database = ensureDb(msg.dbPath);
      const sourcePath = assertUnderAllowed(msg.sourcePath, "kaynak");
      const recycleRoot = assertUnderAllowed(
        msg.recycleRoot || path.join(DATA_DIR, "recycle"),
        "geri dönüşüm",
      );
      const wantReal =
        msg.forceRealWrite === true &&
        msg.confirmPhrase === core.RECYCLE_MOVE_CONFIRM_PHRASE;
      const out = await core.moveToRecycle(database, {
        sourcePath,
        recycleRoot,
        settings: {
          ...core.DEFAULT_SETTINGS,
          dryRun: !wantReal,
        },
        recordPreview: !wantReal,
        projectRoot: rootDir,
        confirmPhrase: wantReal ? msg.confirmPhrase : undefined,
      });
      core.recordHistoryEvent(database, {
        eventType: wantReal && !out.dryRun ? "recycle_moved" : "recycle_dry_run",
        detail: {
          sourcePath,
          recyclePath: out.item.recyclePath,
          dryRun: out.dryRun,
        },
      });
      send({ type: "recycle_moved", ...out, realMove: wantReal && !out.dryRun });
      break;
    }
    case "recycle:restore": {
      const database = ensureDb(msg.dbPath);
      const wantReal =
        msg.forceRealWrite === true &&
        msg.confirmPhrase === core.RECYCLE_MOVE_CONFIRM_PHRASE;
      const out = await core.restoreFromRecycle(
        database,
        msg.itemId,
        {
          ...core.DEFAULT_SETTINGS,
          dryRun: !wantReal,
        },
        {
          projectRoot: rootDir,
          confirmPhrase: wantReal ? msg.confirmPhrase : undefined,
        },
      );
      core.recordHistoryEvent(database, {
        eventType:
          wantReal && out.ok ? "recycle_restored" : "recycle_restore_dry_run",
        itemId: msg.itemId,
        detail: { ok: out.ok, message: out.message },
      });
      send({
        type: "recycle_restored",
        ...out,
        dryRun: !wantReal,
        realRestore: wantReal && out.ok,
      });
      break;
    }
    case "history:list": {
      const database = ensureDb(msg.dbPath);
      const events = core.listHistoryEvents(database, {
        limit: msg.limit ?? 100,
      });
      send({ type: "history", events });
      break;
    }
    case "versions:analyze": {
      const database = ensureDb(msg.dbPath);
      const families = core.analyzeVersionFamilies(database, {
        sizeRatio: msg.sizeRatio,
        hashPrefixLen: msg.hashPrefixLen,
      });
      core.recordHistoryEvent(database, {
        eventType: "versions_analyzed",
        detail: { familyCount: families.length },
      });
      send({ type: "versions", families });
      break;
    }
    case "versions:list": {
      const database = ensureDb(msg.dbPath);
      send({ type: "versions", families: core.listVersionFamilies(database) });
      break;
    }
    case "disk-link:evaluate": {
      const state = core.evaluateDiskLinks({
        sources: msg.sources || [],
        target: msg.target || null,
        presentDrives: msg.presentDrives || [],
        wasPausedForDisconnect: !!msg.wasPausedForDisconnect,
      });
      send({ type: "disk_link", state });
      break;
    }
    case "settings":
      send({ type: "settings", settings: core.DEFAULT_SETTINGS });
      break;
    case "quit":
      try {
        db?.close();
      } catch {
        /* ignore */
      }
      send({ type: "bye" });
      process.exit(0);
      break;
    default:
      send({ type: "error", message: `Bilinmeyen komut: ${msg.cmd}` });
  }
}

async function onCommand(msg) {
  try {
    await handle(msg);
  } catch (err) {
    send({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

send({ type: "ready", testdata: TESTDATA, ipc: useParentPort ? "parentPort" : "stdio" });

if (useParentPort) {
  process.parentPort.on("message", (event) => {
    const msg = event && event.data !== undefined ? event.data : event;
    if (!msg || typeof msg !== "object") return;
    void onCommand(msg);
  });
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      await onCommand(JSON.parse(trimmed));
    } catch (err) {
      send({
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
