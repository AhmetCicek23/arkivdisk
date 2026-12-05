/**
 * Salt okunur disk listesi — main süreçte, tarama servisi olmadan.
 * ScanBridge / node:sqlite bağımlılığı yok.
 */
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { createHash } = require("node:crypto");

const execFileAsync = promisify(execFile);

function toNumber(value) {
  if (value === undefined || value === null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function buildDriveId(parts) {
  const basis = [
    parts.serial || "noserial",
    parts.label || "nolabel",
    String(parts.totalBytes),
    parts.fileSystem || "unknown",
    parts.letter,
  ].join("|");
  return createHash("sha256").update(basis).digest("hex").slice(0, 16);
}

async function listDrivesLocal() {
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
  const trimmed = (stdout || "").trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed);
  const rows = Array.isArray(parsed) ? parsed : [parsed];

  return rows
    .filter((row) => row.DeviceID)
    .map((row) => {
      const letter = String(row.DeviceID || "").replace(":", "");
      const rootPath = `${letter}:\\`;
      const totalBytes = toNumber(row.Size);
      const freeBytes = toNumber(row.FreeSpace);
      const driveType = toNumber(row.DriveType);
      const label = row.VolumeName || "";
      const fileSystem = row.FileSystem || "";
      const volumeSerial = row.VolumeSerialNumber || "";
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
        isRemovable: driveType === 2,
        volumeSerial,
      };
    });
}

module.exports = { listDrivesLocal };
