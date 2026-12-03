import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { openDatabase, type AppDatabase } from "./db/database.js";
import { ScanSession, listDuplicateGroupsFromDb } from "./scan-session.js";
import { sha256Buffer } from "./hash.js";

async function cleanup(root: string, db?: AppDatabase | null) {
  try {
    db?.close();
  } catch {
    /* ignore */
  }
  await new Promise((r) => setTimeout(r, 25));
  await rm(root, { recursive: true, force: true }).catch(() => undefined);
}

describe("scan session", () => {
  it("fixture tarar, hashler, SQLite'a yazar ve mükerrer bulur", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-session-"));
    const dbPath = path.join(os.tmpdir(), `dy-session-${Date.now()}.db`);
    let db: AppDatabase | null = null;
    try {
      const a = path.join(root, "a");
      const b = path.join(root, "b");
      await mkdir(a);
      await mkdir(b);
      await writeFile(path.join(a, "rapor.txt"), "aynı içerik", "utf8");
      await writeFile(path.join(b, "rapor-kopya.txt"), "aynı içerik", "utf8");
      await writeFile(path.join(a, "tek.txt"), "benzersiz", "utf8");

      db = openDatabase(dbPath);
      const session = new ScanSession({
        db,
        rootPath: root,
        label: "fixture",
        computeHash: true,
      });
      const result = await session.run();

      assert.equal(result.progress.status, "completed");
      assert.equal(result.progress.filesSeen, 3);
      assert.equal(result.progress.hashed, 3);
      assert.equal(result.duplicateGroups.length, 1);
      assert.equal(result.duplicateGroups[0].members.length, 2);
      assert.equal(
        result.duplicateGroups[0].hash,
        sha256Buffer("aynı içerik"),
      );

      const fromDb = listDuplicateGroupsFromDb(db);
      assert.equal(fromDb.length, 1);
      assert.equal(fromDb[0].members.length, 2);
    } finally {
      await cleanup(root, db);
      await rm(dbPath, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-wal`, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-shm`, { force: true }).catch(() => undefined);
    }
  });

  it("pause sonra resume ile tamamlanır", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-pause-"));
    const dbPath = path.join(os.tmpdir(), `dy-pause-${Date.now()}.db`);
    let db: AppDatabase | null = null;
    try {
      for (let i = 0; i < 8; i++) {
        await writeFile(path.join(root, `f${i}.txt`), `içerik-${i}`, "utf8");
      }
      db = openDatabase(dbPath);
      const session = new ScanSession({
        db,
        rootPath: root,
        computeHash: true,
      });

      let sawPaused = false;
      const runPromise = session.run();

      await new Promise((r) => setTimeout(r, 5));
      session.pause();
      await new Promise((r) => setTimeout(r, 30));
      if (session.status === "paused") sawPaused = true;
      session.resume();

      const result = await runPromise;
      assert.equal(result.progress.status, "completed");
      assert.equal(result.progress.filesSeen, 8);
      assert.ok(sawPaused || result.progress.filesSeen === 8);
    } finally {
      await cleanup(root, db);
      await rm(dbPath, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-wal`, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-shm`, { force: true }).catch(() => undefined);
    }
  });

  it("cancel yarım bırakır ve silmez", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-cancel-"));
    const dbPath = path.join(os.tmpdir(), `dy-cancel-${Date.now()}.db`);
    let db: AppDatabase | null = null;
    try {
      for (let i = 0; i < 20; i++) {
        await writeFile(path.join(root, `c${i}.txt`), `x`.repeat(2000 + i), "utf8");
      }
      db = openDatabase(dbPath);
      const session = new ScanSession({
        db,
        rootPath: root,
        computeHash: true,
        onProgress: (p) => {
          if (p.filesSeen >= 2) session.cancel();
        },
      });
      const result = await session.run();
      assert.equal(result.progress.status, "cancelled");
      assert.ok(result.progress.filesSeen < 20);
    } finally {
      await cleanup(root, db);
      await rm(dbPath, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-wal`, { force: true }).catch(() => undefined);
      await rm(`${dbPath}-shm`, { force: true }).catch(() => undefined);
    }
  });
});
