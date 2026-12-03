import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import type { AppDatabase } from "./db/database.js";
import { sha256File } from "./hash.js";
import { walkFiles, type ScanProgress, type ScanStatus } from "./scan.js";
import { findExactDuplicates, type DuplicateGroup } from "./duplicates.js";

export interface ScanSessionOptions {
  db: AppDatabase;
  rootPath: string;
  driveId?: string;
  label?: string;
  protectSystemFolders?: boolean;
  computeHash?: boolean;
  onProgress?: (progress: ScanSessionProgress) => void;
}

export interface ScanSessionProgress extends ScanProgress {
  sessionId: string;
  hashed: number;
  phase: "walk" | "hash" | "index" | "done";
}

export interface ScanSessionResult {
  sessionId: string;
  driveId: string;
  progress: ScanSessionProgress;
  duplicateGroups: DuplicateGroup[];
}

type ControlState = "running" | "paused" | "cancel_requested";

function fileIdFor(driveId: string, fullPath: string): string {
  return createHash("sha256").update(`${driveId}|${fullPath}`).digest("hex").slice(0, 24);
}

/**
 * Akışlı tarama → SQLite indeks → SHA-256 → mükerrer grupları.
 * pause / cancel / resume destekler. Silme yok.
 */
export class ScanSession {
  readonly sessionId = randomUUID();
  private control: ControlState = "running";
  private resumeWaiters: Array<() => void> = [];
  private readonly opts: ScanSessionOptions;
  private abort = new AbortController();

  constructor(opts: ScanSessionOptions) {
    this.opts = opts;
  }

  pause(): void {
    if (this.control === "running") this.control = "paused";
  }

