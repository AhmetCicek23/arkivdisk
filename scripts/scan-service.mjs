/**
 * Tarama servisi — Electron'dan sistem Node ile çalışır (node:sqlite).
 * Stdin: JSON satır komutları. Stdout: JSON satır olayları.
 * Silme/format yok.
 */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = await import(
  pathToFileURL(path.join(rootDir, "packages", "core", "dist", "index.js")).href
);

const TESTDATA = path.join(rootDir, "testdata");

/** @type {import('../packages/core/dist/index.js').ScanSession | null} */
let activeSession = null;
/** @type {import('../packages/core/dist/index.js').AppDatabase | null} */
let db = null;

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function assertSafeRoot(rootPath) {
  const resolved = path.resolve(rootPath);
  const allowed = path.resolve(TESTDATA);
  if (
    resolved !== allowed &&
    !resolved.toLowerCase().startsWith(allowed.toLowerCase() + path.sep)
  ) {
    throw new Error(
      `Güvenlik: tarama yalnızca testdata altında izinli: ${allowed}`,
    );
  }
  return resolved;
}

function ensureDb(dbPath) {
  if (db && dbPath) {
    // aynı süreçte tek db
  }
  if (!db) {
    const target =
      dbPath || path.join(rootDir, ".data", "disk-yonetimi.db");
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
      try {
        const result = await activeSession.run();
        send({
          type: "done",
          sessionId: result.sessionId,
          driveId: result.driveId,
          progress: result.progress,
          duplicateCount: result.duplicateGroups.length,
          reclaimableBytes: result.duplicateGroups.reduce(
            (s, g) => s + g.reclaimableBytes,
            0,
          ),
        });
      } catch (err) {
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

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
send({ type: "ready", testdata: TESTDATA });

for await (const line of rl) {
  const trimmed = line.trim();
  if (!trimmed) continue;
  try {
    const msg = JSON.parse(trimmed);
    await handle(msg);
  } catch (err) {
    send({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
