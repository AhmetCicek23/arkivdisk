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

type DriveRole = "none" | "source" | "target";

interface DiskLinkStateView {
  status:
    | "ok"
    | "source_missing"
    | "target_missing"
    | "paused_safe"
    | "awaiting_reconnect";
  missing: Array<{ id: string; rootPath: string; letter?: string }>;
  presentSourceIds: string[];
  presentTargetId: string | null;
  canResume: boolean;
  message: string;
  uiHint: string;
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

interface SimilarGroupView {
  id: string;
  threshold?: number;
  method?: string;
  members: Array<{
    id?: string;
    fileId?: string;
    path?: string;
    fullPath?: string;
    name?: string;
    hash?: string;
    phash?: string | null;
  }>;
}

interface OperationPlanView {
  id: string;
  status: string;
  dryRun: boolean;
  createdAt: string;
  approvedAt: string | null;
  targetRoot: string;
  itemCount: number;
  items: Array<{
    id: string;
    sourcePath: string;
    targetPath: string;
    action: string;
    status: string;
    category: string | null;
  }>;
}

interface RecycleItemView {
  id: string;
  originalPath: string;
  recyclePath: string;
  sizeBytes: number | null;
  deletedAt: string;
  restoredAt: string | null;
}

interface HistoryEventView {
  id: string;
  planId: string | null;
  itemId: string | null;
  eventType: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

interface VersionFamilyView {
  id: string;
  groupKey: string;
  reason: string;
  members: Array<{
    fileId: string;
    name: string;
    fullPath: string;
    sizeBytes: number;
    hash: string | null;
  }>;
}

/** Diski Düzenle — core: planDiskOrganize / applyDiskOrganize / undoDiskOrganize */
interface DiskOrganizePlanView {
  id: string;
  rootPath: string;
  createdAt: string;
  status: string;
  photoSubfolders: "year-month" | "none";
  totalScanned: number;
  moveCount: number;
  totalBytes: number;
  renamedCount: number;
  alreadyOrganizedCount: number;
  keptInPlaceCount: number;
  skippedProgramFolders: number;
  unreadableCount: number;
  truncated: boolean;
  categories: Array<{ category: string; count: number; bytes: number }>;
  folders: Array<{
    folder: string;
    category: string;
    count: number;
    bytes: number;
  }>;
  sample: Array<{
    sourceRelative: string;
    targetRelative: string;
    category: string;
    sizeBytes: number;
    renamed: boolean;
  }>;
}

interface DiskOrganizeResultView {
  planId: string;
  status: string;
  total: number;
  moved: number;
  skipped: number;
  failed: number;
  renamed: number;
  errors: Array<{ path: string; message: string }>;
  undoable: boolean;
}

interface DiskOrganizeUndoView {
  planId: string;
  status: string;
  restored: number;
  conflicts: number;
  missing: number;
  failed: number;
  errors: Array<{ path: string; message: string }>;
}

interface DiskOrganizeProgressView {
  done: number;
  total: number;
  currentPath?: string;
}

interface ArkivDiskApi {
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
  analyzeSimilar: (options?: { threshold?: number }) => Promise<SimilarGroupView[]>;
  listSimilar: () => Promise<SimilarGroupView[]>;
  createPlan: (options?: {
    targetRoot?: string;
    defaultAction?: string;
  }) => Promise<OperationPlanView>;
  approvePlan: (planId: string) => Promise<OperationPlanView>;
  executePlan: (
    planId: string,
    options?: { forceRealWrite?: boolean; confirmPhrase?: string },
  ) => Promise<{
    dryRun: boolean;
    realWrite?: boolean;
    results: Array<{ status: string; message: string }>;
    plan: OperationPlanView;
  }>;
  classifyIndexed: () => Promise<
    Array<{
      path: string;
      kind: string;
      categoryFolder: string;
      realFormat: string | null;
      confidence: string;
    }>
  >;
  listRecycle: () => Promise<RecycleItemView[]>;
  previewRecycle: (sourcePath: string) => Promise<{
    dryRun: boolean;
    message: string;
    item: RecycleItemView;
  }>;
  moveToRecycle?: (
    sourcePath: string,
    options?: { forceRealWrite?: boolean; confirmPhrase?: string },
  ) => Promise<{
    dryRun: boolean;
    realMove?: boolean;
    message: string;
    item: RecycleItemView;
  }>;
  restoreRecycle: (
    itemId: string,
    options?: { forceRealWrite?: boolean; confirmPhrase?: string },
  ) => Promise<{
    ok: boolean;
    message: string;
    dryRun?: boolean;
    realRestore?: boolean;
  }>;
  evaluateDiskLink: (payload: {
    sources: Array<{ id: string; rootPath: string; letter?: string }>;
    target: { id: string; rootPath: string; letter?: string } | null;
    presentDrives: Array<{ id: string; rootPath: string; letter?: string }>;
    wasPausedForDisconnect?: boolean;
  }) => Promise<DiskLinkStateView>;
  listHistory: (options?: { limit?: number }) => Promise<HistoryEventView[]>;
  analyzeVersions: () => Promise<VersionFamilyView[]>;
  listVersions: () => Promise<VersionFamilyView[]>;
  /** IPC "dialog:pickFolder" — işletim sistemi klasör seçicisi; iptalde null. */
  pickFolder?: (options?: { title?: string }) => Promise<string | null>;
  /** IPC "organize:plan" → core.planDiskOrganize. Dosyalara dokunmaz. */
  planDiskOrganize?: (options: {
    rootPath: string;
    photoSubfolders?: "year-month" | "none";
  }) => Promise<DiskOrganizePlanView>;
  /** IPC "organize:apply" → core.applyDiskOrganize. */
  applyDiskOrganize?: (payload: {
    planId: string;
    confirmPhrase: string;
  }) => Promise<DiskOrganizeResultView>;
  /** IPC "organize:undo" → core.undoDiskOrganize. */
  undoDiskOrganize?: (planId: string) => Promise<DiskOrganizeUndoView>;
  /** Olay "organize:progress" (uygula/geri al sırasında). */
  onDiskOrganizeProgress?: (
    handler: (progress: DiskOrganizeProgressView) => void,
  ) => () => void;
  onScanProgress: (handler: (progress: ScanProgressView) => void) => () => void;
  onShowHelp?: (
    handler: (payload: { kind?: string }) => void,
  ) => () => void;
}

interface Window {
  arkivDisk?: ArkivDiskApi;
  /** @deprecated Geçici uyumluluk */
  diskYonetimi?: ArkivDiskApi;
}