  resume(): void {
    if (this.control !== "paused") return;
    this.control = "running";
    const waiters = this.resumeWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  cancel(): void {
    this.control = "cancel_requested";
    this.abort.abort();
    const waiters = this.resumeWaiters.splice(0);
    for (const resolve of waiters) resolve();
  }

  get status(): ScanStatus {
    if (this.control === "paused") return "paused";
    if (this.control === "cancel_requested") return "cancelled";
    return "running";
  }

  private async waitIfPaused(): Promise<void> {
    while (this.control === "paused") {
      await new Promise<void>((resolve) => this.resumeWaiters.push(resolve));
    }
  }

  async run(): Promise<ScanSessionResult> {
    const { db, rootPath } = this.opts;
    const computeHash = this.opts.computeHash ?? true;
    const driveId = this.opts.driveId ?? `fixture-${createHash("sha256").update(rootPath).digest("hex").slice(0, 12)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT OR REPLACE INTO drives (id, volume_serial, label, letter, root_path, file_system, total_bytes, free_bytes, last_seen_at, is_removable, role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      driveId,
      "fixture",
      this.opts.label ?? path.basename(rootPath),
      "",
      rootPath,
      "TEST",
      0,
      0,
      now,
      0,
      "source",
    );

    db.prepare(
      `INSERT INTO scan_sessions (id, drive_id, status, started_at, progress_pct, files_seen)
       VALUES (?, ?, ?, ?, 0, 0)`,
    ).run(this.sessionId, driveId, "running", now);

    const progress: ScanSessionProgress = {
      sessionId: this.sessionId,
      status: "running",
      filesSeen: 0,
      bytesSeen: 0,
      hashed: 0,
      errors: [],
      phase: "walk",
    };

    const emit = () => {
      progress.status =
        this.control === "paused"
          ? "paused"
          : this.control === "cancel_requested"
            ? "cancelled"
            : progress.status;
      this.opts.onProgress?.(progress);
      db.prepare(
        `UPDATE scan_sessions SET status = ?, files_seen = ?, progress_pct = ? WHERE id = ?`,
      ).run(progress.status, progress.filesSeen, Math.min(99, progress.filesSeen), this.sessionId);
    };

    const upsertFile = db.prepare(
      `INSERT INTO files (
         id, drive_id, relative_path, full_path, name, extension, size_bytes,
         created_at, modified_at, detected_type, is_hidden, is_system, is_unreadable, scan_status, category
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL)
       ON CONFLICT(drive_id, full_path) DO UPDATE SET
         size_bytes = excluded.size_bytes,
         modified_at = excluded.modified_at,
         scan_status = excluded.scan_status`,
    );

    const upsertHash = db.prepare(
      `INSERT INTO file_hashes (file_id, algorithm, value, computed_at)
       VALUES (?, 'sha256', ?, ?)
       ON CONFLICT(file_id, algorithm) DO UPDATE SET value = excluded.value, computed_at = excluded.computed_at`,
    );

    const hashCandidates: { id: string; path: string; size: number; hash?: string }[] = [];

    try {
      progress.phase = "walk";
      for await (const file of walkFiles({
        rootPath,
        protectSystemFolders: this.opts.protectSystemFolders ?? true,
        signal: this.abort.signal,
      })) {
        await this.waitIfPaused();
        if (this.control === "cancel_requested") break;

        progress.phase = "index";
        progress.currentPath = file.fullPath;
        progress.filesSeen += 1;
        progress.bytesSeen += file.sizeBytes;

        const id = fileIdFor(driveId, file.fullPath);
        upsertFile.run(
          id,
          driveId,
          file.relativePath,
          file.fullPath,
          file.name,
          file.extension,
          file.sizeBytes,
          file.createdAt ?? null,
          file.modifiedAt ?? null,
          file.extension || "unknown",
          file.isHidden ? 1 : 0,
          file.isSystem ? 1 : 0,
          "indexed",
        );

        let hash: string | undefined;
        if (computeHash) {
          progress.phase = "hash";
          try {
            hash = await sha256File(file.fullPath, { signal: this.abort.signal });
            upsertHash.run(id, hash, new Date().toISOString());
            progress.hashed += 1;
          } catch (err) {
            if (this.abort.signal.aborted) break;
            progress.errors.push({
              path: file.fullPath,
              message: err instanceof Error ? err.message : String(err),
            });
            db.prepare(`UPDATE files SET is_unreadable = 1, scan_status = ? WHERE id = ?`).run(
              "hash_error",
              id,
            );
          }
        }

        hashCandidates.push({
          id,
          path: file.fullPath,
          size: file.sizeBytes,
          hash,
        });
        emit();
      }

      if (this.control === "cancel_requested" || this.abort.signal.aborted) {
        progress.status = "cancelled";
        progress.phase = "done";
        db.prepare(
          `UPDATE scan_sessions SET status = ?, finished_at = ?, progress_pct = ? WHERE id = ?`,
        ).run("cancelled", new Date().toISOString(), progress.filesSeen, this.sessionId);
        emit();
        return {
          sessionId: this.sessionId,
          driveId,
          progress,
          duplicateGroups: [],
        };
      }

      const duplicateGroups = findExactDuplicates(
        hashCandidates.filter((c) => c.hash),
      );
      persistDuplicateGroups(db, duplicateGroups);

      progress.status = "completed";
      progress.phase = "done";
      db.prepare(
        `UPDATE scan_sessions SET status = ?, finished_at = ?, progress_pct = 100, files_seen = ? WHERE id = ?`,
      ).run("completed", new Date().toISOString(), progress.filesSeen, this.sessionId);
      emit();

      return { sessionId: this.sessionId, driveId, progress, duplicateGroups };
    } catch (err) {
      progress.status = "error";
      progress.phase = "done";
      const message = err instanceof Error ? err.message : String(err);
      progress.errors.push({ path: rootPath, message });
      db.prepare(
        `UPDATE scan_sessions SET status = ?, finished_at = ?, error_summary = ? WHERE id = ?`,
      ).run("error", new Date().toISOString(), message, this.sessionId);
      emit();
      throw err;
    }
  }
}

function persistDuplicateGroups(db: AppDatabase, groups: DuplicateGroup[]): void {
  db.prepare(`DELETE FROM duplicate_members`).run();
  db.prepare(`DELETE FROM duplicate_groups`).run();

  const insertGroup = db.prepare(
    `INSERT INTO duplicate_groups (id, size_bytes, hash_algorithm, hash_value, member_count, reclaimable_bytes)
     VALUES (?, ?, 'sha256', ?, ?, ?)`,
  );
  const insertMember = db.prepare(
    `INSERT INTO duplicate_members (group_id, file_id) VALUES (?, ?)`,
  );

  for (const group of groups) {
    const id = createHash("sha256").update(group.hash).digest("hex").slice(0, 16);
    insertGroup.run(
      id,
      group.size,
      group.hash,
      group.members.length,
      group.reclaimableBytes,
    );
    for (const member of group.members) {
      insertMember.run(id, member.id);
    }
  }
}

export function listDuplicateGroupsFromDb(db: AppDatabase): Array<{
  id: string;
  sizeBytes: number;
  hash: string;
  memberCount: number;
  reclaimableBytes: number;
  members: Array<{ fileId: string; fullPath: string; name: string; sizeBytes: number }>;
}> {
  const groups = db
    .prepare(
      `SELECT id, size_bytes AS sizeBytes, hash_value AS hash, member_count AS memberCount, reclaimable_bytes AS reclaimableBytes
       FROM duplicate_groups ORDER BY reclaimable_bytes DESC`,
    )
    .all() as Array<{
    id: string;
    sizeBytes: number;
    hash: string;
    memberCount: number;
    reclaimableBytes: number;
  }>;

  const memberStmt = db.prepare(
    `SELECT f.id AS fileId, f.full_path AS fullPath, f.name AS name, f.size_bytes AS sizeBytes
     FROM duplicate_members dm
     JOIN files f ON f.id = dm.file_id
     WHERE dm.group_id = ?`,
  );

  return groups.map((g) => ({
    ...g,
    members: memberStmt.all(g.id) as Array<{
      fileId: string;
      fullPath: string;
      name: string;
      sizeBytes: number;
    }>,
  }));
}

/** Aktif oturum kaydı — Electron main sürecinde tutulur. */
export class ScanSessionRegistry {
  private current: ScanSession | null = null;

  get active(): ScanSession | null {
    return this.current;
  }

  async start(opts: ScanSessionOptions): Promise<ScanSessionResult> {
    if (this.current && this.current.status === "running") {
      throw new Error("Zaten çalışan bir tarama var. Önce duraklatın veya iptal edin.");
    }
    const session = new ScanSession(opts);
    this.current = session;
    try {
      return await session.run();
    } finally {
      if (this.current === session) this.current = null;
    }
  }

  pause(): boolean {
    if (!this.current) return false;
    this.current.pause();
    return true;
  }

  resume(): boolean {
    if (!this.current) return false;
    this.current.resume();
    return true;
  }

  cancel(): boolean {
    if (!this.current) return false;
    this.current.cancel();
    return true;
  }
}
