import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";

const execFileAsync = promisify(execFile);

export interface DriveInfo {
  id: string;
  letter: string;
  rootPath: string;
  label: string;
  fileSystem: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  isRemovable: boolean;
  volumeSerial: string;
}

interface CimLogicalDisk {
  DeviceID?: string;
  VolumeName?: string;
  FileSystem?: string;
  Size?: number | string;
  FreeSpace?: number | string;
  DriveType?: number | string;
  VolumeSerialNumber?: string;
}

function toNumber(value: number | string | undefined): number {
  if (value === undefined || value === null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function buildDriveId(parts: {
  serial: string;
  label: string;
  totalBytes: number;
  fileSystem: string;
  letter: string;
}): string {
  const basis = [
    parts.serial || "noserial",
    parts.label || "nolabel",
    String(parts.totalBytes),
    parts.fileSystem || "unknown",
    parts.letter,
  ].join("|");
  return createHash("sha256").update(basis).digest("hex").slice(0, 16);
}

/**
 * Bağlı mantıksal diskleri listeler (salt okunur).
 * Yıkıcı işlem yok.
 */
export async function listDrives(): Promise<DriveInfo[]> {
  const script = `
    Get-CimInstance Win32_LogicalDisk |
      Select-Object DeviceID, VolumeName, FileSystem, Size, FreeSpace, DriveType, VolumeSerialNumber |
      ConvertTo-Json -Compress
  `;

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
  );

  const trimmed = stdout.trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed) as CimLogicalDisk | CimLogicalDisk[];
  const rows = Array.isArray(parsed) ? parsed : [parsed];

  return rows
    .filter((row) => row.DeviceID)
    .map((row) => {
      const letter = (row.DeviceID ?? "").replace(":", "");
      const rootPath = `${letter}:\\`;
      const totalBytes = toNumber(row.Size);
      const freeBytes = toNumber(row.FreeSpace);
      const driveType = toNumber(row.DriveType);
      const label = row.VolumeName ?? "";
      const fileSystem = row.FileSystem ?? "";
      const volumeSerial = row.VolumeSerialNumber ?? "";
      // 2 = removable, 3 = local fixed, 4 = network, 5 = CD
      const isRemovable = driveType === 2;

      return {
        id: buildDriveId({
          serial: volumeSerial,
          label,
          totalBytes,
          fileSystem,
          letter,
        }),
        letter,
        rootPath,
        label,
        fileSystem,
        totalBytes,
        freeBytes,
        usedBytes: Math.max(0, totalBytes - freeBytes),
        isRemovable,
        volumeSerial,
      } satisfies DriveInfo;
    });
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** i;
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}
