import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, rename, stat } from "node:fs/promises";
import path from "node:path";
import type { AppDatabase } from "./db/database.js";
import { readPhotoExif } from "./exif.js";
import { recordHistoryEvent } from "./history.js";
import { isAppManagedPath, isProtectedPath } from "./protected-paths.js";
import { isPathInside } from "./safe-paths.js";

/**
 * Tek disk / klasör düzenleme: dosyaları AYNI kök içinde türüne göre klasörlere TAŞIR.
 *
 * Güvence:
 *  - Önce plan (önizleme) üretilir; plan üretmek hiçbir dosyaya dokunmaz.
 *  - Uygulama için açık onay ifadesi gerekir.
 *  - Asla üzerine yazılmaz (isim çakışmasında "ad (2).ext"), asla silinmez.
 *  - Korumalı/sistem yolları, program klasörleri ve gizli/sistem dosyaları yerinde kalır.
 *  - Her taşıma operation_items içinde saklanır; plan geri alınabilir.
 */

export type OrganizeCategory =
  | "Fotoğraflar"
  | "Videolar"
  | "Belgeler"
  | "Müzik"
  | "Arşivler"
  | "Diğer";

export const ORGANIZE_CATEGORIES: readonly OrganizeCategory[] = [
  "Fotoğraflar",
  "Videolar",
  "Belgeler",
  "Müzik",
  "Arşivler",
  "Diğer",
];

export const DISK_ORGANIZE_CONFIRM_PHRASE = "DISKI_DUZENLE_ONAY";

export type PhotoSubfolderMode = "year-month" | "none";

export interface DiskOrganizePlanOptions {
  rootPath: string;
  /** Fotoğraflar için EXIF çekim tarihine göre Fotoğraflar/YYYY/AA (varsayılan) ya da düz klasör. */
  photoSubfolders?: PhotoSubfolderMode;
  /** Plana alınacak en fazla dosya (varsayılan 200 000). Aşılırsa plan "truncated" olur. */
  maxFiles?: number;
  onProgress?: (p: { phase: "scan" | "classify"; filesSeen: number }) => void;
}

export interface DiskOrganizePlanView {
  id: string;
  rootPath: string;
  createdAt: string;
  status: string;
  photoSubfolders: PhotoSubfolderMode;
  /** Taranan toplam dosya sayısı. */
  totalScanned: number;
  moveCount: number;
  totalBytes: number;
  /** Çakışma nedeniyle adı değişecek dosya sayısı. */
  renamedCount: number;
  /** Zaten kategori klasörlerinde olan (dokunulmayan) dosyalar. */
  alreadyOrganizedCount: number;
  /** Program/sistem/gizli olduğu için yerinde bırakılanlar. */
  keptInPlaceCount: number;
  /** Program klasörü sayıldığı için tamamen atlanan klasör sayısı. */
  skippedProgramFolders: number;
  /** Okunamayan klasör/dosya sayısı. */
  unreadableCount: number;
  truncated: boolean;
  categories: Array<{ category: OrganizeCategory; count: number; bytes: number }>;
  folders: Array<{
    folder: string;
    category: OrganizeCategory;
    count: number;
    bytes: number;
  }>;
  sample: Array<{
    sourceRelative: string;
    targetRelative: string;
    category: OrganizeCategory;
    sizeBytes: number;
    renamed: boolean;
  }>;
}

export interface DiskOrganizeResultView {
  planId: string;
  status: string;
  total: number;
  moved: number;
  skipped: number;
  failed: number;
  /** Çakışma nedeniyle adı değiştirilerek taşınanlar. */
  renamed: number;
  errors: Array<{ path: string; message: string }>;
  undoable: boolean;
}

export interface DiskOrganizeUndoView {
  planId: string;
  status: string;
  restored: number;
  /** Özgün yol dolu olduğu için geri konmayanlar (üzerine yazılmaz). */
  conflicts: number;
  /** Taşınan dosya artık bulunamadığı için atlananlar. */
  missing: number;
  failed: number;
  errors: Array<{ path: string; message: string }>;
}

export interface OrganizeRunOptions {
  /** Ek yazma güvenliği (ör. safe-paths / onaylı kök kontrolü). Hata fırlatırsa öğe atlanır. */
  assertWriteTarget?: (targetPath: string) => void;
  onProgress?: (p: { done: number; total: number; currentPath?: string }) => void;
  signal?: AbortSignal;
}

