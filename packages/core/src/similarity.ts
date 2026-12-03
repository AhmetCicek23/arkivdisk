import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AppDatabase } from "./db/database.js";
import {
  dHash64,
  dHashHex,
  grayFromBmp24,
  groupSimilarByDHash,
  type SimilarityGroup,
} from "./phash.js";

const IMAGE_EXT = new Set([".bmp", ".BMP"]);

export async function analyzeSimilarImages(
  db: AppDatabase,
  options?: { threshold?: number; driveId?: string },
): Promise<SimilarityGroup[]> {
  const threshold = options?.threshold ?? 10;
  const rows = (
    options?.driveId
      ? db
          .prepare(
            `SELECT id, full_path AS fullPath, name FROM files WHERE drive_id = ?`,
          )
          .all(options.driveId)
      : db.prepare(`SELECT id, full_path AS fullPath, name FROM files`).all()
  ) as Array<{ id: string; fullPath: string; name: string }>;

  const candidates: { id: string; path: string; hash: bigint }[] = [];

  for (const row of rows) {
    const ext = path.extname(row.fullPath);
    if (!IMAGE_EXT.has(ext)) continue;
    try {
      const buf = await readFile(row.fullPath);
      const gray = grayFromBmp24(buf);
      const hash = dHash64(gray);
      candidates.push({ id: row.id, path: row.fullPath, hash });
      db.prepare(
        `INSERT INTO file_hashes (file_id, algorithm, value, computed_at)
         VALUES (?, 'dhash64', ?, ?)
         ON CONFLICT(file_id, algorithm) DO UPDATE SET value = excluded.value, computed_at = excluded.computed_at`,
      ).run(row.id, dHashHex(gray), new Date().toISOString());
    } catch {
      // bozuk / desteklenmeyen — atla
    }
  }

  const groups = groupSimilarByDHash(candidates, threshold);
  persistSimilarityGroups(db, groups, threshold);
  return groups;
}

function persistSimilarityGroups(
  db: AppDatabase,
  groups: SimilarityGroup[],
  threshold: number,
): void {
  db.prepare(`DELETE FROM similarity_members`).run();
  db.prepare(`DELETE FROM similarity_groups`).run();
  const insertG = db.prepare(
    `INSERT INTO similarity_groups (id, method, threshold) VALUES (?, 'dhash64', ?)`,
  );
  const insertM = db.prepare(
    `INSERT INTO similarity_members (group_id, file_id, phash) VALUES (?, ?, ?)`,
  );
  for (const g of groups) {
    const id =
      g.id.length >= 8
        ? createHash("sha256").update(g.id).digest("hex").slice(0, 16)
        : randomUUID().slice(0, 16);
    insertG.run(id, threshold);
    for (const m of g.members) {
      const hex =
        typeof m.hash === "bigint"
          ? m.hash.toString(16).padStart(16, "0")
          : String(m.hash);
      insertM.run(id, m.id, hex);
    }
  }
}

export function listSimilarityGroupsFromDb(db: AppDatabase): Array<{
  id: string;
  method: string;
  threshold: number;
  members: Array<{ fileId: string; fullPath: string; name: string; phash: string | null }>;
}> {
  const groups = db
    .prepare(
      `SELECT id, method, threshold FROM similarity_groups ORDER BY id`,
    )
    .all() as Array<{ id: string; method: string; threshold: number }>;
  const memberStmt = db.prepare(
    `SELECT f.id AS fileId, f.full_path AS fullPath, f.name AS name, sm.phash AS phash
     FROM similarity_members sm
     JOIN files f ON f.id = sm.file_id
     WHERE sm.group_id = ?`,
  );
  return groups.map((g) => ({
    ...g,
    members: memberStmt.all(g.id) as Array<{
      fileId: string;
      fullPath: string;
      name: string;
      phash: string | null;
    }>,
  }));
}
