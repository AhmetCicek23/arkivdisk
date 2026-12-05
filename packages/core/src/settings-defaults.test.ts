import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, assertDestructiveAllowed } from "./settings.js";

test("varsayılan güvenlik: dry-run ve silme kapalı", () => {
  assert.equal(DEFAULT_SETTINGS.dryRun, true);
  assert.equal(DEFAULT_SETTINGS.safeMode, true);
  assert.equal(DEFAULT_SETTINGS.autoDeleteDuplicates, false);
  assert.equal(DEFAULT_SETTINGS.language, "tr");
});

test("dry-run açıkken yıkıcı işlem reddedilir", () => {
  assert.throws(
    () => assertDestructiveAllowed(DEFAULT_SETTINGS, "kalıcı sil"),
    /Dry-run açık/,
  );
});
