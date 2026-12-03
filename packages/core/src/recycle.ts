import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, rename, copyFile, unlink, stat } from "node:fs/promises";
import type { AppDatabase } from "./db/database.js";
import type { AppSettings } from "./settings.js";
import {
  REAL_WRITE_CONFIRM_PHRASE,
  assertAllowedWriteTarget,
} from "./safe-paths.js";

export interface RecycleItemView {
  id: string;
  originalPath: string;
  recyclePath: string;
  sizeBytes: number | null;
  deletedAt: string;
  restoredAt: string | null;
}

export const RECYCLE_MOVE_CONFIRM_PHRASE = REAL_WRITE_CONFIRM_PHRASE;

/**
 * Uygulama içi geri dönüşüm — Windows Recycle Bin değildir.
 * Varsayılan dry-run: dosyayı taşımaz.
 * Gerçek taşıma: yalnız sandbox kökleri + açık onay; kalıcı silme YOK (recycle'da tutulur).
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
    projectRoot?: string;
    /** Gerçek taşıma için GERCEK_KOPYA_ONAY */
    confirmPhrase?: string;
  },
): Promise<{ item: RecycleItemView; dryRun: boolean; message: string }> {
  const id = randomUUID();
  const deletedAt = new Date().toISOString();
  const recyclePath = path.join(
    options.recycleRoot,
    id,
    path.basename(options.sourcePath),
  );

  const wantReal =
    !options.settings.dryRun &&
    options.confirmPhrase === RECYCLE_MOVE_CONFIRM_PHRASE;

  if (!wantReal) {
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
      message:
        "Dry-run: geri dönüşüme taşıma simüle edildi; dosya yerinde kaldı. Gerçek taşıma için onay cümlesi gerekir.",
    };
  }

  const projectRoot = options.projectRoot || process.cwd();
  assertAllowedWriteTarget(options.sourcePath, projectRoot);
  assertAllowedWriteTarget(recyclePath, projectRoot);

  let size = options.sizeBytes ?? null;
  try {
    size = (await stat(options.sourcePath)).size;
  } catch {
    /* ignore */
  }

  await mkdir(path.dirname(recyclePath), { recursive: true });
  let moved = false;
  try {
    await rename(options.sourcePath, recyclePath);
    moved = true;
  } catch {
    await copyFile(options.sourcePath, recyclePath);
    await unlink(options.sourcePath);
    moved = true;
  }

  db.prepare(
    `INSERT INTO recycle_items (id, original_path, recycle_path, size_bytes, deleted_at, restored_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  ).run(id, options.sourcePath, recyclePath, size, deletedAt);

  return {
    item: {
      id,
      originalPath: options.sourcePath,
      recyclePath,
      sizeBytes: size,
      deletedAt,
      restoredAt: null,
    },
    dryRun: false,
    message: moved
      ? "Sandbox geri dönüşüm alanına taşındı. Kalıcı silme yok; geri yüklenebilir."
      : "Taşındı.",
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
 * Geri yükleme — dry-run varsayılan.
 * Gerçek geri yükleme: sandbox yolları + onay; öğe recycle'da kopya olarak kalabilir.
 */
export async function restoreFromRecycle(
  db: AppDatabase,
  itemId: string,
  settings: AppSettings,
  options?: {
    projectRoot?: string;
    confirmPhrase?: string;
  },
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

  const wantReal =
    !settings.dryRun &&
    options?.confirmPhrase === RECYCLE_MOVE_CONFIRM_PHRASE;

  if (!wantReal) {
    return {
      ok: true,
      message: `Dry-run: ${row.recyclePath} → ${row.originalPath} geri yükleme simüle edildi.`,
    };
  }

  const projectRoot = options?.projectRoot || process.cwd();
  assertAllowedWriteTarget(row.originalPath, projectRoot);
  assertAllowedWriteTarget(row.recyclePath, projectRoot);

  await mkdir(path.dirname(row.originalPath), { recursive: true });
  await copyFile(row.recyclePath, row.originalPath);
  db.prepare(`UPDATE recycle_items SET restored_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    itemId,
  );
  return {
    ok: true,
    message:
      "Geri yüklendi (kopya). Recycle kopyası duruyor; kalıcı silme yok.",
  };
}
