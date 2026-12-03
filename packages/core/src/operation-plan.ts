import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import type { AppDatabase } from "./db/database.js";
import type { AppSettings } from "./settings.js";
import { executeTransfer, type TransferResult } from "./transfer.js";

export type PlanAction = "copy" | "move" | "skip" | "recycle_candidate";

export interface PlanItemInput {
  sourcePath: string;
  relativePath?: string;
  sourceFileId?: string;
  action?: PlanAction;
  category?: string;
}

export interface OperationPlanView {
  id: string;
  status: string;
  dryRun: boolean;
  createdAt: string;
  approvedAt: string | null;
  targetRoot: string;
  itemCount: number;
  totalBytesEstimate: number;
  items: Array<{
    id: string;
    sourcePath: string;
    targetPath: string;
    action: string;
    status: string;
    category: string | null;
  }>;
}

const EXT_CATEGORY: Record<string, string> = {
  ".jpg": "Fotograflar",
  ".jpeg": "Fotograflar",
  ".png": "Fotograflar",
  ".bmp": "Fotograflar",
  ".gif": "Fotograflar",
  ".mp4": "Videolar",
  ".mkv": "Videolar",
  ".mp3": "Ses",
  ".wav": "Ses",
  ".pdf": "Belgeler",
  ".doc": "Belgeler",
  ".docx": "Belgeler",
  ".txt": "Belgeler",
  ".xlsx": "E-Tablolar",
  ".xls": "E-Tablolar",
  ".pptx": "Sunumlar",
  ".zip": "Arsivler",
  ".rar": "Arsivler",
  ".7z": "Arsivler",
};

export function categoryForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_CATEGORY[ext] ?? "Diger";
}

export function buildTargetPath(
  targetRoot: string,
  sourcePath: string,
  relativePath?: string,
  category?: string,
): string {
  const cat = category ?? categoryForPath(sourcePath);
  const name = path.basename(relativePath || sourcePath);
  return path.join(targetRoot, cat, name);
}

/**
 * İşlem planı oluşturur (henüz çalıştırmaz).
 * Varsayılan action: settings.defaultTransferMode (copy).
 */
export function createOperationPlan(
  db: AppDatabase,
  options: {
    items: PlanItemInput[];
    targetRoot: string;
    dryRun?: boolean;
    defaultAction?: PlanAction;
    sourceDriveIds?: string[];
    targetDriveId?: string;
  },
): OperationPlanView {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const dryRun = options.dryRun ?? true;
  const defaultAction = options.defaultAction ?? "copy";

  db.prepare(
    `INSERT INTO operation_plans (id, status, created_at, approved_at, dry_run, source_drive_ids, target_drive_id)
     VALUES (?, 'draft', ?, NULL, ?, ?, ?)`,
  ).run(
    id,
    createdAt,
    dryRun ? 1 : 0,
    JSON.stringify(options.sourceDriveIds ?? []),
    options.targetDriveId ?? null,
  );

  const insertItem = db.prepare(
    `INSERT INTO operation_items (id, plan_id, source_file_id, source_path, target_path, action, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL)`,
  );

  const viewItems: OperationPlanView["items"] = [];
  let totalBytes = 0;

  for (const item of options.items) {
    const action = item.action ?? defaultAction;
    const category = item.category ?? categoryForPath(item.sourcePath);
    const targetPath = buildTargetPath(
      options.targetRoot,
      item.sourcePath,
      item.relativePath,
      category,
    );
    const itemId = createHash("sha256")
      .update(`${id}|${item.sourcePath}|${targetPath}`)
      .digest("hex")
      .slice(0, 24);
    insertItem.run(
      itemId,
      id,
      item.sourceFileId ?? null,
      item.sourcePath,
      targetPath,
      action,
    );
    viewItems.push({
      id: itemId,
      sourcePath: item.sourcePath,
      targetPath,
      action,
      status: "pending",
      category,
    });
    totalBytes += 0;
  }

  return {
    id,
    status: "draft",
    dryRun,
    createdAt,
    approvedAt: null,
    targetRoot: options.targetRoot,
    itemCount: viewItems.length,
    totalBytesEstimate: totalBytes,
    items: viewItems,
  };
}

export function loadOperationPlan(
  db: AppDatabase,
  planId: string,
): OperationPlanView | null {
  const plan = db
    .prepare(
      `SELECT id, status, created_at AS createdAt, approved_at AS approvedAt, dry_run AS dryRun, target_drive_id
       FROM operation_plans WHERE id = ?`,
    )
    .get(planId) as
    | {
        id: string;
        status: string;
        createdAt: string;
        approvedAt: string | null;
        dryRun: number;
      }
    | undefined;
  if (!plan) return null;

  const items = db
    .prepare(
      `SELECT id, source_path AS sourcePath, target_path AS targetPath, action, status
       FROM operation_items WHERE plan_id = ? ORDER BY source_path`,
    )
    .all(planId) as Array<{
    id: string;
    sourcePath: string;
    targetPath: string;
    action: string;
    status: string;
  }>;

  return {
    id: plan.id,
    status: plan.status,
    dryRun: !!plan.dryRun,
    createdAt: plan.createdAt,
    approvedAt: plan.approvedAt,
    targetRoot: path.dirname(items[0]?.targetPath || "") || "",
    itemCount: items.length,
    totalBytesEstimate: 0,
    items: items.map((it) => ({
      ...it,
      category: categoryForPath(it.sourcePath),
    })),
  };
}

