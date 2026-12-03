import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, access, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { openDatabase } from "./db/database.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import {
  moveToRecycle,
  restoreFromRecycle,
  listRecycleItems,
  RECYCLE_MOVE_CONFIRM_PHRASE,
} from "./recycle.js";
import { classifyFile } from "./classify.js";
import {
  encodeMinimalPdf,
  encodeMinimalDocxStub,
  readDocumentMeta,
} from "./document-meta.js";
import {
  evaluateDiskLinks,
  shouldSafePause,
} from "./disk-link.js";

describe("belge sınıflandırma iskeleti", () => {
  it("PDF başlık ve sayfa ipucu okur", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-doc-"));
    try {
      const pdf = path.join(root, "fatura.pdf");
      await writeFile(pdf, encodeMinimalPdf("Fatura 2026"));
      const meta = await readDocumentMeta(pdf);
      assert.equal(meta.format, "pdf");
      assert.equal(meta.titleHint, "Fatura 2026");
      assert.equal(meta.pageOrPartHint, 1);
      const cls = await classifyFile(pdf);
      assert.equal(cls.kind, "document");
      assert.equal(cls.categoryFolder, "Belgeler");
      assert.ok(cls.notes.some((n) => /Fatura|title/i.test(n)));
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("DOCX ZIP imzasını tanır", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "dy-docx-"));
    try {
      const docx = path.join(root, "sozlesme.docx");
      await writeFile(docx, encodeMinimalDocxStub());
      const meta = await readDocumentMeta(docx);
      assert.equal(meta.format, "docx");
      const cls = await classifyFile(docx);
      assert.equal(cls.kind, "document");
      assert.equal(cls.realFormat, "docx");
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("recycle geri yükleme", () => {
  it("dry-run geri yükleme simüle eder; onaylı sandbox restore kopyalar", async () => {
    const root = await mkdtemp(
      path.join(os.tmpdir(), "disk-yonetimi-sandbox-"),
    );
    const dbPath = path.join(root, "t.db");
    const db = openDatabase(dbPath);
    try {
      const src = path.join(root, "orijinal.txt");
      await writeFile(src, "geri-yukle", "utf8");
      const recycleRoot = path.join(root, "recycle");
      const moved = await moveToRecycle(db, {
        sourcePath: src,
        recycleRoot,
        settings: { ...DEFAULT_SETTINGS, dryRun: false },
        projectRoot: root,
        confirmPhrase: RECYCLE_MOVE_CONFIRM_PHRASE,
      });
      assert.equal(moved.dryRun, false);
      await access(moved.item.recyclePath);

      const dry = await restoreFromRecycle(db, moved.item.id, DEFAULT_SETTINGS);
      assert.match(dry.message, /Dry-run/i);

      const real = await restoreFromRecycle(
        db,
        moved.item.id,
        { ...DEFAULT_SETTINGS, dryRun: false },
        { projectRoot: root, confirmPhrase: RECYCLE_MOVE_CONFIRM_PHRASE },
      );
      assert.equal(real.ok, true);
      assert.match(real.message, /Geri yüklendi/i);
      assert.equal(await readFile(src, "utf8"), "geri-yukle");
      // recycle kopyası duruyor — kalıcı silme yok
      await access(moved.item.recyclePath);
      assert.equal(listRecycleItems(db).length, 0);
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});

describe("bağlantı kesilme durum modeli", () => {
  it("eksik kaynakta güvenli durdurma; geri gelince devam ipucu", () => {
    const sources = [{ id: "s1", rootPath: "E:\\", letter: "E" }];
    const target = { id: "t1", rootPath: "F:\\", letter: "F" };
    const present = [
      { id: "t1", rootPath: "F:\\", letter: "F" },
      { id: "c", rootPath: "C:\\", letter: "C" },
    ];
    const missing = evaluateDiskLinks({ sources, target, presentDrives: present });
    assert.equal(missing.status, "source_missing");
    assert.equal(shouldSafePause(missing), true);

    const paused = evaluateDiskLinks({
      sources,
      target,
      presentDrives: present,
      wasPausedForDisconnect: true,
    });
    assert.equal(paused.status, "paused_safe");

    const back = evaluateDiskLinks({
      sources,
      target,
      presentDrives: [
        ...present,
        { id: "s1", rootPath: "E:\\", letter: "E" },
      ],
      wasPausedForDisconnect: true,
    });
    assert.equal(back.status, "awaiting_reconnect");
    assert.equal(back.canResume, true);
  });
});
