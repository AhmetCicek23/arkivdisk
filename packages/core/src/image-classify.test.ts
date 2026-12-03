import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  dHash64,
  hammingDistance64,
  gradientGray,
  stripesGray,
} from "./phash.js";
import {
  encodeJpegGray,
  encodePngGray,
  grayFromJpegBuffer,
  grayFromPngBuffer,
  loadGrayImage,
} from "./image-decode.js";
import { openDatabase } from "./db/database.js";
import { ScanSession } from "./scan-session.js";
import { analyzeSimilarImages } from "./similarity.js";
import {
  approveOperationPlan,
  createPlanFromIndexedFiles,
  executeOperationPlan,
} from "./operation-plan.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { assertAllowedWriteTarget, REAL_WRITE_CONFIRM_PHRASE } from "./safe-paths.js";
import { classifyFile } from "./classify.js";

describe("JPEG/PNG pHash", () => {
  it("JPEG encode/decode dHash tutarlı", () => {
    const img = gradientGray(48, 48);
    const jpg = encodeJpegGray(img, 90);
    const gray = grayFromJpegBuffer(jpg);
    const d = hammingDistance64(dHash64(img), dHash64(gray));
    assert.ok(d <= 12, `jpeg mesafe ${d}`);
  });

  it("PNG encode/decode neredeyse birebir", () => {
    const img = gradientGray(32, 32);
    const png = encodePngGray(img);
    const gray = grayFromPngBuffer(png);
    assert.equal(dHash64(img), dHash64(gray));
  });

  it("JPEG/PNG benzer gruplar fixture taramasında bulunur", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-img-"));
    const dbPath = path.join(os.tmpdir(), `dy-img-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      const dir = path.join(root, "pics");
      await mkdir(dir);
      const a = gradientGray(40, 40);
      const b = gradientGray(40, 40);
      b.pixels[50] = Math.max(0, b.pixels[50]! - 5);
      await writeFile(path.join(dir, "a.jpg"), encodeJpegGray(a));
      await writeFile(path.join(dir, "b.png"), encodePngGray(b));
      await writeFile(path.join(dir, "c.jpg"), encodeJpegGray(stripesGray(40, 40)));

      await new ScanSession({ db, rootPath: root, computeHash: true }).run();
      const groups = await analyzeSimilarImages(db, { threshold: 12 });
      assert.ok(groups.length >= 1, "benzer jpeg/png grubu beklenirdi");
      assert.ok(groups.some((g) => g.members.length >= 2));
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("onaylı gerçek kopya (sandbox)", () => {
  it("onay + sandbox hedefe gerçek kopyalar; silme yok", async () => {
    const projectish = await mkdtemp(path.join(os.tmpdir(), "disk-yonetimi-sandbox-"));
    const src = path.join(projectish, "src");
    const dst = path.join(projectish, "dst");
    await mkdir(src);
    await mkdir(dst);
    const file = path.join(src, "dosya.txt");
    await writeFile(file, "merhaba-dunya", "utf8");

    const dbPath = path.join(os.tmpdir(), `dy-real-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      await new ScanSession({ db, rootPath: src, computeHash: true }).run();
      assertAllowedWriteTarget(dst, projectish, [projectish]);

      const plan = createPlanFromIndexedFiles(db, {
        targetRoot: dst,
        dryRun: true,
        defaultAction: "copy",
      });
      approveOperationPlan(db, plan.id, { allowRealWrite: true });
      const { results, dryRun } = await executeOperationPlan(db, plan.id, {
        ...DEFAULT_SETTINGS,
        dryRun: false,
      });
      assert.equal(dryRun, false);
      assert.ok(results.some((r) => r.status === "copied"));
      const copied = await readFile(path.join(dst, "Belgeler", "dosya.txt"), "utf8");
      assert.equal(copied, "merhaba-dunya");
      // kaynak duruyor
      assert.equal(await readFile(file, "utf8"), "merhaba-dunya");
      assert.equal(REAL_WRITE_CONFIRM_PHRASE, "GERCEK_KOPYA_ONAY");
    } finally {
      db.close();
      await rm(projectish, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("kullanıcı diski hedefi reddedilir", () => {
    assert.throws(() =>
      assertAllowedWriteTarget("C:\\Users\\ahmet\\Documents\\out", "C:\\dosyaduzenleme"),
    );
  });
});

describe("sınıflandırma iskeleti", () => {
  it("JPEG ve TXT sınıflandırır", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-cls-"));
    try {
      const jpg = path.join(root, "foto.jpg");
      const txt = path.join(root, "not.txt");
      await writeFile(jpg, encodeJpegGray(gradientGray(16, 16)));
      await writeFile(txt, "merhaba", "utf8");
      const j = await classifyFile(jpg);
      const t = await classifyFile(txt);
      assert.equal(j.kind, "photo");
      assert.equal(j.realFormat, "jpeg");
      assert.equal(t.kind, "document");
      assert.equal(t.categoryFolder, "Belgeler");
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
