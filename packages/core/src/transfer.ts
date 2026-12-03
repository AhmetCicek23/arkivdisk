import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { AppSettings } from "./settings.js";
import type { AppDatabase } from "./db/database.js";
import { moveToRecycle } from "./recycle.js";

export type TransferAction = "copy" | "move" | "skip";

export interface TransferItem {
  sourcePath: string;
  targetPath: string;
  action: TransferAction;
}

export interface TransferResult {
  item: TransferItem;
  status: "dry_run" | "copied" | "moved" | "skipped" | "error";
  message: string;
}

export interface TransferOptions {
  settings: AppSettings;
  /** move sonrası kaynak: asla kalıcı silme; recycle veya bırak */
  moveSourcePolicy?: "keep" | "recycle_preview" | "recycle";
  db?: AppDatabase;
  recycleRoot?: string;
}

/**
 * Güvenli transfer: varsayılan dry-run.
 * move = kopyala (+ isteğe bağlı geri dönüşüm önizlemesi). Kalıcı kaynak silme YOK.
 */
export async function executeTransfer(
  item: TransferItem,
  settingsOrOptions: AppSettings | TransferOptions,
): Promise<TransferResult> {
  const options: TransferOptions =
    "settings" in settingsOrOptions
      ? settingsOrOptions
      : { settings: settingsOrOptions };
  const settings = options.settings;
  const movePolicy = options.moveSourcePolicy ?? "keep";

  if (item.action === "skip") {
    return { item, status: "skipped", message: "Kullanıcı atladı." };
  }

  if (settings.dryRun) {
    return {
      item,
      status: "dry_run",
      message: `Dry-run: ${item.action} ${item.sourcePath} → ${item.targetPath}${
        item.action === "move"
          ? ` (kaynak: ${movePolicy}; kalıcı silme yok)`
          : ""
      }`,
    };
  }

  try {
    await mkdir(path.dirname(item.targetPath), { recursive: true });
    await copyFile(item.sourcePath, item.targetPath);

    if (item.action === "move") {
      if (movePolicy === "keep") {
        return {
          item,
          status: "copied",
          message:
            "Taşıma: hedefe kopyalandı; kaynak bilerek bırakıldı (kalıcı silme kapalı).",
        };
      }

      if (!options.db || !options.recycleRoot) {
        return {
          item,
          status: "copied",
          message:
            "Taşıma: kopyalandı; geri dönüşüm için db/recycleRoot yok — kaynak duruyor.",
        };
      }

      const recycle = await moveToRecycle(options.db, {
        sourcePath: item.sourcePath,
        recycleRoot: options.recycleRoot,
        settings:
          movePolicy === "recycle_preview"
            ? { ...settings, dryRun: true }
            : settings,
        recordPreview: true,
      });

      return {
        item,
        status: recycle.dryRun ? "copied" : "moved",
        message: `Taşıma: kopyalandı. ${recycle.message}`,
      };
    }

    return { item, status: "copied", message: "Kopyalandı." };
  } catch (err) {
    return {
      item,
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
