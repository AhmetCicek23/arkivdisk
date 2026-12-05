import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { isAppManagedPath, shouldSkipByDefault } from "./protected-paths.js";

export type ScanStatus = "pending" | "running" | "paused" | "completed" | "error" | "cancelled";

export interface ScannedFile {
  fullPath: string;
  relativePath: string;
  name: string;
  extension: string;
  sizeBytes: number;
  createdAt?: string;
  modifiedAt?: string;
  isHidden: boolean;
  isSystem: boolean;
}

export interface ScanProgress {
  status: ScanStatus;
  filesSeen: number;
  bytesSeen: number;
  currentPath?: string;
  errors: { path: string; message: string }[];
}

export interface ScanOptions {
  rootPath: string;
  protectSystemFolders?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
  /** true iken alt dizinlere girmez (smoke test). */
  maxDepth?: number;
}

/**
 * Akışlı dizin tarama — tüm listeyi tek seferde RAM'e yığmaz;
 * dosyaları batch callback ile üretir.
 */
export async function* walkFiles(
  options: ScanOptions,
): AsyncGenerator<ScannedFile, ScanProgress> {
  const protect = options.protectSystemFolders ?? true;
  const progress: ScanProgress = {
    status: "running",
    filesSeen: 0,
    bytesSeen: 0,
    errors: [],
  };

  const stack: { dir: string; depth: number }[] = [
    { dir: options.rootPath, depth: 0 },
  ];

  while (stack.length > 0) {
    if (options.signal?.aborted) {
      progress.status = "cancelled";
      options.onProgress?.(progress);
      return progress;
    }

    const { dir, depth } = stack.pop()!;
    progress.currentPath = dir;
    options.onProgress?.(progress);

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      progress.errors.push({
        path: dir,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (shouldSkipByDefault(fullPath, protect) || isAppManagedPath(fullPath)) continue;

      if (entry.isDirectory()) {
        if (options.maxDepth === undefined || depth < options.maxDepth) {
          stack.push({ dir: fullPath, depth: depth + 1 });
        }
        continue;
      }

      if (!entry.isFile()) continue;

      try {
        const st = await stat(fullPath);
        const relativePath = path.relative(options.rootPath, fullPath);
        const scanned: ScannedFile = {
          fullPath,
          relativePath,
          name: entry.name,
          extension: path.extname(entry.name).toLowerCase(),
          sizeBytes: st.size,
          createdAt: st.birthtime?.toISOString?.(),
          modifiedAt: st.mtime?.toISOString?.(),
          isHidden: false,
          isSystem: false,
        };
        progress.filesSeen += 1;
        progress.bytesSeen += st.size;
        options.onProgress?.(progress);
        yield scanned;
      } catch (err) {
        progress.errors.push({
          path: fullPath,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  progress.status = "completed";
  options.onProgress?.(progress);
  return progress;
}

export async function collectFiles(options: ScanOptions): Promise<{
  files: ScannedFile[];
  progress: ScanProgress;
}> {
  const files: ScannedFile[] = [];
  const iterator = walkFiles(options);
  let next = await iterator.next();
  while (!next.done) {
    files.push(next.value);
    next = await iterator.next();
  }
  return { files, progress: next.value };
}
