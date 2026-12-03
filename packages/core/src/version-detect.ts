/**
 * Olası sürüm grupları — isim benzerliği tek başına kanıt değildir.
 * İsim kökü + boyut yakınlığı + hash öneki ile aday aileler.
 * Silme / birleştirme yok; yalnız tespit iskeleti.
 */
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "./db/database.js";

const VERSION_SUFFIX =
  /([_\-.\s]?)(v?\d+|son|final|copy|kopya|yeni|old|eski|draft|taslak)$/i;

export function normalizeVersionStem(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base.replace(VERSION_SUFFIX, "").toLowerCase().trim();
}

export function groupVersionCandidates(
  names: string[],
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const name of names) {
    const key = normalizeVersionStem(name);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(name);
    map.set(key, list);
  }
  for (const [key, list] of [...map.entries()]) {
    if (list.length < 2) map.delete(key);
  }
  return map;
}

export interface VersionMember {
  fileId: string;
  name: string;
  fullPath: string;
  sizeBytes: number;
  hash: string | null;
}

export interface VersionFamily {
  id: string;
  groupKey: string;
  reason: string;
  members: VersionMember[];
}

/** Boyut oranı: daha küçük/büyük ≤ maxRatio (örn. 1.15 = %15 fark). */
export function sizesClose(
  a: number,
  b: number,
  maxRatio = 1.15,
): boolean {
  if (a <= 0 || b <= 0) return false;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return hi / lo <= maxRatio;
}

/** SHA-256 önek yakınlığı (aynı dosya ailesi adayı; birebir mükerrer değil). */
export function hashPrefixClose(
  a: string | null | undefined,
  b: string | null | undefined,
  prefixLen = 8,
): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return a.slice(0, prefixLen) === b.slice(0, prefixLen);
}

/**
 * İndeksten sürüm aday aileleri üretir; file_versions tablosunu yeniler.
 * Otomatik silme / birleştirme yok.
 */
export function analyzeVersionFamilies(
  db: AppDatabase,
  options?: { sizeRatio?: number; hashPrefixLen?: number },
): VersionFamily[] {
  const sizeRatio = options?.sizeRatio ?? 1.15;
  const hashPrefixLen = options?.hashPrefixLen ?? 8;

  const rows = db
    .prepare(
      `SELECT f.id AS fileId, f.name AS name, f.full_path AS fullPath,
              f.size_bytes AS sizeBytes, h.value AS hash
       FROM files f
       LEFT JOIN file_hashes h ON h.file_id = f.id AND h.algorithm = 'sha256'
       WHERE f.is_unreadable = 0`,
    )
    .all() as Array<{
    fileId: string;
    name: string;
    fullPath: string;
    sizeBytes: number;
    hash: string | null;
  }>;

  const byStem = new Map<string, typeof rows>();
  for (const row of rows) {
    const stem = normalizeVersionStem(row.name);
    if (!stem) continue;
    const list = byStem.get(stem) ?? [];
    list.push(row);
    byStem.set(stem, list);
  }

  const families: VersionFamily[] = [];

  for (const [stem, members] of byStem) {
    if (members.length < 2) continue;

    // Aynı stem altında boyut/hash yakınlığı olan kümeler
    const used = new Set<string>();
    for (let i = 0; i < members.length; i++) {
      const a = members[i]!;
      if (used.has(a.fileId)) continue;
      const cluster = [a];
      used.add(a.fileId);
      for (let j = i + 1; j < members.length; j++) {
        const b = members[j]!;
        if (used.has(b.fileId)) continue;
        const sizeOk = sizesClose(a.sizeBytes, b.sizeBytes, sizeRatio);
        const hashOk = hashPrefixClose(a.hash, b.hash, hashPrefixLen);
        // İsim ailesi + (boyut yakın VEYA hash önek yakın); birebir hash ayrı mükerrer ekranı
        if (sizeOk || hashOk) {
          cluster.push(b);
          used.add(b.fileId);
        }
      }
      if (cluster.length < 2) continue;

      const reasons: string[] = [`isim kökü: ${stem}`];
      if (cluster.every((m, _, arr) => sizesClose(m.sizeBytes, arr[0]!.sizeBytes, sizeRatio))) {
        reasons.push("boyut yakın");
      }
      if (
        cluster.some((m) => m.hash) &&
        cluster
          .filter((m) => m.hash)
          .every(
            (m, _, arr) =>
              hashPrefixClose(m.hash, arr[0]!.hash, hashPrefixLen),
          )
      ) {
        reasons.push("hash önek yakın/eşit");
      }

      families.push({
        id: randomUUID(),
        groupKey: stem,
        reason: reasons.join(" · "),
        members: cluster.map((m) => ({
          fileId: m.fileId,
          name: m.name,
          fullPath: m.fullPath,
          sizeBytes: m.sizeBytes,
          hash: m.hash,
        })),
      });
    }
  }

  db.exec(`DELETE FROM file_versions`);
  const insert = db.prepare(
    `INSERT INTO file_versions (id, group_key, file_id) VALUES (?, ?, ?)`,
  );
  for (const fam of families) {
    for (const m of fam.members) {
      insert.run(randomUUID(), fam.groupKey, m.fileId);
    }
  }

  return families;
}

export function listVersionFamilies(db: AppDatabase): VersionFamily[] {
  const rows = db
    .prepare(
      `SELECT fv.group_key AS groupKey, f.id AS fileId, f.name AS name,
              f.full_path AS fullPath, f.size_bytes AS sizeBytes, h.value AS hash
       FROM file_versions fv
       JOIN files f ON f.id = fv.file_id
       LEFT JOIN file_hashes h ON h.file_id = f.id AND h.algorithm = 'sha256'
       ORDER BY fv.group_key, f.name`,
    )
    .all() as Array<{
    groupKey: string;
    fileId: string;
    name: string;
    fullPath: string;
    sizeBytes: number;
    hash: string | null;
  }>;

  const map = new Map<string, VersionFamily>();
  for (const r of rows) {
    let fam = map.get(r.groupKey);
    if (!fam) {
      fam = {
        id: r.groupKey,
        groupKey: r.groupKey,
        reason: `isim kökü: ${r.groupKey}`,
        members: [],
      };
      map.set(r.groupKey, fam);
    }
    fam.members.push({
      fileId: r.fileId,
      name: r.name,
      fullPath: r.fullPath,
      sizeBytes: r.sizeBytes,
      hash: r.hash,
    });
  }
  return [...map.values()].filter((f) => f.members.length >= 2);
}