const PLAN_PLANNED = "organize_planned";
const PLAN_RUNNING = "organize_running";
const PLAN_DONE = "organize_done";
const PLAN_UNDONE = "organize_undone";

const PHOTO_EXT = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp", ".heic", ".heif",
  ".tif", ".tiff", ".raw", ".cr2", ".cr3", ".nef", ".arw", ".dng",
]);
const EXIF_EXT = new Set([".jpg", ".jpeg", ".tif", ".tiff", ".heic", ".heif", ".png"]);
const VIDEO_EXT = new Set([
  ".mp4", ".mkv", ".mov", ".avi", ".wmv", ".flv", ".webm", ".m4v", ".mpg", ".mpeg", ".3gp",
]);
const AUDIO_EXT = new Set([
  ".mp3", ".wav", ".flac", ".aac", ".ogg", ".m4a", ".wma", ".opus",
]);
const DOC_EXT = new Set([
  ".pdf", ".doc", ".docx", ".txt", ".md", ".rtf", ".odt", ".xls", ".xlsx",
  ".ods", ".csv", ".ppt", ".pptx", ".odp",
]);
const ARCHIVE_EXT = new Set([
  ".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".iso",
]);

/** Çalıştırılabilir/sistem dosyaları: yerinde kalır, taşınmaz. */
const KEEP_EXT = new Set([
  ".exe", ".dll", ".sys", ".msi", ".bat", ".cmd", ".com", ".scr", ".lnk",
  ".ini", ".inf", ".reg", ".ocx", ".drv", ".cpl",
]);
/** Bir klasörde bunlar varsa klasör bir "program klasörü" sayılır ve tamamen atlanır. */
const PROGRAM_MARKER_EXT = new Set([".exe", ".dll", ".msi", ".sys"]);
const KEEP_NAMES = new Set([
  "desktop.ini", "thumbs.db", "autorun.inf", ".ds_store", "ntuser.dat", "pagefile.sys",
]);
const SKIP_DIR_NAMES = new Set([
  "node_modules", ".git", ".svn", "system volume information",
  "$recycle.bin", "recovery", "windows", "program files",
  "program files (x86)", "programdata",
]);
const SYSTEM_TOP_DIRS = new Set([
  "windows", "program files", "program files (x86)", "programdata",
  "$recycle.bin", "system volume information", "recovery",
]);

const CATEGORY_KEYS = new Set(ORGANIZE_CATEGORIES.map((c) => c.toLowerCase()));

export function organizeCategoryForExtension(ext: string): OrganizeCategory {
  const e = ext.toLowerCase();
  if (PHOTO_EXT.has(e)) return "Fotoğraflar";
  if (VIDEO_EXT.has(e)) return "Videolar";
  if (AUDIO_EXT.has(e)) return "Müzik";
  if (DOC_EXT.has(e)) return "Belgeler";
  if (ARCHIVE_EXT.has(e)) return "Arşivler";
  return "Diğer";
}

/** Düzenlenebilir kök mü? Sistem diski kökü, Windows/Program Files vb. reddedilir. */
export function assertOrganizableRoot(rootPath: string): string {
  if (!rootPath || typeof rootPath !== "string") {
    throw new Error("Düzenlenecek disk seçilmedi.");
  }
  const resolved = path.resolve(rootPath);
  const parsed = path.parse(resolved);
  const rest = resolved
    .slice(parsed.root.length)
    .split(/[\\/]+/)
    .filter(Boolean);

  if (isProtectedPath(resolved)) {
    throw new Error(`Bu konum korumalı olduğu için düzenlenemez: ${resolved}`);
  }
  if (rest.length > 0 && SYSTEM_TOP_DIRS.has(rest[0]!.toLowerCase())) {
    throw new Error(`Sistem klasörleri düzenlenemez: ${resolved}`);
  }
  if (rest.length === 0) {
    const sys = process.env.SystemDrive;
    const isSystemRoot =
      process.platform === "win32"
        ? !!sys &&
          path.resolve(sys + path.sep).toLowerCase() === resolved.toLowerCase()
        : true; // "/" asla düzenlenmez
    if (isSystemRoot) {
      throw new Error("Sistem diski düzenlenemez. Harici/taşınabilir bir disk seçin.");
    }
  }
  return resolved;
}

async function assertRootIsDirectory(root: string): Promise<void> {
  try {
    const st = await stat(root);
    if (!st.isDirectory()) throw new Error("not-dir");
  } catch {
    throw new Error(`Disk bağlı değil ya da klasör bulunamadı: ${root}`);
  }
}

