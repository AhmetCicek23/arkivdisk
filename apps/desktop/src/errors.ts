/** Kullanıcıya gösterilecek hata: sade mesaj + katlanabilir teknik ayrıntı. */
export interface UserError {
  message: string;
  detail?: string;
}

export class AppError extends Error {
  detail?: string;
  constructor(message: string, detail?: string) {
    super(message);
    this.name = "AppError";
    this.detail = detail;
  }
}

const IPC_PREFIX = /^\s*Error invoking remote method '[^']*':\s*/i;
const ERROR_PREFIX = /^\s*[A-Za-z]*Error(?:\s*\[[A-Za-z0-9_]+\])?:\s*/;
const MAX_DETAIL = 2000;

function rawText(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** "Error invoking remote method…" ve "Error:" öneklerini ve stack satırlarını atar. */
export function cleanErrorMessage(raw: string): string {
  let s = raw.replace(IPC_PREFIX, "").trim();
  for (let i = 0; i < 3; i++) s = s.replace(ERROR_PREFIX, "");
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^at\s+/.test(l))
    .join(" ")
    .trim();
}

const TECHNICAL = /undefined|\bnull\b|TypeError|ReferenceError|SyntaxError|is not a function|is not defined|Unexpected token|Cannot read|Cannot set/i;

const KNOWN: Array<[RegExp, string]> = [
  [
    /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find module|core-dist yok/i,
    "Uygulamanın gerekli bir parçası yüklenemedi. Uygulamayı kapatıp yeniden açın; sorun sürerse yeniden kurun.",
  ],
  [
    /disk bağlı|not ready|ENXIO|ENODEV|ENOTCONN|device (is )?not (ready|connected)/i,
    "Disk bağlı görünmüyor. Diski takıp «Diskleri yenile» ile tekrar deneyin.",
  ],
  [
    /Zaten aktif tarama/i,
    "Zaten bir tarama sürüyor. Bitmesini bekleyin ya da iptal edin.",
  ],
  [
    /no such table|SQLITE|tarama yapılmadı|taranmam|no scan|indeks(lenmiş)? dosya yok/i,
    "Henüz tarama yapılmadı. Önce bir disk tarayın.",
  ],
  [
    /ENOENT|no such file or directory|ENOTDIR|cannot find the (file|path)/i,
    "Dosya ya da klasör bulunamadı. Taşınmış, silinmiş ya da disk çıkarılmış olabilir.",
  ],
  [
    /EACCES|EPERM|operation not permitted|permission denied|izin yok|erişim engellendi/i,
    "Bu konuma erişim izni yok. Dosya başka bir programda açık, disk salt okunur ya da klasör korumalı olabilir.",
  ],
  [
    /EBUSY|resource busy|used by another process/i,
    "Dosya başka bir program tarafından kullanılıyor. Programı kapatıp tekrar deneyin.",
  ],
  [/ENOSPC|no space left/i, "Diskte yeterli boş yer yok."],
  [/EROFS|read-only file system/i, "Disk salt okunur durumda; yazılamıyor."],
  [
    /\bEIO\b|input\/output error/i,
    "Diskten okuma/yazma hatası oluştu. Disk çıkarılmış ya da arızalı olabilir.",
  ],
];

export function toUserError(err: unknown): UserError {
  if (err instanceof AppError) {
    return { message: err.message, detail: err.detail };
  }
  const raw = rawText(err).trim();
  const cleaned = cleanErrorMessage(raw);
  const detail = raw.length > MAX_DETAIL ? `${raw.slice(0, MAX_DETAIL)}…` : raw;

  for (const [re, text] of KNOWN) {
    if (re.test(raw)) return { message: text, detail };
  }
  if (!cleaned || TECHNICAL.test(cleaned)) {
    return {
      message:
        "İşlem tamamlanamadı. Tekrar deneyin; sorun sürerse uygulamayı yeniden başlatın.",
      detail,
    };
  }
  // Zaten sade Türkçe mesajlar (ör. "Sistem diski düzenlenemez.") olduğu gibi gösterilir
  return { message: cleaned, detail: cleaned === raw ? undefined : detail };
}
