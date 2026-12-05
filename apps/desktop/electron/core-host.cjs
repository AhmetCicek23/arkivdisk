/**
 * @arkivdisk/core — main process host (child spawn yok).
 */
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { listDrivesLocal } = require("./list-drives-local.cjs");
const { resolveCoreDist } = require("./runtime-paths.cjs");

let core = null;
let db = null;
let activeSession = null;
let ctx = {
  dataDir: "",
  testdataPath: "",
  projectRoot: "",
  extraRoots: [],
};

async function loadCore() {
  if (core) return core;
  const coreDist = resolveCoreDist();
  const indexJs = path.join(coreDist, "index.js");
  if (!fs.existsSync(indexJs)) {
    throw new Error(`core-dist yok: ${indexJs}`);
  }
  core = await import(pathToFileURL(indexJs).href);
  return core;
}

function configure(paths) {
  ctx = {
    dataDir: paths.dataDir,
    testdataPath: paths.testdataPath,
    projectRoot: paths.projectRoot,
    extraRoots: [paths.dataDir, paths.testdataPath].filter(Boolean),
  };
  fs.mkdirSync(ctx.dataDir, { recursive: true });
}

function ensureDb(dbPath) {
  if (!core) throw new Error("core yüklenmedi");
  if (!db) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = core.openDatabase(dbPath);
  }
  return db;
}

function assertAllowed(targetPath, label = "yol") {
  return core.assertAllowedWriteTarget(
    targetPath,
    ctx.projectRoot,
    ctx.extraRoots,
  );
}

