import { useEffect, useState, useTransition } from "react";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** i;
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function App() {
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<string>("Disk Yönetimi");
  const [pending, startTransition] = useTransition();
  const hasApi = typeof window !== "undefined" && !!window.diskYonetimi;

  const refresh = () => {
    if (!window.diskYonetimi) {
      setError(
        "Electron API bağlı değil. Uygulamayı masaüstü kabuğundan başlatın veya çekirdek CLI ile disk listesini alın.",
      );
      return;
    }
    startTransition(async () => {
      try {
        setError(null);
        const [m, list] = await Promise.all([
          window.diskYonetimi!.getMeta(),
          window.diskYonetimi!.listDrives(),
        ]);
        setMeta(m.name);
        setDrives(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="brand">{meta}</p>
          <h1>Dashboard</h1>
          <p className="lede">
            Bağlı diskler, doluluk ve güvenli tarama durumu. Silme ve format
            varsayılan olarak kapalıdır (dry-run).
          </p>
        </div>
        <button type="button" className="btn" onClick={refresh} disabled={pending}>
          {pending ? "Yenileniyor…" : "Diskleri yenile"}
        </button>
      </header>

      <section className="safety" aria-label="Güvenlik durumu">
        <span className="pill ok">Dry-run açık</span>
        <span className="pill ok">Güvenli mod</span>
        <span className="pill">Otomatik silme kapalı</span>
        <span className={`pill ${hasApi ? "ok" : "warn"}`}>
          {hasApi ? "Electron bağlı" : "Önizleme (API yok)"}
        </span>
      </section>

      {error && <p className="error">{error}</p>}

      <section className="drives" aria-label="Bağlı diskler">
        {drives.length === 0 && !error && (
          <p className="empty">Henüz disk listesi yok.</p>
        )}
        {drives.map((drive) => {
          const pct =
            drive.totalBytes > 0
              ? Math.round((drive.usedBytes / drive.totalBytes) * 100)
              : 0;
          return (
            <article key={drive.id} className="drive">
              <div className="drive-head">
                <h2>
                  {drive.letter}: {drive.label || "Adsız birim"}
                </h2>
                <span className="muted">
                  {drive.fileSystem || "?"} ·{" "}
                  {drive.isRemovable ? "Taşınabilir" : "Yerel"}
                </span>
              </div>
              <div className="bar" aria-hidden>
                <div className="bar-fill" style={{ width: `${pct}%` }} />
              </div>
              <p className="meta-line">
                {formatBytes(drive.usedBytes)} / {formatBytes(drive.totalBytes)}{" "}
                · Boş {formatBytes(drive.freeBytes)} · %{pct}
              </p>
            </article>
          );
        })}
      </section>

      <nav className="nav" aria-label="Ekranlar">
        {[
          "Disklerim",
          "Tarama",
          "Mükerrerler",
          "İşlem Planı",
          "Geri Dönüşüm",
          "Ayarlar",
        ].map((label) => (
          <button key={label} type="button" className="nav-item" disabled>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
