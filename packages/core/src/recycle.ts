import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, rename, copyFile } from "node:fs/promises";
import type { AppDatabase } from "./db/database.js";
import type { AppSettings } from "./settings.js";
import { assertDestructiveAllowed } from "./settings.js";

export interface RecycleItemView {
  id: string;
  originalPath: string;
  recyclePath: string;
  sizeBytes: number | null;
  deletedAt: string;
  restoredAt: string | null;
}

/**
 * Uygulama içi geri dönüşüm — Windows Recycle Bin değildir.
 * Varsayılan dry-run: dosyayı taşımaz, yalnızca kaydı simüle eder / planlar.
 */
export async function moveToRecycle(
  db: AppDatabase,
  options: {
    sourcePath: string;
    recycleRoot: string;
    sizeBytes?: number;
    settings: AppSettings;
    /** true ise dry-run olsa bile DB'ye taslak kayıt yazar (önizleme). */
    recordPreview?: boolean;
  },
): Promise<{ item: RecycleItemView; dryRun: boolean; message: string }> {
  const id = randomUUID();
  const deletedAt = new Date().toISOString();
  const recyclePath = path.join(
    options.recycleRoot,
    id,
    path.basename(options.sourcePath),
  );

  if (options.settings.dryRun) {
    if (options.recordPreview) {
      db.prepare(
        `INSERT INTO recycle_items (id, original_path, recycle_path, size_bytes, deleted_at, restored_at)
         VALUES (?, ?, ?, ?, ?, NULL)`,
      ).run(
        id,
        options.sourcePath,
        recyclePath,
        options.sizeBytes ?? null,
        deletedAt,
      );
    }
    return {
      item: {
        id,
        originalPath: options.sourcePath,
        recyclePath,
        sizeBytes: options.sizeBytes ?? null,
        deletedAt,
        restoredAt: null,
      },
      dryRun: true,
      message: "Dry-run: geri dönüşüme taşıma simüle edildi; dosya yerinde kaldı.",
    };
  }

  assertDestructiveAllowed(options.settings, "geri-donusume-tasi");
  await mkdir(path.dirname(recyclePath), { recursive: true });
  try {
    await rename(options.sourcePath, recyclePath);
  } catch {
    // çapraz birim: kopyala — kaynak silme ayrı onay ister; burada kopya + uyarı
    await copyFile(options.sourcePath, recyclePath);
  }

  db.prepare(
    `INSERT INTO recycle_items (id, original_path, recycle_path, size_bytes, deleted_at, restored_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  ).run(
    id,
    options.sourcePath,
    recyclePath,
    options.sizeBytes ?? null,
    deletedAt,
  );

  return {
    item: {
      id,
      originalPath: options.sourcePath,
      recyclePath,
      sizeBytes: options.sizeBytes ?? null,
      deletedAt,
      restoredAt: null,
    },
    dryRun: false,
    message:
      "Geri dönüşüm alanına alındı. Kalıcı silme ayrı onay gerektirir (henüz yok).",
  };
}

export function listRecycleItems(db: AppDatabase): RecycleItemView[] {
  const rows = db
    .prepare(
      `SELECT id, original_path AS originalPath, recycle_path AS recyclePath,
              size_bytes AS sizeBytes, deleted_at AS deletedAt, restored_at AS restoredAt
       FROM recycle_items
       WHERE restored_at IS NULL
       ORDER BY deleted_at DESC`,
    )
    .all() as unknown as RecycleItemView[];
  return rows;
}

/**
 * Geri yükleme iskeleti — dry-run'da yalnızca mesaj.
 * Çakışma kontrolü notu ile.
 */
export async function restoreFromRecycle(
  db: AppDatabase,
  itemId: string,
  settings: AppSettings,
): Promise<{ ok: boolean; message: string }> {
  const row = db
    .prepare(
      `SELECT id, original_path AS originalPath, recycle_path AS recyclePath
       FROM recycle_items WHERE id = ?`,
    )
    .get(itemId) as
    | { id: string; originalPath: string; recyclePath: string }
    | undefined;
  if (!row) return { ok: false, message: "Öğe bulunamadı." };

  if (settings.dryRun) {
    return {
      ok: true,
      message: `Dry-run: ${row.recyclePath} → ${row.originalPath} geri yükleme simüle edildi.`,
    };
  }

  assertDestructiveAllowed(settings, "geri-yukle");
  await mkdir(path.dirname(row.originalPath), { recursive: true });
  await copyFile(row.recyclePath, row.originalPath);
  db.prepare(`UPDATE recycle_items SET restored_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    itemId,
  );
  return { ok: true, message: "Geri yüklendi (kopya). Kaynak geri dönüşüm öğesi duruyor." };
}
