import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, readFile, rm, access } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import piexif from "piexifjs";
import { encodeJpegGray, gradientGray } from "./image-decode.js";
import { photoCategoryFolder, readPhotoExif } from "./exif.js";
import { classifyFile } from "./classify.js";
import { executeTransfer } from "./transfer.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { openDatabase } from "./db/database.js";
import { listRecycleItems } from "./recycle.js";

function jpegWithExif(): Buffer {
  const base = encodeJpegGray(gradientGray(24, 24), 90);
  const dataUri = "data:image/jpeg;base64," + base.toString("base64");
  const zeroth: Record<string, unknown> = {};
  const exif: Record<string, unknown> = {};
  zeroth[piexif.ImageIFD.Make] = "TestCam";
  zeroth[piexif.ImageIFD.Model] = "Model-X";
  exif[piexif.ExifIFD.DateTimeOriginal] = "2024:06:15 14:30:00";
  const dump = piexif.dump({ "0th": zeroth, Exif: exif });
  const inserted = piexif.insert(dump, dataUri);
  const b64 = inserted.split(",")[1]!;
  return Buffer.from(b64, "base64");
}

describe("zengin EXIF", () => {
  it("tarih ve kameradan klasör üretir", () => {
    assert.equal(
      photoCategoryFolder({
        dateTaken: "2024-06-15T14:30:00.000Z",
        dateTakenYear: 2024,
        dateTakenMonth: 6,
        cameraMake: "TestCam",
        cameraModel: "Model-X",
        lensModel: null,
        orientation: 1,
        gpsLatitude: null,
        gpsLongitude: null,
        software: null,
        raw: {},
      }),
      "Fotograflar/2024/06",
    );
    assert.equal(
      photoCategoryFolder(
        {
          dateTaken: null,
          dateTakenYear: null,
          dateTakenMonth: null,
          cameraMake: "Canon",
          cameraModel: "EOS",
          lensModel: null,
          orientation: null,
          gpsLatitude: null,
          gpsLongitude: null,
          software: null,
          raw: {},
        },
        { byCamera: true },
      ),
      "Fotograflar/Kamera/Canon-EOS",
    );
  });

  it("JPEG EXIF okur ve sınıflandırır", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-exif-"));
    try {
      const file = path.join(root, "shot.jpg");
      await writeFile(file, jpegWithExif());
      const exif = await readPhotoExif(file);
      assert.ok(exif.dateTaken, "tarih beklenirdi");
      assert.equal(exif.cameraMake, "TestCam");
      assert.equal(exif.cameraModel, "Model-X");
      const cls = await classifyFile(file);
      assert.equal(cls.kind, "photo");
      assert.match(cls.categoryFolder, /Fotograflar\/2024\/06/);
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("onaylı taşıma (silmesiz)", () => {
  it("move = kopya + kaynak bırak / recycle preview", async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "disk-yonetimi-sandbox-move-"),
    );
    const dbPath = path.join(os.tmpdir(), `dy-move-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      const src = path.join(root, "a.txt");
      const dst = path.join(root, "out", "a.txt");
      await writeFile(src, "tasinacak", "utf8");

      const dry = await executeTransfer(
        { sourcePath: src, targetPath: dst, action: "move" },
        {
          settings: DEFAULT_SETTINGS,
          moveSourcePolicy: "recycle_preview",
          db,
          recycleRoot: path.join(root, "recycle"),
        },
      );
      assert.equal(dry.status, "dry_run");

      const real = await executeTransfer(
        { sourcePath: src, targetPath: dst, action: "move" },
        {
          settings: { ...DEFAULT_SETTINGS, dryRun: false },
          moveSourcePolicy: "keep",
        },
      );
      assert.equal(real.status, "copied");
      assert.equal(await readFile(dst, "utf8"), "tasinacak");
      await access(src); // kaynak duruyor

      const withRecyclePreview = await executeTransfer(
        {
          sourcePath: src,
          targetPath: path.join(root, "out2", "a.txt"),
          action: "move",
        },
        {
          settings: { ...DEFAULT_SETTINGS, dryRun: false },
          moveSourcePolicy: "recycle_preview",
          db,
          recycleRoot: path.join(root, "recycle"),
        },
      );
      assert.equal(withRecyclePreview.status, "copied");
      assert.ok(listRecycleItems(db).length >= 1);
      await access(src); // preview: dosya yerinde
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
