import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { AppSettings } from "./settings.js";
import { assertDestructiveAllowed } from "./settings.js";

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

/**
 * Güvenli transfer: varsayılan dry-run.
 * move = kopyala + doğrula + (ayrı onaylı) sil — silme bu MVP'de uygulanmaz.
 */
export async function executeTransfer(
  item: TransferItem,
  settings: AppSettings,
): Promise<TransferResult> {
  if (item.action === "skip") {
    return { item, status: "skipped", message: "Kullanıcı atladı." };
  }

  if (settings.dryRun) {
    return {
      item,
      status: "dry_run",
      message: `Dry-run: ${item.action} ${item.sourcePath} → ${item.targetPath}`,
    };
  }

  if (item.action === "move") {
    assertDestructiveAllowed(settings, "taşıma-kaynak-silme");
  }

  try {
    await mkdir(path.dirname(item.targetPath), { recursive: true });
    await copyFile(item.sourcePath, item.targetPath);
    if (item.action === "move") {
      return {
        item,
        status: "copied",
        message:
          "Hedefe kopyalandı; kaynak silme ayrı onay ve doğrulama sonrası yapılır (henüz otomatik değil).",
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
