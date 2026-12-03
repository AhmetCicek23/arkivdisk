import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { sha256Buffer, sha256File } from "./hash.js";
import { findExactDuplicates } from "./duplicates.js";
import { isProtectedPath } from "./protected-paths.js";
import { collectFiles } from "./scan.js";
import { executeTransfer } from "./transfer.js";
import { DEFAULT_SETTINGS } from "./settings.js";
import { openDatabase, loadSettings } from "./db/database.js";

describe("sha256", () => {
  it("aynı içerik aynı hash üretir", () => {
    assert.equal(sha256Buffer("merhaba"), sha256Buffer("merhaba"));
  });

  it("farklı içerik farklı hash üretir", () => {
    assert.notEqual(sha256Buffer("a"), sha256Buffer("b"));
  });

  it("dosyadan parçalı hash okur", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "dy-hash-"));
    try {
      const file = path.join(dir, "örnek.txt");
      await writeFile(file, "Türkçe içerik 123", "utf8");
      const hex = await sha256File(file);
      assert.equal(hex, sha256Buffer("Türkçe içerik 123"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("mükerrer tespiti", () => {
  it("farklı isimli aynı hash dosyalarını gruplar", () => {
    const hash = sha256Buffer("aynı");
    const groups = findExactDuplicates([
      { id: "1", path: "a/foto.jpg", size: 4, hash },
      { id: "2", path: "b/kopya.jpg", size: 4, hash },
      { id: "3", path: "c/farkli.jpg", size: 4, hash: sha256Buffer("x") },
    ]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].members.length, 2);
    assert.equal(groups[0].reclaimableBytes, 4);
  });
});

describe("korumalı yollar", () => {
  it("System Volume Information korur", () => {
    assert.equal(
      isProtectedPath("E:\\System Volume Information\\WPSettings.dat"),
      true,
    );
  });
});

describe("tarama + dry-run", () => {
  it("test klasörünü tarar ve dry-run transfer yazar", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "dy-scan-"));
    try {
      await writeFile(path.join(dir, "a.txt"), "aaa", "utf8");
      await writeFile(path.join(dir, "b.txt"), "bbb", "utf8");
      const { files, progress } = await collectFiles({
        rootPath: dir,
        protectSystemFolders: true,
      });
      assert.equal(progress.status, "completed");
      assert.equal(files.length, 2);

      const result = await executeTransfer(
        {
          sourcePath: files[0].fullPath,
          targetPath: path.join(dir, "out", "a.txt"),
          action: "copy",
        },
        DEFAULT_SETTINGS,
      );
      assert.equal(result.status, "dry_run");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("sqlite ayarları", () => {
  it("varsayılan dryRun true kaydeder", () => {
    const dir = path.join(os.tmpdir(), `dy-db-${Date.now()}.db`);
    const db = openDatabase(dir);
    try {
      const settings = loadSettings(db);
      assert.equal(settings.dryRun, true);
      assert.equal(settings.autoDeleteDuplicates, false);
      assert.equal(settings.aiEnabled, false);
    } finally {
      db.close();
    }
  });
});
