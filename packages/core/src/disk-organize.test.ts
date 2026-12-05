import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import piexif from "piexifjs";
import { encodeJpegGray, gradientGray } from "./image-decode.js";
import { openDatabase } from "./db/database.js";
import {
  DISK_ORGANIZE_CONFIRM_PHRASE,
  applyDiskOrganize,
  assertOrganizableRoot,
  planDiskOrganize,
  undoDiskOrganize,
} from "./disk-organize.js";

function jpegWithExif(): Buffer {
  const base = encodeJpegGray(gradientGray(24, 24), 90);
  const dataUri = "data:image/jpeg;base64," + base.toString("base64");
  const exif: Record<string, unknown> = {};
  exif[piexif.ExifIFD.DateTimeOriginal] = "2024:06:15 14:30:00";
  const dump = piexif.dump({ "0th": {}, Exif: exif });
  const inserted = piexif.insert(dump, dataUri);
  return Buffer.from(inserted.split(",")[1]!, "base64");
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function snapshot(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else out.push(path.relative(root, full));
    }
  }
  await walk(root);
  return out.sort();
}

describe("disk düzenleme", () => {
  it("sistem diski kökü ve sistem klasörlerini reddeder", () => {
    if (process.platform === "win32") {
      assert.throws(() => assertOrganizableRoot("C:\\Windows\\System32"));
      assert.throws(() => assertOrganizableRoot("D:\\$RECYCLE.BIN"));
    }
    assert.throws(() => assertOrganizableRoot(""));
  });

  it("plan dosyalara dokunmaz; onaysız uygulanmaz; uygula + geri al", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-organize-"));
    const dbPath = path.join(os.tmpdir(), `dy-organize-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      await writeFile(path.join(root, "foto.jpg"), jpegWithExif());
      await writeFile(path.join(root, "duz.png"), "x");
      await writeFile(path.join(root, "film.mp4"), "v");
      await writeFile(path.join(root, "rapor.pdf"), "d");
      await writeFile(path.join(root, "sarki.mp3"), "m");
      await writeFile(path.join(root, "yedek.zip"), "z");
      await writeFile(path.join(root, "tuhaf.xyz"), "o");
      await writeFile(path.join(root, "setup.exe"), "program");
      await mkdir(path.join(root, "alt"));
      await writeFile(path.join(root, "alt", "rapor.pdf"), "ikinci rapor");
      // zaten düzenli
      await mkdir(path.join(root, "Belgeler"));
      await writeFile(path.join(root, "Belgeler", "eski.txt"), "e");
      // program klasörü
      await mkdir(path.join(root, "PortableApp"));
      await writeFile(path.join(root, "PortableApp", "app.exe"), "p");
      await writeFile(path.join(root, "PortableApp", "ayar.txt"), "a");
      // korumalı
      await mkdir(path.join(root, "System Volume Information"));
      await writeFile(path.join(root, "System Volume Information", "x.txt"), "s");

      const before = await snapshot(root);
      const plan = await planDiskOrganize(db, { rootPath: root });
      assert.deepEqual(await snapshot(root), before, "plan dosya taşımamalı");

      assert.equal(plan.moveCount, 8);
      assert.equal(plan.renamedCount, 1); // iki rapor.pdf
      assert.equal(plan.skippedProgramFolders, 1);
      assert.ok(plan.keptInPlaceCount >= 1); // setup.exe
      assert.equal(plan.alreadyOrganizedCount, 1);
      const cats = Object.fromEntries(plan.categories.map((c) => [c.category, c.count]));
      assert.equal(cats["Fotoğraflar"], 2);
      assert.equal(cats["Belgeler"], 2);
      assert.equal(cats["Müzik"], 1);
      assert.equal(cats["Diğer"], 1);
      assert.ok(plan.folders.some((f) => f.folder === "Fotoğraflar/2024/06"));
      assert.ok(plan.folders.some((f) => f.folder === "Fotoğraflar"));

      await assert.rejects(() => applyDiskOrganize(db, plan.id, {}), /Onay/);
      assert.deepEqual(await snapshot(root), before);

      const result = await applyDiskOrganize(db, plan.id, {
        confirmPhrase: DISK_ORGANIZE_CONFIRM_PHRASE,
      });
      assert.equal(result.moved, 8);
      assert.equal(result.failed, 0);
      assert.ok(result.undoable);
      assert.ok(await exists(path.join(root, "Fotoğraflar", "2024", "06", "foto.jpg")));
      assert.ok(await exists(path.join(root, "Fotoğraflar", "duz.png")));
      assert.ok(await exists(path.join(root, "Videolar", "film.mp4")));
      assert.ok(await exists(path.join(root, "Müzik", "sarki.mp3")));
      assert.ok(await exists(path.join(root, "Arşivler", "yedek.zip")));
      assert.ok(await exists(path.join(root, "Diğer", "tuhaf.xyz")));
      assert.ok(await exists(path.join(root, "Belgeler", "rapor.pdf")));
      assert.ok(await exists(path.join(root, "Belgeler", "rapor (2).pdf")));
      assert.ok(await exists(path.join(root, "Belgeler", "eski.txt")));
      assert.ok(await exists(path.join(root, "setup.exe")));
      assert.ok(await exists(path.join(root, "PortableApp", "ayar.txt")));
      assert.ok(await exists(path.join(root, "System Volume Information", "x.txt")));

      await assert.rejects(
        () => applyDiskOrganize(db, plan.id, { confirmPhrase: DISK_ORGANIZE_CONFIRM_PHRASE }),
        /daha önce uygulandı/,
      );

      const undo = await undoDiskOrganize(db, plan.id);
      assert.equal(undo.restored, 8);
      assert.equal(undo.conflicts, 0);
      const after = (await snapshot(root)).filter((p) => !p.startsWith("Belgeler"));
      assert.deepEqual(
        after,
        before.filter((p) => !p.startsWith("Belgeler")),
      );
      assert.equal(await readFile(path.join(root, "alt", "rapor.pdf"), "utf8"), "ikinci rapor");
      assert.equal(await readFile(path.join(root, "rapor.pdf"), "utf8"), "d");
      await assert.rejects(() => undoDiskOrganize(db, plan.id), /zaten geri alındı/);
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
      await rm(dbPath, { force: true }).catch(() => undefined);
    }
  });

  it("hedefte oluşan çakışmada üzerine yazmaz", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-organize-"));
    const dbPath = path.join(os.tmpdir(), `dy-organize-c-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      await writeFile(path.join(root, "a.pdf"), "yeni");
      const plan = await planDiskOrganize(db, { rootPath: root });
      // plan sonrası hedefe aynı adlı dosya geliyor
      await mkdir(path.join(root, "Belgeler"));
      await writeFile(path.join(root, "Belgeler", "a.pdf"), "kullanici");
      const result = await applyDiskOrganize(db, plan.id, {
        confirmPhrase: DISK_ORGANIZE_CONFIRM_PHRASE,
      });
      assert.equal(result.moved, 1);
      assert.equal(result.renamed, 1);
      assert.equal(await readFile(path.join(root, "Belgeler", "a.pdf"), "utf8"), "kullanici");
      assert.equal(await readFile(path.join(root, "Belgeler", "a (2).pdf"), "utf8"), "yeni");
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
      await rm(dbPath, { force: true }).catch(() => undefined);
    }
  });

  it("assertWriteTarget reddederse dosya taşınmaz", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-organize-"));
    const dbPath = path.join(os.tmpdir(), `dy-organize-g-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      await writeFile(path.join(root, "a.pdf"), "x");
      const plan = await planDiskOrganize(db, { rootPath: root });
      const result = await applyDiskOrganize(db, plan.id, {
        confirmPhrase: DISK_ORGANIZE_CONFIRM_PHRASE,
        assertWriteTarget: () => {
          throw new Error("izin yok");
        },
      });
      assert.equal(result.moved, 0);
      assert.equal(result.failed, 1);
      assert.ok(await exists(path.join(root, "a.pdf")));
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
      await rm(dbPath, { force: true }).catch(() => undefined);
    }
  });
});
