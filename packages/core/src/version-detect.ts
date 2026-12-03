/**
 * Olası sürüm grupları — isim benzerliği tek başına kanıt değildir.
 * Bu MVP yalnızca aday anahtar üretir; silme yok.
 */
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
