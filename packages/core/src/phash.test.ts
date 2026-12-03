import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  dHash64,
  dHashHex,
  encodeBmp24,
  gradientGray,
  grayFromBmp24,
  groupSimilarByDHash,
  hammingDistance64,
  stripesGray,
} from "./phash.js";
import { openDatabase } from "./db/database.js";
import { ScanSession } from "./scan-session.js";
import { analyzeSimilarImages } from "./similarity.js";
import {
  approveOperationPlan,
  createPlanFromIndexedFiles,
  executeOperationPlan,
} from "./operation-plan.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { listRecycleItems, moveToRecycle } from "./recycle.js";

describe("pHash / dHash", () => {
  it("aynı görüntü aynı hash", () => {
    const img = gradientGray(32, 32);
    assert.equal(dHashHex(img), dHashHex(img));
  });

  it("benzer gradyanlar düşük mesafe, şeritler uzak", () => {
    const a = gradientGray(64, 64);
    const b = gradientGray(64, 64);
    b.pixels[200] = Math.max(0, (b.pixels[200]! - 8) & 255);
    const other = stripesGray(64, 64);
    const dSimilar = hammingDistance64(dHash64(a), dHash64(b));
    const dDifferent = hammingDistance64(dHash64(a), dHash64(other));
    assert.ok(dSimilar <= 8, `benzer mesafe ${dSimilar}`);
    assert.ok(dDifferent >= 12, `farklı mesafe ${dDifferent}`);
  });

  it("BMP round-trip ve gruplama", () => {
    const bmp = encodeBmp24(gradientGray(24, 24));
    const gray = grayFromBmp24(bmp);
    const h = dHash64(gray);
    const groups = groupSimilarByDHash(
      [
        { id: "1", path: "a.bmp", hash: h },
        { id: "2", path: "b.bmp", hash: h },
        { id: "3", path: "c.bmp", hash: dHash64(stripesGray(24, 24)) },
      ],
      5,
    );
    assert.equal(groups.length, 1);
    assert.equal(groups[0].members.length, 2);
  });
});

describe("plan + dry-run + recycle", () => {
  it("indeksten plan oluşturur ve dry-run çalıştırır", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-plan-"));
    const dbPath = path.join(os.tmpdir(), `dy-plan-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      await writeFile(path.join(root, "not.txt"), "merhaba", "utf8");
      const imgDir = path.join(root, "img");
      await mkdir(imgDir);
      await writeFile(
        path.join(imgDir, "a.bmp"),
        encodeBmp24(gradientGray(16, 16)),
      );
      await writeFile(
        path.join(imgDir, "b.bmp"),
        encodeBmp24(gradientGray(16, 16)),
      );

      const scan = await new ScanSession({
        db,
        rootPath: root,
        computeHash: true,
      }).run();
      assert.equal(scan.progress.status, "completed");

      const similar = await analyzeSimilarImages(db, { threshold: 8 });
      assert.ok(similar.length >= 1);

      const target = path.join(root, "_hedef");
      const plan = createPlanFromIndexedFiles(db, {
        targetRoot: target,
        dryRun: true,
        defaultAction: "copy",
      });
      assert.ok(plan.itemCount >= 3);
      approveOperationPlan(db, plan.id);
      const { results, dryRun } = await executeOperationPlan(
        db,
        plan.id,
        DEFAULT_SETTINGS,
      );
      assert.equal(dryRun, true);
      assert.ok(results.every((r) => r.status === "dry_run" || r.status === "skipped"));

      const recycle = await moveToRecycle(db, {
        sourcePath: path.join(root, "not.txt"),
        recycleRoot: path.join(root, "_recycle"),
        settings: DEFAULT_SETTINGS,
        recordPreview: true,
      });
      assert.equal(recycle.dryRun, true);
      assert.equal(listRecycleItems(db).length, 1);
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
