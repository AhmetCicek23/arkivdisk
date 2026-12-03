export interface FileSizeCandidate {
  id: string;
  path: string;
  size: number;
  hash?: string;
}

export interface DuplicateGroup {
  size: number;
  hash: string;
  members: FileSizeCandidate[];
  reclaimableBytes: number;
}

/**
 * Aşamalı mükerrer tespiti:
 * 1) boyuta göre grupla
 * 2) hash’i olanları hash’e göre doğrula
 * İsim farklı olsa da aynı hash = aynı içerik.
 */
export function findExactDuplicates(
  files: FileSizeCandidate[],
): DuplicateGroup[] {
  const bySize = new Map<number, FileSizeCandidate[]>();
  for (const file of files) {
    const list = bySize.get(file.size) ?? [];
    list.push(file);
    bySize.set(file.size, list);
  }

  const groups: DuplicateGroup[] = [];

  for (const [size, candidates] of bySize) {
    if (candidates.length < 2) continue;

    const byHash = new Map<string, FileSizeCandidate[]>();
    for (const candidate of candidates) {
      if (!candidate.hash) continue;
      const list = byHash.get(candidate.hash) ?? [];
      list.push(candidate);
      byHash.set(candidate.hash, list);
    }

    for (const [hash, members] of byHash) {
      if (members.length < 2) continue;
      groups.push({
        size,
        hash,
        members,
        reclaimableBytes: size * (members.length - 1),
      });
    }
  }

  return groups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);
}
