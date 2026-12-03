/**
 * Bağlantı kesilme güvenli durdurma — durum modeli (karar #5).
 * Gerçek disk I/O yok; yalnız seçili kaynak/hedefin hâlâ listede olup olmadığını değerlendirir.
 */

export type DiskLinkStatus =
  | "ok"
  | "source_missing"
  | "target_missing"
  | "paused_safe"
  | "awaiting_reconnect";

export interface DriveRef {
  id: string;
  rootPath: string;
  letter?: string;
  role?: "source" | "target" | "none";
}

export interface DiskLinkState {
  status: DiskLinkStatus;
  missing: DriveRef[];
  presentSourceIds: string[];
  presentTargetId: string | null;
  canResume: boolean;
  message: string;
  /** UI ipucu */
  uiHint: string;
}

function normalizeRoot(p: string): string {
  return p.replace(/\//g, "\\").replace(/\\+$/, "").toUpperCase();
}

/**
 * Seçili kaynak/hedefleri mevcut disk listesiyle karşılaştırır.
 * `wasPausedForDisconnect` true ise eksik giderildiğinde awaiting_reconnect döner.
 */
export function evaluateDiskLinks(options: {
  sources: DriveRef[];
  target: DriveRef | null;
  presentDrives: DriveRef[];
  wasPausedForDisconnect?: boolean;
}): DiskLinkState {
  const presentRoots = new Set(
    options.presentDrives.map((d) => normalizeRoot(d.rootPath)),
  );
  const presentIds = new Set(options.presentDrives.map((d) => d.id));

  const isPresent = (ref: DriveRef) =>
    presentIds.has(ref.id) || presentRoots.has(normalizeRoot(ref.rootPath));

  const missingSources = options.sources.filter((s) => !isPresent(s));
  const targetMissing =
    options.target != null && !isPresent(options.target) ? [options.target] : [];
  const missing = [...missingSources, ...targetMissing];

  const presentSourceIds = options.sources.filter(isPresent).map((s) => s.id);
  const presentTargetId =
    options.target && isPresent(options.target) ? options.target.id : null;

  if (missing.length === 0) {
    if (options.wasPausedForDisconnect) {
      return {
        status: "awaiting_reconnect",
        missing: [],
        presentSourceIds,
        presentTargetId,
        canResume: true,
        message: "Eksik disk(ler) yeniden göründü. Güvenli devam mümkün.",
        uiHint: "Bağlantı geri geldi — işlemleri ‘Devam’ ile sürdürebilirsiniz.",
      };
    }
    return {
      status: "ok",
      missing: [],
      presentSourceIds,
      presentTargetId,
      canResume: false,
      message: "Seçili kaynak/hedef diskler bağlı.",
      uiHint: "Bağlantı sağlıklı.",
    };
  }

  const sourceGone = missingSources.length > 0;
  const status: DiskLinkStatus = options.wasPausedForDisconnect
    ? "paused_safe"
    : sourceGone
      ? "source_missing"
      : "target_missing";

  const labels = missing
    .map((m) => m.letter || m.rootPath)
    .join(", ");

  return {
    status: status === "source_missing" || status === "target_missing"
      ? options.wasPausedForDisconnect
        ? "paused_safe"
        : status
      : status,
    missing,
    presentSourceIds,
    presentTargetId,
    canResume: false,
    message: `Disk bağlantısı kesildi veya görünmüyor: ${labels}. İşlemler güvenli durdurulmalı.`,
    uiHint:
      "Güvenli durdurma: yazma yok. Disk yeniden bağlanınca devam edilebilir (iskelet).",
  };
}

export function shouldSafePause(state: DiskLinkState): boolean {
  return (
    state.status === "source_missing" ||
    state.status === "target_missing" ||
    state.status === "paused_safe"
  );
}
