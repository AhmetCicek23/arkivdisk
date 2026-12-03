import path from "node:path";

const PROTECTED_DIR_NAMES = new Set(
  [
    "System Volume Information",
    "$Recycle.Bin",
    "Recovery",
    "RECYCLER",
    "pagefile.sys",
    "hiberfil.sys",
    "swapfile.sys",
    "DumpStack.log.tmp",
  ].map((n) => n.toLowerCase()),
);

export function isProtectedPath(filePath: string): boolean {
  const normalized = path.normalize(filePath);
  const parts = normalized.split(/[/\\]+/).filter(Boolean);
  return parts.some((part) => PROTECTED_DIR_NAMES.has(part.toLowerCase()));
}

export function shouldSkipByDefault(
  filePath: string,
  protectSystemFolders: boolean,
): boolean {
  if (!protectSystemFolders) return false;
  return isProtectedPath(filePath);
}
