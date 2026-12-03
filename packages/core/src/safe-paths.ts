import path from "node:path";
import os from "node:os";

/**
 * Gerçek yazmaya izin verilen kökler:
 * - proje testdata
 * - proje .data (sandbox)
 * - os.tmpdir()/disk-yonetimi-sandbox-*
 */
export function resolveAllowedWriteRoots(projectRoot: string): string[] {
  return [
    path.resolve(projectRoot, "testdata"),
    path.resolve(projectRoot, ".data"),
  ];
}

export function isPathInside(parent: string, child: string): boolean {
  const p = path.resolve(parent);
  const c = path.resolve(child);
  return c === p || c.toLowerCase().startsWith(p.toLowerCase() + path.sep);
}

export function assertAllowedWriteTarget(
  targetPath: string,
  projectRoot: string,
  extraAllowedRoots: string[] = [],
): string {
  const resolved = path.resolve(targetPath);
  const allowed = [
    ...resolveAllowedWriteRoots(projectRoot),
    ...extraAllowedRoots.map((r) => path.resolve(r)),
  ];

  // temp sandbox: .../disk-yonetimi-sandbox...
  const tmp = path.resolve(os.tmpdir());
  if (
    resolved.toLowerCase().startsWith(tmp.toLowerCase() + path.sep) &&
    /disk-yonetimi-sandbox/i.test(resolved)
  ) {
    return resolved;
  }

  const ok = allowed.some((root) => isPathInside(root, resolved));
  if (!ok) {
    throw new Error(
      `Güvenlik: gerçek yazma hedefi yalnızca testdata, .data veya temp sandbox olabilir: ${resolved}`,
    );
  }
  return resolved;
}

export const REAL_WRITE_CONFIRM_PHRASE = "GERCEK_KOPYA_ONAY";
