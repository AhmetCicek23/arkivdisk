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

interface DiskYonetimiApi {
  getMeta: () => Promise<{
    name: string;
    version: string;
    safeDefaults: {
      dryRun: boolean;
      safeMode: boolean;
      autoDeleteDuplicates: boolean;
    };
  }>;
  listDrives: () => Promise<DriveInfo[]>;
  getDefaultSettings: () => Promise<Record<string, unknown>>;
}

interface Window {
  diskYonetimi?: DiskYonetimiApi;
}