function lowerKey(p: string): string {
  return p.toLowerCase();
}

function splitName(name: string): { stem: string; ext: string } {
  const ext = path.extname(name);
  return { stem: ext ? name.slice(0, -ext.length) : name, ext };
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await lstat(p);
    return true;
  } catch {
    return false;
  }
}

/** Planda ya da diskte dolu olmayan ilk adı bulur: "ad.ext", "ad (2).ext", ... */
async function resolveFreeTarget(
  dir: string,
  name: string,
  isTaken: (candidate: string) => boolean,
): Promise<{ target: string; renamed: boolean }> {
  const { stem, ext } = splitName(name);
  for (let i = 1; i < 10000; i++) {
    const candidate = path.join(dir, i === 1 ? name : `${stem} (${i})${ext}`);
    if (!isTaken(candidate) && !(await pathExists(candidate))) {
      return { target: candidate, renamed: i > 1 };
    }
  }
  throw new Error(`Benzersiz ad üretilemedi: ${name}`);
}

async function readHead(file: string, bytes: number): Promise<Buffer> {
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

async function photoDateFolder(file: string): Promise<string | null> {
  try {
    const exif = await readPhotoExif(await readHead(file, 1024 * 1024));
    const y = exif.dateTakenYear;
    const m = exif.dateTakenMonth;
    const maxYear = new Date().getFullYear() + 1;
    if (!y || y < 1995 || y > maxYear) return null;
    if (m && m >= 1 && m <= 12) return `${y}/${String(m).padStart(2, "0")}`;
    return String(y);
  } catch {
    return null;
  }
}

interface Candidate {
  sourcePath: string;
  name: string;
  category: OrganizeCategory;
  subfolder: string | null;
  sizeBytes: number;
}

/**
 * Plan üretir ve operation_plans/operation_items'a yazar. Dosyalara DOKUNMAZ.
 */
export async function planDiskOrganize(
  db: AppDatabase,
  options: DiskOrganizePlanOptions,
): Promise<DiskOrganizePlanView> {
  const root = assertOrganizableRoot(options.rootPath);
  await assertRootIsDirectory(root);
  const photoMode: PhotoSubfolderMode = options.photoSubfolders ?? "year-month";
  const maxFiles = Math.max(1, options.maxFiles ?? 200_000);

  const candidates: Candidate[] = [];
  let totalScanned = 0;
  let alreadyOrganized = 0;
  let keptInPlace = 0;
  let programFolders = 0;
  let unreadable = 0;
  let truncated = false;

  const stack: Array<{ dir: string; organized: boolean }> = [
    { dir: root, organized: false },
  ];

  walk: while (stack.length > 0) {
    const { dir, organized } = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      unreadable += 1;
      continue;
    }

    if (
      !organized &&
      dir !== root &&
      entries.some(
        (e) =>
          e.isFile() && PROGRAM_MARKER_EXT.has(path.extname(e.name).toLowerCase()),
      )
    ) {
      programFolders += 1;
      continue;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (isProtectedPath(full) || isAppManagedPath(full)) continue;

      if (entry.isDirectory()) {
        const lname = entry.name.toLowerCase();
        if (
          SKIP_DIR_NAMES.has(lname) ||
          entry.name.startsWith(".") ||
          entry.name.startsWith("$")
        ) {
          continue;
        }
        stack.push({
          dir: full,
          organized: organized || (dir === root && CATEGORY_KEYS.has(lname)),
        });
        continue;
      }
      if (!entry.isFile()) continue;

      totalScanned += 1;
      if (totalScanned % 200 === 0) {
        options.onProgress?.({ phase: "scan", filesSeen: totalScanned });
      }
      if (organized) {
        alreadyOrganized += 1;
        continue;
      }

      const lname = entry.name.toLowerCase();
      const ext = path.extname(lname);
      if (KEEP_NAMES.has(lname) || lname.startsWith(".") || KEEP_EXT.has(ext)) {
        keptInPlace += 1;
        continue;
      }
      if (candidates.length >= maxFiles) {
        truncated = true;
        break walk;
      }

      let sizeBytes = 0;
      try {
        sizeBytes = (await stat(full)).size;
      } catch {
        unreadable += 1;
        continue;
      }

      const category = organizeCategoryForExtension(ext);
      let subfolder: string | null = null;
      if (
        category === "Fotoğraflar" &&
        photoMode === "year-month" &&
        EXIF_EXT.has(ext)
      ) {
        subfolder = await photoDateFolder(full);
        if (candidates.length % 50 === 0) {
          options.onProgress?.({ phase: "classify", filesSeen: totalScanned });
        }
      }
      candidates.push({ sourcePath: full, name: entry.name, category, subfolder, sizeBytes });
    }
  }
  options.onProgress?.({ phase: "classify", filesSeen: totalScanned });

  // Hedef yollar + çakışma çözümü (üzerine yazma yok)
  const planned = new Set<string>();
  const taken = (p: string) => planned.has(lowerKey(p));
  const items: Array<
    Candidate & { targetPath: string; renamed: boolean; folderRel: string }
  > = [];
  let renamedCount = 0;

  for (const c of candidates) {
    const folderRel = c.subfolder ? `${c.category}/${c.subfolder}` : c.category;
    const dir = path.join(root, ...folderRel.split("/"));
    // Aynı konumda zaten duruyorsa (ör. kökte kategori klasörü) dokunma
    if (lowerKey(path.dirname(c.sourcePath)) === lowerKey(dir)) {
      alreadyOrganized += 1;
      continue;
    }
    const { target, renamed } = await resolveFreeTarget(dir, c.name, taken);
    planned.add(lowerKey(target));
    if (renamed) renamedCount += 1;
    items.push({ ...c, targetPath: target, renamed, folderRel });
  }

  const planId = randomUUID();
  const createdAt = new Date().toISOString();

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO operation_plans (id, status, created_at, approved_at, dry_run, source_drive_ids, target_drive_id)
       VALUES (?, ?, ?, NULL, 1, '[]', NULL)`,
    ).run(planId, PLAN_PLANNED, createdAt);
    const insert = db.prepare(
      `INSERT INTO operation_items (id, plan_id, source_file_id, source_path, target_path, action, status, error_message)
       VALUES (?, ?, NULL, ?, ?, 'move', 'pending', NULL)`,
    );
    for (const it of items) {
      insert.run(randomUUID(), planId, it.sourcePath, it.targetPath);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const catMap = new Map<OrganizeCategory, { count: number; bytes: number }>();
  const folderMap = new Map<
    string,
    { category: OrganizeCategory; count: number; bytes: number }
  >();
  let totalBytes = 0;
  for (const it of items) {
    totalBytes += it.sizeBytes;
    const c = catMap.get(it.category) ?? { count: 0, bytes: 0 };
    c.count += 1;
    c.bytes += it.sizeBytes;
    catMap.set(it.category, c);
    const f = folderMap.get(it.folderRel) ?? {
      category: it.category,
      count: 0,
      bytes: 0,
    };
    f.count += 1;
    f.bytes += it.sizeBytes;
    folderMap.set(it.folderRel, f);
  }

  const view: DiskOrganizePlanView = {
    id: planId,
    rootPath: root,
    createdAt,
    status: PLAN_PLANNED,
    photoSubfolders: photoMode,
    totalScanned,
    moveCount: items.length,
    totalBytes,
    renamedCount,
    alreadyOrganizedCount: alreadyOrganized,
    keptInPlaceCount: keptInPlace,
    skippedProgramFolders: programFolders,
    unreadableCount: unreadable,
    truncated,
    categories: ORGANIZE_CATEGORIES.filter((c) => catMap.has(c)).map((c) => ({
      category: c,
      ...catMap.get(c)!,
    })),
    folders: [...folderMap.entries()]
      .map(([folder, v]) => ({ folder, ...v }))
      .sort((a, b) => a.folder.localeCompare(b.folder, "tr"))
      .slice(0, 300),
    sample: items.slice(0, 300).map((it) => ({
      sourceRelative: path.relative(root, it.sourcePath),
      targetRelative: path.relative(root, it.targetPath),
      category: it.category,
      sizeBytes: it.sizeBytes,
      renamed: it.renamed,
    })),
  };

  recordHistoryEvent(db, {
    eventType: "disk_organize_planned",
    planId,
    detail: {
      rootPath: root,
      moveCount: view.moveCount,
      totalBytes,
      photoSubfolders: photoMode,
    },
  });
  return view;
}

function loadOrganizePlanRoot(db: AppDatabase, planId: string): string {
  const plan = db
    .prepare(`SELECT status FROM operation_plans WHERE id = ?`)
    .get(planId) as { status: string } | undefined;
  if (!plan || !plan.status.startsWith("organize_")) {
    throw new Error("Düzenleme planı bulunamadı. Önce planı yeniden oluşturun.");
  }
  const ev = db
    .prepare(
      `SELECT detail_json AS detailJson FROM operation_history
       WHERE plan_id = ? AND event_type = 'disk_organize_planned'
       ORDER BY created_at ASC LIMIT 1`,
    )
    .get(planId) as { detailJson: string | null } | undefined;
  let rootPath: string | undefined;
  try {
    rootPath = (JSON.parse(ev?.detailJson ?? "{}") as { rootPath?: string }).rootPath;
  } catch {
    rootPath = undefined;
  }
  if (!rootPath) throw new Error("Plan kaydı eksik; yeniden plan oluşturun.");
  return rootPath;
}

function planStatus(db: AppDatabase, planId: string): string {
  const row = db
    .prepare(`SELECT status FROM operation_plans WHERE id = ?`)
    .get(planId) as { status: string } | undefined;
  return row?.status ?? "";
}

interface ItemRow {
  id: string;
  sourcePath: string;
  targetPath: string;
}

/**
 * Onaylanan planı uygular: dosyaları aynı disk içinde taşır (rename).
 * Üzerine yazmaz, silmez. confirmPhrase = DISK_ORGANIZE_CONFIRM_PHRASE zorunlu.
 */
export async function applyDiskOrganize(
  db: AppDatabase,
  planId: string,
  options: OrganizeRunOptions & { confirmPhrase?: string },
): Promise<DiskOrganizeResultView> {
  if (options.confirmPhrase !== DISK_ORGANIZE_CONFIRM_PHRASE) {
    throw new Error("Onay verilmeden dosyalar taşınmaz.");
  }
  const root = loadOrganizePlanRoot(db, planId);
  const status = planStatus(db, planId);
  if (status === PLAN_RUNNING) throw new Error("Bu düzenleme zaten çalışıyor.");
  if (status !== PLAN_PLANNED) {
    throw new Error("Bu plan daha önce uygulandı. Yeni bir plan oluşturun.");
  }
  assertOrganizableRoot(root);
  await assertRootIsDirectory(root);

  // Eşzamanlı ikinci çağrıyı engellemek için await'ten ÖNCE durum değiştir
  db.prepare(
    `UPDATE operation_plans SET status = ?, approved_at = ?, dry_run = 0 WHERE id = ?`,
  ).run(PLAN_RUNNING, new Date().toISOString(), planId);

  const items = db
    .prepare(
      `SELECT id, source_path AS sourcePath, target_path AS targetPath
       FROM operation_items WHERE plan_id = ? AND status = 'pending' ORDER BY source_path`,
    )
    .all(planId) as unknown as ItemRow[];

  const setStatus = db.prepare(
    `UPDATE operation_items SET status = ?, target_path = ?, error_message = ? WHERE id = ?`,
  );

  let moved = 0;
  let skipped = 0;
  let failed = 0;
  let renamedCount = 0;
  const errors: Array<{ path: string; message: string }> = [];
  const total = items.length;
  const fail = (it: ItemRow, message: string) => {
    failed += 1;
    if (errors.length < 50) errors.push({ path: it.sourcePath, message });
    setStatus.run("error", it.targetPath, message, it.id);
  };

  let done = 0;
  for (const it of items) {
    if (options.signal?.aborted) break;
    done += 1;
    if (done % 25 === 0 || done === total) {
      options.onProgress?.({ done, total, currentPath: it.sourcePath });
    }

    if (
      !isPathInside(root, it.sourcePath) ||
      !isPathInside(root, it.targetPath) ||
      isProtectedPath(it.sourcePath) ||
      isProtectedPath(it.targetPath)
    ) {
      fail(it, "Güvenlik: yol disk dışında ya da korumalı.");
      continue;
    }
    try {
      options.assertWriteTarget?.(it.targetPath);
    } catch (err) {
      fail(it, err instanceof Error ? err.message : String(err));
      continue;
    }

    try {
      const st = await lstat(it.sourcePath).catch(() => null);
      if (!st || !st.isFile()) {
        skipped += 1;
        setStatus.run("skipped", it.targetPath, "Kaynak dosya bulunamadı.", it.id);
        continue;
      }
      const dir = path.dirname(it.targetPath);
      await mkdir(dir, { recursive: true });

      let target = it.targetPath;
      if (await pathExists(target)) {
        // Plan sonrası çakışma çıktı: üzerine yazma, yeni ad bul
        target = (await resolveFreeTarget(dir, path.basename(target), () => false))
          .target;
        renamedCount += 1;
        options.assertWriteTarget?.(target);
      }
      await rename(it.sourcePath, target);
      moved += 1;
      setStatus.run("moved", target, null, it.id);
    } catch (err) {
      fail(it, err instanceof Error ? err.message : String(err));
    }
  }

  const aborted = !!options.signal?.aborted;
  const finalStatus = PLAN_DONE;
  db.prepare(`UPDATE operation_plans SET status = ? WHERE id = ?`).run(
    finalStatus,
    planId,
  );
  recordHistoryEvent(db, {
    eventType: "disk_organize_applied",
    planId,
    detail: { rootPath: root, total, moved, skipped, failed, renamed: renamedCount, aborted },
  });

  return {
    planId,
    status: finalStatus,
    total,
    moved,
    skipped,
    failed,
    renamed: renamedCount,
    errors,
    undoable: moved > 0,
  };
}

/**
 * Uygulanmış düzenlemeyi geri alır: taşınan dosyaları özgün yerine döndürür.
 * Özgün yol doluysa üzerine yazmaz, çakışma olarak raporlar.
 */
export async function undoDiskOrganize(
  db: AppDatabase,
  planId: string,
  options: OrganizeRunOptions = {},
): Promise<DiskOrganizeUndoView> {
  const root = loadOrganizePlanRoot(db, planId);
  const status = planStatus(db, planId);
  if (status === PLAN_PLANNED) throw new Error("Bu plan henüz uygulanmadı.");
  if (status === PLAN_UNDONE) throw new Error("Bu düzenleme zaten geri alındı.");
  await assertRootIsDirectory(root);

  const items = db
    .prepare(
      `SELECT id, source_path AS sourcePath, target_path AS targetPath
       FROM operation_items WHERE plan_id = ? AND status = 'moved' ORDER BY target_path`,
    )
    .all(planId) as unknown as ItemRow[];
  if (items.length === 0) throw new Error("Geri alınacak taşıma yok.");

  const setStatus = db.prepare(
    `UPDATE operation_items SET status = ?, error_message = ? WHERE id = ?`,
  );
  let restored = 0;
  let conflicts = 0;
  let missing = 0;
  let failed = 0;
  const errors: Array<{ path: string; message: string }> = [];

  let done = 0;
  for (const it of items) {
    if (options.signal?.aborted) break;
    done += 1;
    if (done % 25 === 0 || done === items.length) {
      options.onProgress?.({ done, total: items.length, currentPath: it.targetPath });
    }
    try {
      if (!isPathInside(root, it.sourcePath) || !isPathInside(root, it.targetPath)) {
        throw new Error("Güvenlik: yol disk dışında.");
      }
      options.assertWriteTarget?.(it.sourcePath);
      if (!(await pathExists(it.targetPath))) {
        missing += 1;
        setStatus.run("missing", "Taşınan dosya artık yerinde değil.", it.id);
        continue;
      }
      if (await pathExists(it.sourcePath)) {
        conflicts += 1;
        if (errors.length < 50) {
          errors.push({
            path: it.sourcePath,
            message: "Özgün konumda aynı adlı bir dosya var; üzerine yazılmadı.",
          });
        }
        continue;
      }
      await mkdir(path.dirname(it.sourcePath), { recursive: true });
      await rename(it.targetPath, it.sourcePath);
      restored += 1;
      setStatus.run("undone", null, it.id);
    } catch (err) {
      failed += 1;
      if (errors.length < 50) {
        errors.push({
          path: it.targetPath,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const remaining = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM operation_items WHERE plan_id = ? AND status = 'moved'`,
      )
      .get(planId) as { n: number }
  ).n;
  const finalStatus = remaining === 0 ? PLAN_UNDONE : PLAN_DONE;
  db.prepare(`UPDATE operation_plans SET status = ? WHERE id = ?`).run(
    finalStatus,
    planId,
  );
  recordHistoryEvent(db, {
    eventType: "disk_organize_undone",
    planId,
    detail: { rootPath: root, restored, conflicts, missing, failed },
  });

  return { planId, status: finalStatus, restored, conflicts, missing, failed, errors };
}
