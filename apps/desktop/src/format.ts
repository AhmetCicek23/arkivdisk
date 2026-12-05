export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** i;
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("tr-TR");
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });
}

export function pathName(p?: string): string {
  if (!p) return "—";
  const parts = p.split(/[/\\]/);
  return parts[parts.length - 1] || p;
}

/** Sistem diski olma ihtimali yüksek yerel sürücü (düzenlemeye kapalı). */
export function isSystemDrive(d: DriveInfo): boolean {
  return !d.isRemovable && /^c/i.test(d.letter || d.rootPath || "");
}

export const ACTION_TR: Record<string, string> = {
  copy: "Kopyala",
  move: "Taşı",
  skip: "Atla",
  recycle_candidate: "Geri dönüşüm adayı",
};

export const ITEM_STATUS_TR: Record<string, string> = {
  pending: "Bekliyor",
  dry_run: "Denendi",
  copied: "Kopyalandı",
  moved: "Taşındı",
  skipped: "Atlandı",
  pending_review: "İnceleme bekliyor",
  error: "Hata",
};

export const EVENT_TR: Record<string, string> = {
  scan_started: "Tarama başladı",
  scan_done: "Tarama tamamlandı",
  plan_created: "Kopyalama planı oluşturuldu",
  plan_dry_run: "Plan denendi (dosyalara dokunulmadı)",
  plan_real_copy: "Plan uygulandı (kopyalandı)",
  recycle_preview: "Geri dönüşüm önizlendi",
  recycle_dry_run: "Geri dönüşüm denendi",
  recycle_moved: "Dosya geri dönüşüme alındı",
  recycle_restore_dry_run: "Geri yükleme denendi",
  recycle_restored: "Dosya geri yüklendi",
  versions_analyzed: "Dosya sürümleri analiz edildi",
  disk_organize_planned: "Disk düzenleme planı hazırlandı",
  disk_organize_applied: "Disk düzenlendi",
  disk_organize_undone: "Disk düzenlemesi geri alındı",
};

function num(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

/** Olay ayrıntısını tek satırlık sade Türkçe metne çevirir. */
export function describeEvent(
  type: string,
  d: Record<string, unknown> | null,
): string | null {
  if (!d) return null;
  switch (type) {
    case "scan_done":
      return `${formatNumber(num(d.filesSeen))} dosya tarandı, ${formatNumber(num(d.duplicateCount))} mükerrer grup bulundu.`;
    case "scan_started":
      return typeof d.rootPath === "string" ? `Konum: ${d.rootPath}` : null;
    case "plan_created":
      return `${formatNumber(num(d.itemCount))} öğe planlandı.`;
    case "versions_analyzed":
      return `${formatNumber(num(d.familyCount))} aile bulundu.`;
    case "disk_organize_planned":
      return `${formatNumber(num(d.moveCount))} dosyanın taşınması planlandı.`;
    case "disk_organize_applied":
      return `${formatNumber(num(d.moved))} dosya taşındı${num(d.failed) ? `, ${formatNumber(num(d.failed))} hata` : ""}${num(d.renamed) ? `, ${formatNumber(num(d.renamed))} dosyanın adı değişti` : ""}.`;
    case "disk_organize_undone":
      return `${formatNumber(num(d.restored))} dosya yerine konuldu${num(d.conflicts) ? `, ${formatNumber(num(d.conflicts))} çakışma` : ""}.`;
    default:
      return null;
  }
}