function createCoreHost(emit) {
  return {
    async listDrives() {
      return listDrivesLocal();
    },

    async getSettings() {
      const c = await loadCore();
      return c.DEFAULT_SETTINGS;
    },

    async startScan({ rootPath, dbPath, label, computeHash = true }) {
      const c = await loadCore();
      if (activeSession) throw new Error("Zaten aktif tarama var.");
      const root = rootPath || ctx.testdataPath;
      if (!root || !fs.existsSync(root)) {
        throw new Error(`Örnek klasör bulunamadı: ${root || "?"}`);
      }
      const database = ensureDb(dbPath);
      activeSession = new c.ScanSession({
        db: database,
        rootPath: root,
        label: label || "ornek-klasor",
        computeHash: computeHash !== false,
        onProgress: (progress) => emit({ type: "progress", progress }),
      });

      c.recordHistoryEvent(database, {
        eventType: "scan_started",
        detail: { sessionId: activeSession.sessionId, rootPath: root },
      });

      try {
        const result = await activeSession.run();
        const duplicateCount = result.duplicateGroups.length;
        const reclaimableBytes = result.duplicateGroups.reduce(
          (s, g) => s + g.reclaimableBytes,
          0,
        );
        c.recordHistoryEvent(database, {
          eventType: "scan_done",
          detail: {
            sessionId: result.sessionId,
            filesSeen: result.progress.filesSeen,
            duplicateCount,
            reclaimableBytes,
          },
        });
        return {
          sessionId: result.sessionId,
          driveId: result.driveId,
          progress: result.progress,
          duplicateCount,
          reclaimableBytes,
        };
      } finally {
        activeSession = null;
      }
    },

    pauseScan() {
      activeSession?.pause();
      return { ok: true };
    },

    resumeScan() {
      activeSession?.resume();
      return { ok: true };
    },

    cancelScan() {
      activeSession?.cancel();
      return { ok: true };
    },

    async listDuplicates(dbPath) {
      const c = await loadCore();
      return c.listDuplicateGroupsFromDb(ensureDb(dbPath));
    },

    async analyzeSimilar(dbPath, threshold) {
      const c = await loadCore();
      const groups = await c.analyzeSimilarImages(ensureDb(dbPath), {
        threshold: threshold ?? c.DEFAULT_SETTINGS.similarityThreshold,
      });
      return groups.map((g) => ({
        id: g.id,
        threshold: g.threshold,
        members: g.members.map((m) => ({
          id: m.id,
          path: m.path,
          fullPath: m.path,
          name: path.basename(m.path || ""),
          hash:
            typeof m.hash === "bigint"
              ? m.hash.toString(16).padStart(16, "0")
              : String(m.hash),
          phash:
            typeof m.hash === "bigint"
              ? m.hash.toString(16).padStart(16, "0")
              : String(m.hash),
        })),
      }));
    },

    async listSimilar(dbPath) {
      const c = await loadCore();
      return c.listSimilarityGroupsFromDb(ensureDb(dbPath));
    },

    async createPlan(dbPath, options = {}) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const targetRoot = assertAllowed(
        options.targetRoot || path.join(ctx.dataDir, "preview-target"),
        "hedef",
      );
      const plan = c.createPlanFromIndexedFiles(database, {
        targetRoot,
        dryRun: options.dryRun !== false,
        defaultAction: options.defaultAction || "copy",
      });
      c.recordHistoryEvent(database, {
        eventType: "plan_created",
        planId: plan.id,
        detail: { itemCount: plan.itemCount, targetRoot: plan.targetRoot },
      });
      return plan;
    },

    async approvePlan(dbPath, planId) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      c.approveOperationPlan(database, planId);
      return c.loadOperationPlan(database, planId);
    },

    async executePlan(dbPath, planId, options = {}) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const wantReal =
        options.forceRealWrite === true &&
        options.confirmPhrase === c.REAL_WRITE_CONFIRM_PHRASE;

      const plan = c.loadOperationPlan(database, planId);
      if (!plan) throw new Error("Plan bulunamadı.");

      for (const item of plan.items) {
        if (item.targetPath) {
          assertAllowed(item.targetPath, "hedef");
        }
      }

      if (wantReal) {
        c.approveOperationPlan(database, planId, { allowRealWrite: true });
      }

      const settings = { ...c.DEFAULT_SETTINGS, dryRun: !wantReal };
      const result = await c.executeOperationPlan(database, planId, settings);
      c.recordHistoryEvent(database, {
        eventType: wantReal && !result.dryRun ? "plan_real_copy" : "plan_dry_run",
        planId,
        detail: { dryRun: result.dryRun, resultCount: result.results.length },
      });
      return {
        dryRun: result.dryRun,
        realWrite: wantReal && !result.dryRun,
        results: result.results,
        plan: c.loadOperationPlan(database, planId),
      };
    },

    async classifyIndexed(dbPath) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const rows = database
        .prepare(`SELECT full_path AS fullPath FROM files ORDER BY full_path`)
        .all();
      const results = [];
      for (const row of rows) {
        results.push(await c.classifyFile(row.fullPath));
      }
      return results;
    },

    async listRecycle(dbPath) {
      const c = await loadCore();
      return c.listRecycleItems(ensureDb(dbPath));
    },

    async previewRecycle(dbPath, sourcePath) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const recycleRoot = assertAllowed(
        path.join(ctx.dataDir, "recycle"),
        "geri dönüşüm",
      );
      const out = await c.moveToRecycle(database, {
        sourcePath: assertAllowed(sourcePath, "kaynak"),
        recycleRoot,
        settings: c.DEFAULT_SETTINGS,
        recordPreview: true,
        projectRoot: ctx.projectRoot,
      });
      c.recordHistoryEvent(database, {
        eventType: "recycle_preview",
        detail: { sourcePath, recyclePath: out.item.recyclePath },
      });
      return out;
    },

    async moveToRecycle(dbPath, sourcePath, options = {}) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const recycleRoot = assertAllowed(
        path.join(ctx.dataDir, "recycle"),
        "geri dönüşüm",
      );
      const wantReal =
        options.forceRealWrite === true &&
        options.confirmPhrase === c.RECYCLE_MOVE_CONFIRM_PHRASE;
      const out = await c.moveToRecycle(database, {
        sourcePath: assertAllowed(sourcePath, "kaynak"),
        recycleRoot,
        settings: { ...c.DEFAULT_SETTINGS, dryRun: !wantReal },
        recordPreview: !wantReal,
        projectRoot: ctx.projectRoot,
        confirmPhrase: wantReal ? options.confirmPhrase : undefined,
      });
      c.recordHistoryEvent(database, {
        eventType: wantReal && !out.dryRun ? "recycle_moved" : "recycle_dry_run",
        detail: {
          sourcePath,
          recyclePath: out.item.recyclePath,
          dryRun: out.dryRun,
        },
      });
      return { ...out, realMove: wantReal && !out.dryRun };
    },

    async restoreRecycle(dbPath, itemId, options = {}) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const wantReal =
        options.forceRealWrite === true &&
        options.confirmPhrase === c.RECYCLE_MOVE_CONFIRM_PHRASE;
      const out = await c.restoreFromRecycle(
        database,
        itemId,
        { ...c.DEFAULT_SETTINGS, dryRun: !wantReal },
        {
          projectRoot: ctx.projectRoot,
          confirmPhrase: wantReal ? options.confirmPhrase : undefined,
        },
      );
      c.recordHistoryEvent(database, {
        eventType:
          wantReal && out.ok ? "recycle_restored" : "recycle_restore_dry_run",
        itemId,
        detail: { ok: out.ok, message: out.message },
      });
      return {
        ...out,
        dryRun: !wantReal,
        realRestore: wantReal && out.ok,
      };
    },

    async evaluateDiskLink(payload) {
      const c = await loadCore();
      return c.evaluateDiskLinks({
        sources: payload.sources || [],
        target: payload.target || null,
        presentDrives: payload.presentDrives || [],
        wasPausedForDisconnect: !!payload.wasPausedForDisconnect,
      });
    },

    async listHistory(dbPath, limit = 100) {
      const c = await loadCore();
      return c.listHistoryEvents(ensureDb(dbPath), { limit });
    },

    async analyzeVersions(dbPath) {
      const c = await loadCore();
      const database = ensureDb(dbPath);
      const families = c.analyzeVersionFamilies(database, {});
      c.recordHistoryEvent(database, {
        eventType: "versions_analyzed",
        detail: { familyCount: families.length },
      });
      return families;
    },

    async listVersions(dbPath) {
      const c = await loadCore();
      return c.listVersionFamilies(ensureDb(dbPath));
    },
  };
}

module.exports = { createCoreHost, configure, loadCore };
