import { useEffect, useState, useTransition } from "react";

type Tab = "dashboard" | "scan" | "duplicates";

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
  const [tab, setTab] = useState<Tab>("dashboard");
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    name: string;
    testdataPath: string;
    dbPath: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgressView | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [groups, setGroups] = useState<DuplicateGroupView[]>([]);
  const [keepMap, setKeepMap] = useState<Record<string, string>>({});
  const hasApi = typeof window !== "undefined" && !!window.diskYonetimi;

  const refreshDrives = () => {
    if (!window.diskYonetimi) {
      setError(
        "Electron API bağlı değil. `npm run dev:app -w @disk-yonetimi/desktop` ile başlatın.",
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
        setMeta({
          name: m.name,
          testdataPath: m.testdataPath,
          dbPath: m.dbPath,
        });
        setDrives(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const refreshDuplicates = async () => {
    if (!window.diskYonetimi) return;
    try {
      const list = await window.diskYonetimi.listDuplicates();
      setGroups(list);
      setKeepMap((prev) => {
        const next = { ...prev };
        for (const g of list) {
          if (!next[g.id] && g.members[0]) next[g.id] = g.members[0].fileId;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    refreshDrives();
    if (!window.diskYonetimi) return;
    return window.diskYonetimi.onScanProgress((p) => setProgress(p));
  }, []);

  const runScan = async () => {
    if (!window.diskYonetimi) return;
    setScanning(true);
    setScanSummary(null);
    setError(null);
    setTab("scan");
    try {
      const result = await window.diskYonetimi.startScan({
        rootPath: meta?.testdataPath,
        label: "testdata",
      });
      setProgress(result.progress);
      setScanSummary(
        `Tamamlandı: ${result.progress.filesSeen} dosya, ${result.duplicateCount} mükerrer grup, kazanılabilir ${formatBytes(result.reclaimableBytes)}. Silme yapılmadı.`,
      );
      await refreshDuplicates();
      setTab("duplicates");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="brand">{meta?.name ?? "Disk Yönetimi"}</p>
          <h1>
            {tab === "dashboard"
              ? "Dashboard"
              : tab === "scan"
                ? "Tarama Merkezi"
                : "Mükerrer Dosyalar"}
          </h1>
          <p className="lede">
            {tab === "dashboard" &&
              "Bağlı diskler (salt okunur). Silme ve format kapalı; dry-run varsayılan."}
            {tab === "scan" &&
              "Yalnızca testdata klasörü taranır. Pause / cancel / resume desteklenir."}
            {tab === "duplicates" &&
              "Korunacak kopyayı seçin. Bu ekranda silme yok; yalnızca onaylı tercih."}
          </p>
        </div>
        {tab === "dashboard" && (
          <button
            type="button"
            className="btn"
            onClick={refreshDrives}
            disabled={pending}
          >
            {pending ? "Yenileniyor…" : "Diskleri yenile"}
          </button>
        )}
      </header>

      <nav className="nav" aria-label="Ekranlar">
        {(
          [
            ["dashboard", "Dashboard"],
            ["scan", "Tarama"],
            ["duplicates", "Mükerrerler"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${tab === id ? "active" : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <section className="safety" aria-label="Güvenlik durumu">
        <span className="pill ok">Dry-run açık</span>
        <span className="pill ok">Güvenli mod</span>
        <span className="pill">Otomatik silme kapalı</span>
        <span className={`pill ${hasApi ? "ok" : "warn"}`}>
          {hasApi ? "Electron bağlı" : "API yok"}
        </span>
      </section>

      {error && <p className="error">{error}</p>}

      {tab === "dashboard" && (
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
                  {formatBytes(drive.usedBytes)} /{" "}
                  {formatBytes(drive.totalBytes)} · Boş{" "}
                  {formatBytes(drive.freeBytes)} · %{pct}
                </p>
              </article>
            );
          })}
          <div className="actions">
            <button type="button" className="btn" onClick={runScan} disabled={scanning || !hasApi}>
              Fixture tara (testdata)
            </button>
            {meta && (
              <p className="meta-line">
                Tarama kökü: {meta.testdataPath}
              </p>
            )}
          </div>
        </section>
      )}

      {tab === "scan" && (
        <section className="panel" aria-label="Tarama">
          <div className="actions row">
            <button type="button" className="btn" onClick={runScan} disabled={scanning || !hasApi}>
              {scanning ? "Taranıyor…" : "Testdata tara"}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!scanning}
              onClick={() => window.diskYonetimi?.pauseScan()}
            >
              Duraklat
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!scanning}
              onClick={() => window.diskYonetimi?.resumeScan()}
            >
              Devam
            </button>
            <button
              type="button"
              className="btn ghost danger"
              disabled={!scanning}
              onClick={() => window.diskYonetimi?.cancelScan()}
            >
              İptal
            </button>
          </div>

          {progress && (
            <article className="drive">
              <div className="drive-head">
                <h2>Durum: {progress.status}</h2>
                <span className="muted">Faz: {progress.phase}</span>
              </div>
              <p className="meta-line">
                Dosya {progress.filesSeen} · Hash {progress.hashed} ·{" "}
                {formatBytes(progress.bytesSeen)}
              </p>
              {progress.currentPath && (
                <p className="path">{progress.currentPath}</p>
              )}
              {progress.errors.length > 0 && (
                <p className="meta-line">
                  Hata/atlanan: {progress.errors.length}
                </p>
              )}
            </article>
          )}
          {scanSummary && <p className="ok-msg">{scanSummary}</p>}
        </section>
      )}

      {tab === "duplicates" && (
        <section className="panel" aria-label="Mükerrerler">
          <div className="actions row">
            <button type="button" className="btn ghost" onClick={refreshDuplicates}>
              Yenile
            </button>
            <span className="pill">Silme yok — yalnızca korunacak kopya seçimi</span>
          </div>
          {groups.length === 0 && (
            <p className="empty">
              Mükerrer grup yok. Önce testdata taraması çalıştırın.
            </p>
          )}
          {groups.map((group) => (
            <article key={group.id} className="drive dup">
              <div className="drive-head">
                <h2>{group.memberCount} kopya</h2>
                <span className="muted">
                  {formatBytes(group.sizeBytes)} · kazanılabilir{" "}
                  {formatBytes(group.reclaimableBytes)}
                </span>
              </div>
              <p className="hash">{group.hash}</p>
              <ul className="members">
                {group.members.map((m) => (
                  <li key={m.fileId}>
                    <label>
                      <input
                        type="radio"
                        name={`keep-${group.id}`}
                        checked={keepMap[group.id] === m.fileId}
                        onChange={() =>
                          setKeepMap((prev) => ({
                            ...prev,
                            [group.id]: m.fileId,
                          }))
                        }
                      />
                      <span>
                        <strong>{m.name}</strong>
                        <em>{m.fullPath}</em>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="meta-line">
                Korunacak:{" "}
                {group.members.find((m) => m.fileId === keepMap[group.id])
                  ?.name ?? "—"}{" "}
                · Diğerleri için silme kapalı (onay akışı sonra)
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
