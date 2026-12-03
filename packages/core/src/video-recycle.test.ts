import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, access, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  encodeMinimalFtypMp4,
  readVideoMeta,
} from "./video-meta.js";
import { classifyFile } from "./classify.js";
import { openDatabase } from "./db/database.js";
import { moveToRecycle, listRecycleItems, RECYCLE_MOVE_CONFIRM_PHRASE } from "./recycle.js";
import { DEFAULT_SETTINGS } from "./settings.js";

describe("video metadata iskeleti", () => {
  it("ftyp markasını okur", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-vid-"));
    try {
      const file = path.join(root, "clip.mp4");
      await writeFile(file, encodeMinimalFtypMp4("isom"));
      const meta = await readVideoMeta(file);
      assert.equal(meta.brand, "isom");
      assert.equal(meta.format, "mp4");
      const cls = await classifyFile(file);
      assert.equal(cls.kind, "video");
      assert.equal(cls.categoryFolder, "Videolar");
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("onaylı sandbox recycle taşıma", () => {
  it("dry-run dosyayı yerinde bırakır; onaylı taşıma recycle'a alır", async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "disk-yonetimi-sandbox-rec-"),
    );
    const dbPath = path.join(os.tmpdir(), `dy-rec-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      const src = path.join(root, "kaynak.txt");
      await writeFile(src, "geri-donusum", "utf8");
      const recycleRoot = path.join(root, "recycle");

      const preview = await moveToRecycle(db, {
        sourcePath: src,
        recycleRoot,
        settings: DEFAULT_SETTINGS,
        recordPreview: true,
        projectRoot: root,
      });
      assert.equal(preview.dryRun, true);
      await access(src);

      const real = await moveToRecycle(db, {
        sourcePath: src,
        recycleRoot,
        settings: { ...DEFAULT_SETTINGS, dryRun: false },
        projectRoot: root,
        confirmPhrase: RECYCLE_MOVE_CONFIRM_PHRASE,
      });
      assert.equal(real.dryRun, false);
      await access(real.item.recyclePath);
      await assert.rejects(() => access(src));
      assert.ok(listRecycleItems(db).length >= 1);
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("onaysız gerçek taşıma dry-run kalır", async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "disk-yonetimi-sandbox-rec2-"),
    );
    const db = openDatabase(path.join(os.tmpdir(), `dy-rec2-${Date.now()}.db`));
    try {
      const src = path.join(root, "x.txt");
      await writeFile(src, "x", "utf8");
      const out = await moveToRecycle(db, {
        sourcePath: src,
        recycleRoot: path.join(root, "recycle"),
        settings: { ...DEFAULT_SETTINGS, dryRun: false },
        projectRoot: root,
        // confirmPhrase yok
      });
      assert.equal(out.dryRun, true);
      await access(src);
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