export function approveOperationPlan(
  db: AppDatabase,
  planId: string,
  options?: { allowRealWrite?: boolean },
): void {
  if (options?.allowRealWrite) {
    db.prepare(
      `UPDATE operation_plans SET status = 'approved', approved_at = ?, dry_run = 0 WHERE id = ?`,
    ).run(new Date().toISOString(), planId);
  } else {
    db.prepare(
      `UPDATE operation_plans SET status = 'approved', approved_at = ? WHERE id = ?`,
    ).run(new Date().toISOString(), planId);
  }
}

/**
 * Onaylı planı çalıştırır. dryRun=true iken gerçek yazma yok.
 * Silme asla bu fonksiyonda yapılmaz.
 * Gerçek yazma: settings.dryRun=false VE plan.dry_run=0 VE (opsiyonel) hedef doğrulaması dışarıda.
 */
export async function executeOperationPlan(
  db: AppDatabase,
  planId: string,
  settings: AppSettings,
): Promise<{ results: TransferResult[]; dryRun: boolean }> {
  const plan = db
    .prepare(`SELECT status, dry_run AS dryRun FROM operation_plans WHERE id = ?`)
    .get(planId) as { status: string; dryRun: number } | undefined;
  if (!plan) throw new Error("Plan bulunamadı.");
  if (plan.status !== "approved" && plan.status !== "draft") {
    throw new Error(`Plan durumu uygun değil: ${plan.status}`);
  }

  // Plan dry_run=1 ise her zaman dry-run. Gerçek yazma yalnız plan dry_run=0 ve settings.dryRun=false.
  const effectiveDryRun = settings.dryRun || !!plan.dryRun;
  const effectiveSettings: AppSettings = {
    ...settings,
    dryRun: effectiveDryRun,
  };

  const items = db
    .prepare(
      `SELECT id, source_path AS sourcePath, target_path AS targetPath, action
       FROM operation_items WHERE plan_id = ?`,
    )
    .all(planId) as Array<{
    id: string;
    sourcePath: string;
    targetPath: string;
    action: string;
  }>;

  const results: TransferResult[] = [];
  const update = db.prepare(
    `UPDATE operation_items SET status = ?, error_message = ? WHERE id = ?`,
  );
  const history = db.prepare(
    `INSERT INTO operation_history (id, plan_id, item_id, event_type, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  db.prepare(`UPDATE operation_plans SET status = ? WHERE id = ?`).run(
    "running",
    planId,
  );

  for (const item of items) {
    if (item.action === "recycle_candidate" || item.action === "skip") {
      const status = item.action === "skip" ? "skipped" : "pending_review";
      update.run(status, null, item.id);
      results.push({
        item: {
          sourcePath: item.sourcePath,
          targetPath: item.targetPath,
          action: "skip",
        },
        status: "skipped",
        message:
          item.action === "recycle_candidate"
            ? "Geri dönüşüm adayı — silme yapılmadı, onay bekleniyor."
            : "Atlandı.",
      });
      continue;
    }

    const transferAction = item.action === "move" ? "move" : "copy";
    const result = await executeTransfer(
      {
        sourcePath: item.sourcePath,
        targetPath: item.targetPath,
        action: transferAction,
      },
      {
        settings: effectiveSettings,
        // Kalıcı kaynak silme yok; taşıma = kopya (+ isteğe bağlı recycle ayrı API)
        moveSourcePolicy: "keep",
      },
    );
    results.push(result);
    update.run(
      result.status,
      result.status === "error" ? result.message : null,
      item.id,
    );
    history.run(
      randomUUID(),
      planId,
      item.id,
      result.status,
      JSON.stringify(result),
      new Date().toISOString(),
    );
  }

  db.prepare(`UPDATE operation_plans SET status = ? WHERE id = ?`).run(
    "completed",
    planId,
  );
  return { results, dryRun: effectiveSettings.dryRun };
}

/** DB'deki indekslenmiş dosyalardan plan iskeleti. */
export function createPlanFromIndexedFiles(
  db: AppDatabase,
  options: {
    targetRoot: string;
    dryRun?: boolean;
    defaultAction?: PlanAction;
    driveId?: string;
  },
): OperationPlanView {
  const rows = (
    options.driveId
      ? db
          .prepare(
            `SELECT id, full_path AS fullPath, relative_path AS relativePath
             FROM files WHERE drive_id = ? ORDER BY full_path`,
          )
          .all(options.driveId)
      : db
          .prepare(
            `SELECT id, full_path AS fullPath, relative_path AS relativePath
             FROM files ORDER BY full_path`,
          )
          .all()
  ) as Array<{ id: string; fullPath: string; relativePath: string }>;

  return createOperationPlan(db, {
    targetRoot: options.targetRoot,
    dryRun: options.dryRun ?? true,
    defaultAction: options.defaultAction ?? "copy",
    items: rows.map((r) => ({
      sourcePath: r.fullPath,
      relativePath: r.relativePath,
      sourceFileId: r.id,
    })),
  });
}
