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
  loadApprovedRoots();
}

/* ---------- Kullanıcının onayladığı kökler (taranan disk/klasör, seçilen hedef) ---------- */

/** @type {Set<string>} */
let approvedRoots = new Set();

function approvedRootsFile() {
  return path.join(ctx.dataDir, "approved-roots.json");
}

function loadApprovedRoots() {
  try {
    const raw = JSON.parse(fs.readFileSync(approvedRootsFile(), "utf8"));
    approvedRoots = new Set(Array.isArray(raw) ? raw.map((r) => path.resolve(r)) : []);
  } catch {
    approvedRoots = new Set();
  }
}

function saveApprovedRoots() {
  try {
    fs.writeFileSync(approvedRootsFile(), JSON.stringify([...approvedRoots], null, 2));
  } catch {
    /* kalıcı olmasa da oturum içinde çalışır */
  }
}

const WINDOWS_SYSTEM_DIRS = [
  "windows",
  "program files",
  "program files (x86)",
  "programdata",
  "$recycle.bin",
  "system volume information",
  "recovery",
];

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === "" || (!!rel && !rel.startsWith("..") && !path.isAbsolute(rel));
}

function realResolve(p) {
  const resolved = path.resolve(p);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

function systemDriveRoot() {
  return path.resolve((process.env.SystemDrive || "C:") + "\\").toLowerCase();
}

/** Sistem klasörü ya da korumalı yol mu? */
function isSystemPath(p) {
  const resolved = realResolve(p);
  const lower = resolved.toLowerCase();
  // Sistem diskinin kökü ve kullanıcı profili (AppData, Başlangıç vb.) kök olarak kabul edilmez
  if (lower === systemDriveRoot()) return true;
  const appData = process.env.APPDATA ? path.resolve(process.env.APPDATA).toLowerCase() : null;
  const localAppData = process.env.LOCALAPPDATA ? path.resolve(process.env.LOCALAPPDATA).toLowerCase() : null;
  for (const sys of [appData, localAppData]) {
    if (sys && (lower === sys || lower.startsWith(sys + path.sep))) return true;
  }
  const home = process.env.USERPROFILE ? path.resolve(process.env.USERPROFILE).toLowerCase() : null;
  if (home && lower === home) return true;
  const parts = resolved.split(/[\\/]+/).filter(Boolean);
  // C:\Windows, C:\Program Files ... (sürücü kökünün hemen altı)
  if (parts.length >= 2 && WINDOWS_SYSTEM_DIRS.includes(parts[1].toLowerCase())) {
    return true;
  }
  if (core?.isProtectedPath && core.isProtectedPath(resolved)) return true;
  return false;
}

/**
 * Yalnızca güvenilir main-process kaynaklarından çağrılır:
 * işletim sistemi klasör seçicisi ya da listDrivesLocal() ile bulunan, sistem diski olmayan sürücü.
 */
function approveRoot(rootPath) {
  if (!rootPath) return;
  const resolved = realResolve(rootPath);
  if (isSystemPath(resolved)) {
    throw new Error(`Bu klasör sistem klasörü olduğu için kullanılamaz: ${resolved}`);
  }
  if (!approvedRoots.has(resolved)) {
    approvedRoots.add(resolved);
    saveApprovedRoots();
  }
}

/** Kök ya önceden onaylı (klasör seçici) ya da main'in listelediği, sistem diski olmayan sürücü olmalı. */
async function ensureTrustedRoot(rootPath) {
  if (findApprovedRoot(rootPath)) return;
  const drives = await listDrivesLocal().catch(() => []);
  const resolvedRoot = path.resolve(rootPath).toLowerCase();
  const isListedDrive = drives.some(
    (d) => d.rootPath && path.resolve(d.rootPath).toLowerCase() === resolvedRoot,
  );
  if (!isListedDrive) {
    throw new Error("Bu klasör henüz seçilmedi. Lütfen 'Klasör seç' ile seçin.");
  }
  approveRoot(rootPath);
}

function findApprovedRoot(target) {
  const resolved = realResolve(target);
  for (const root of approvedRoots) {
    if (isInside(root, resolved)) return root;
  }
  return null;
}

/** Aynı diskte geri dönüşüm klasörü (taşıma hızlı olur, C: dolmaz). */
function recycleRootFor(sourcePath) {
  const resolved = path.resolve(sourcePath);
  if (findApprovedRoot(resolved)) {
    const driveRoot = path.parse(resolved).root;
    return path.join(driveRoot, ".arkivdisk-geri-donusum");
  }
  return path.join(ctx.dataDir, "recycle");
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
  const resolved = path.resolve(targetPath);
  if (isSystemPath(resolved)) {
    throw new Error(`Güvenlik: sistem klasörlerine dokunulmaz (${label}): ${resolved}`);
  }
  const extra = [...ctx.extraRoots, ...approvedRoots];
  // Geri dönüşüm klasörleri (disk kökünde) de izinli
  for (const root of approvedRoots) {
    extra.push(path.join(path.parse(root).root, ".arkivdisk-geri-donusum"));
  }
  try {
    return core.assertAllowedWriteTarget(resolved, ctx.projectRoot, extra);
  } catch {
    throw new Error(
      `Bu konuma yazma izni yok (${label}): ${resolved}. Önce bu diski/klasörü tarayın veya hedef olarak seçin.`,
    );
  }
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
        throw new Error(`Klasör ya da disk bulunamadı: ${root || "?"}. Disk bağlı mı?`);
      }
      if (rootPath && path.resolve(rootPath) !== path.resolve(ctx.testdataPath || "")) {
        await ensureTrustedRoot(rootPath);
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
      if (options.targetRoot && !findApprovedRoot(options.targetRoot)) {
        // Hedef yalnızca klasör seçiciyle onaylanmış olabilir; aksi halde varsayılan güvenli alan
        const def = path.join(ctx.dataDir, "preview-target");
        if (path.resolve(options.targetRoot) !== path.resolve(def)) {
          throw new Error("Hedef klasörü önce 'Klasör seç' ile seçin.");
        }
      }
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
        recycleRootFor(sourcePath),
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
        recycleRootFor(sourcePath),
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

    async planDiskOrganize(dbPath, options = {}) {
      const c = await loadCore();
      if (!options.rootPath) throw new Error("Önce bir disk ya da klasör seçin.");
      await ensureTrustedRoot(options.rootPath);
      return c.planDiskOrganize(ensureDb(dbPath), {
        rootPath: options.rootPath,
        photoSubfolders: options.photoSubfolders,
      });
    },

    async applyDiskOrganize(dbPath, options = {}) {
      const c = await loadCore();
      return c.applyDiskOrganize(ensureDb(dbPath), options.planId, {
        confirmPhrase: options.confirmPhrase,
        assertWriteTarget: (p) => assertAllowed(p, "hedef"),
        onProgress: (p) => emit({ type: "organize", progress: p }),
      });
    },

    async undoDiskOrganize(dbPath, planId) {
      const c = await loadCore();
      return c.undoDiskOrganize(ensureDb(dbPath), planId, {
        assertWriteTarget: (p) => assertAllowed(p, "hedef"),
        onProgress: (p) => emit({ type: "organize", progress: p }),
      });
    },

    async listVersions(dbPath) {
      const c = await loadCore();
      return c.listVersionFamilies(ensureDb(dbPath));
    },
  };
}

module.exports = { createCoreHost, configure, loadCore, approveRoot };
