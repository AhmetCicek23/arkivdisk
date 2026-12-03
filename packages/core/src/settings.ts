/** Uygulama güvenli varsayılanları — yıkıcı işlemler kapalı. */
export interface AppSettings {
  language: "tr";
  theme: "system" | "light" | "dark";
  /** true iken yazma/silme/taşıma motoru gerçek I/O yapmaz. */
  dryRun: boolean;
  /** Sistem/gizli koruma ve onay zorunlulukları. */
  safeMode: boolean;
  autoDeleteDuplicates: boolean;
  protectSystemFolders: boolean;
  autoScanOnAttach: boolean;
  defaultTransferMode: "copy" | "move";
  aiEnabled: boolean;
  hashAlgorithm: "sha256";
  similarityThreshold: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: "tr",
  theme: "system",
  dryRun: true,
  safeMode: true,
  autoDeleteDuplicates: false,
  protectSystemFolders: true,
  autoScanOnAttach: true,
  defaultTransferMode: "copy",
  aiEnabled: false,
  hashAlgorithm: "sha256",
  similarityThreshold: 10,
};

export function assertDestructiveAllowed(
  settings: AppSettings,
  action: string,
): void {
  if (settings.dryRun) {
    throw new Error(
      `Dry-run açık: "${action}" gerçek veri üzerinde çalıştırılamaz. Ayarlardan dry-run'ı kapatın.`,
    );
  }
  if (settings.safeMode && /sil|format|wipe|delete|permanent/i.test(action)) {
    throw new Error(
      `Güvenli mod açık: "${action}" için ayrı kullanıcı onayı gerekir.`,
    );
  }
}
