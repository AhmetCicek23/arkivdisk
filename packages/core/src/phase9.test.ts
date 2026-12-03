import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { openDatabase } from "./db/database.js";
import { ScanSession } from "./scan-session.js";
import { recordHistoryEvent, listHistoryEvents } from "./history.js";
import {
  normalizeVersionStem,
  groupVersionCandidates,
  analyzeVersionFamilies,
  sizesClose,
  hashPrefixClose,
} from "./version-detect.js";

describe("işlem geçmişi", () => {
  it("SQLite'a olay yazar ve listeler", () => {
    const dbPath = path.join(os.tmpdir(), `dy-hist-${Date.now()}.db`);
    const db = openDatabase(dbPath);
    try {
      recordHistoryEvent(db, {
        eventType: "scan_done",
        detail: { filesSeen: 3 },
      });
      recordHistoryEvent(db, {
        eventType: "plan_dry_run",
        planId: null,
        detail: { items: 2 },
      });
      const list = listHistoryEvents(db, { limit: 10 });
      assert.ok(list.length >= 2);
      assert.equal(list[0]!.eventType, "plan_dry_run");
      assert.equal(list[1]!.detail?.filesSeen, 3);
    } finally {
      db.close();
    }
  });
});

describe("sürüm tespiti iskeleti", () => {
  it("isim kökü ve boyut/hash yakınlığı ile aile bulur (silmesiz)", async () => {
    assert.equal(normalizeVersionStem("rapor_v2.pdf"), "rapor");
    assert.equal(normalizeVersionStem("rapor_final.pdf"), "rapor");
    const cand = groupVersionCandidates([
      "rapor_v1.pdf",
      "rapor_v2.pdf",
      "diger.txt",
    ]);
    assert.ok(cand.get("rapor")?.length === 2);
    assert.equal(sizesClose(1000, 1100, 1.15), true);
    assert.equal(hashPrefixClose("abcdef00aaaa", "abcdef00bbbb", 8), true);

    const root = await mkdtemp(path.join(os.tmpdir(), "dy-ver-"));
    const dbPath = path.join(root, "t.db");
    const db = openDatabase(dbPath);
    try {
      const dir = path.join(root, "docs");
      await mkdir(dir);
      const body = "sürüm-aile-icerik-ortak";
      await writeFile(path.join(dir, "not_v1.txt"), body, "utf8");
      await writeFile(path.join(dir, "not_final.txt"), body + "!", "utf8");
      await writeFile(path.join(dir, "ayri.txt"), "farkli", "utf8");

      await new ScanSession({ db, rootPath: root, computeHash: true }).run();
      const families = analyzeVersionFamilies(db);
      assert.ok(
        families.some((f) => f.groupKey === "not" && f.members.length >= 2),
        "not_* sürüm ailesi beklenirdi",
      );
      // silme yok — dosyalar yerinde (tarama sonrası path DB'de)
      assert.ok(families.every((f) => f.members.length >= 2));
    } finally {
      db.close();
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
    }
  });
});
