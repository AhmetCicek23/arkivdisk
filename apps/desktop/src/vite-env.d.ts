/// <reference types="vite/client" />

interface DriveInfo {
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

interface ScanProgressView {
  sessionId: string;
  status: string;
  filesSeen: number;
  bytesSeen: number;
  hashed: number;
  phase: string;
  currentPath?: string;
  errors: { path: string; message: string }[];
}

interface DuplicateGroupView {
  id: string;
  sizeBytes: number;
  hash: string;
  memberCount: number;
  reclaimableBytes: number;
  members: Array<{
    fileId: string;
    fullPath: string;
    name: string;
    sizeBytes: number;
  }>;
}

interface DiskYonetimiApi {
  getMeta: () => Promise<{
    name: string;
    version: string;
    testdataPath: string;
    dbPath: string;
    safeDefaults: {
      dryRun: boolean;
      safeMode: boolean;
      autoDeleteDuplicates: boolean;
    };
  }>;
  listDrives: () => Promise<DriveInfo[]>;
  getDefaultSettings: () => Promise<Record<string, unknown>>;
  startScan: (options?: { rootPath?: string; label?: string }) => Promise<{
    sessionId: string;
    driveId: string;
    progress: ScanProgressView;
    duplicateCount: number;
    reclaimableBytes: number;
  }>;
  pauseScan: () => Promise<{ ok: boolean }>;
  resumeScan: () => Promise<{ ok: boolean }>;
  cancelScan: () => Promise<{ ok: boolean }>;
  listDuplicates: () => Promise<DuplicateGroupView[]>;
  onScanProgress: (handler: (progress: ScanProgressView) => void) => () => void;
}

interface Window {
  diskYonetimi?: DiskYonetimiApi;
}
