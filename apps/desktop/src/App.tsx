import { useEffect, useState, useTransition } from "react";

type Tab =
  | "dashboard"
  | "scan"
  | "duplicates"
  | "similar"
  | "plan"
  | "recycle";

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

const TABS: Array<[Tab, string]> = [
  ["dashboard", "Dashboard"],
  ["scan", "Tarama"],
  ["duplicates", "Mükerrerler"],
  ["similar", "Benzer"],
  ["plan", "İşlem Planı"],
  ["recycle", "Geri Dönüşüm"],
];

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
  const [similar, setSimilar] = useState<SimilarGroupView[]>([]);
  const [plan, setPlan] = useState<OperationPlanView | null>(null);
  const [planMsg, setPlanMsg] = useState<string | null>(null);
  const [recycle, setRecycle] = useState<RecycleItemView[]>([]);
  const [classifications, setClassifications] = useState<
    Array<{
      path: string;
      kind: string;
      categoryFolder: string;
      realFormat: string | null;
      confidence: string;
    }>
  >([]);
  const [busy, setBusy] = useState(false);
  const hasApi = typeof window !== "undefined" && !!window.diskYonetimi;

  const titles: Record<Tab, string> = {
    dashboard: "Dashboard",
    scan: "Tarama Merkezi",
    duplicates: "Mükerrer Dosyalar",
    similar: "Benzer Görseller",
    plan: "İşlem Planı / Ön İzleme",
    recycle: "Geri Dönüşüm Kutusu",
  };

  const ledes: Record<Tab, string> = {
    dashboard:
      "Bağlı diskler (salt okunur). Silme ve format kapalı; dry-run varsayılan.",
    scan: "Yalnızca testdata taranır. Pause / cancel / resume desteklenir.",
    duplicates:
      "Korunacak kopyayı seçin. Silme yok; yalnızca onaylı tercih.",
    similar:
      "dHash benzerlik grupları. Birebir mükerrer değildir; otomatik silme yok.",
    plan: "Hedef yolları önizleyin, onaylayın, dry-run çalıştırın. Gerçek yazma kapalı.",
    recycle:
      "Uygulama içi geri dönüşüm iskeleti (Windows Geri Dönüşüm Kutusu değil). Dry-run.",
  };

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
    const list = await window.diskYonetimi.listDuplicates();
    setGroups(list);
    setKeepMap((prev) => {
      const next = { ...prev };
      for (const g of list) {
        if (!next[g.id] && g.members[0]) next[g.id] = g.members[0].fileId;
      }
      return next;
    });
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
        `Tamamlandı: ${result.progress.filesSeen} dosya, ${result.duplicateCount} mükerrer grup. Silme yok.`,
      );
      await refreshDuplicates();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const runSimilar = async () => {
    if (!window.diskYonetimi) return;
    setBusy(true);
    setError(null);
    try {
      const groups = await window.diskYonetimi.analyzeSimilar({ threshold: 10 });
      setSimilar(groups);
      setTab("similar");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const buildPlan = async () => {
    if (!window.diskYonetimi) return;
    setBusy(true);
    setError(null);
    setPlanMsg(null);
    try {
      const p = await window.diskYonetimi.createPlan({
        defaultAction: "copy",
      });
      setPlan(p);
      setTab("plan");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const approveAndDryRun = async () => {
    if (!window.diskYonetimi || !plan) return;
    setBusy(true);
    setError(null);
    try {
      await window.diskYonetimi.approvePlan(plan.id);
      const executed = await window.diskYonetimi.executePlan(plan.id);
      setPlan(executed.plan);
      setPlanMsg(
        `Dry-run tamam: ${executed.results.length} öğe. Gerçek yazma yok. (${executed.results.filter((r) => r.status === "dry_run").length} simülasyon)`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const approveAndRealSandboxCopy = async () => {
    if (!window.diskYonetimi || !plan) return;
    const ok = window.confirm(
      "Gerçek kopya yalnızca .data/testdata sandbox hedefine yazılır. Silme yok. Devam?",
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await window.diskYonetimi.approvePlan(plan.id);
      const executed = await window.diskYonetimi.executePlan(plan.id, {
        forceRealWrite: true,
        confirmPhrase: "GERCEK_KOPYA_ONAY",
      });
      setPlan(executed.plan);
      setPlanMsg(
        executed.realWrite
          ? `Gerçek sandbox kopya: ${executed.results.filter((r) => r.status === "copied").length} dosya. Kaynak silinmedi.`
          : `Beklenmeyen dry-run sonucu (${executed.results.length} öğe).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runClassify = async () => {
    if (!window.diskYonetimi) return;
    setBusy(true);
    try {
      const results = await window.diskYonetimi.classifyIndexed();
      setClassifications(results);
      setTab("plan");
      setPlanMsg(`Sınıflandırma: ${results.length} dosya (uzantı+imza+iskelet metadata).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const refreshRecycle = async () => {
    if (!window.diskYonetimi) return;
    setRecycle(await window.diskYonetimi.listRecycle());
  };

  const previewRecycleFirstDup = async () => {
    if (!window.diskYonetimi) return;
    const victim = groups[0]?.members.find(
      (m) => m.fileId !== keepMap[groups[0].id],
    );
    if (!victim) {
      setError("Önce tarama + mükerrer grup ve korunacak seçimi gerekir.");
      return;
    }
    setBusy(true);
    try {
      const out = await window.diskYonetimi.previewRecycle(victim.fullPath);
      setPlanMsg(out.message);
      await refreshRecycle();
      setTab("recycle");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const realRecycleFirstDup = async () => {
    if (!window.diskYonetimi) return;
    const victim = groups[0]?.members.find(
      (m) => m.fileId !== keepMap[groups[0].id],
    );
    if (!victim) {
      setError("Önce tarama + mükerrer grup ve korunacak seçimi gerekir.");
      return;
    }
    const ok = window.confirm(
      "Sandbox geri dönüşüme gerçek taşıma (.data/recycle). Kalıcı silme yok. Devam?",
    );
    if (!ok) return;
    setBusy(true);
    try {
      const out = await window.diskYonetimi.moveToRecycle!(victim.fullPath, {
        forceRealWrite: true,
        confirmPhrase: "GERCEK_KOPYA_ONAY",
      });
      setPlanMsg(out.message || "Recycle taşıma tamam.");
      await refreshRecycle();
      setTab("recycle");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="brand">{meta?.name ?? "Disk Yönetimi"}</p>
          <h1>{titles[tab]}</h1>
          <p className="lede">{ledes[tab]}</p>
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
        {TABS.map(([id, label]) => (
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
      {planMsg && tab !== "plan" && <p className="ok-msg">{planMsg}</p>}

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
          <div className="actions row">
            <button type="button" className="btn" onClick={runScan} disabled={scanning || !hasApi}>
              Fixture tara
            </button>
            <button type="button" className="btn ghost" onClick={runSimilar} disabled={busy || !hasApi}>
              Benzer analiz
            </button>
            <button type="button" className="btn ghost" onClick={buildPlan} disabled={busy || !hasApi}>
              Plan oluştur
            </button>
          </div>
        </section>
      )}

      {tab === "scan" && (
        <section className="panel" aria-label="Tarama">
          <div className="actions row">
            <button type="button" className="btn" onClick={runScan} disabled={scanning || !hasApi}>
              {scanning ? "Taranıyor…" : "Testdata tara"}
            </button>
            <button type="button" className="btn ghost" disabled={!scanning} onClick={() => window.diskYonetimi?.pauseScan()}>
              Duraklat
            </button>
            <button type="button" className="btn ghost" disabled={!scanning} onClick={() => window.diskYonetimi?.resumeScan()}>
              Devam
            </button>
            <button type="button" className="btn ghost danger" disabled={!scanning} onClick={() => window.diskYonetimi?.cancelScan()}>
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
              {progress.currentPath && <p className="path">{progress.currentPath}</p>}
            </article>
          )}
          {scanSummary && <p className="ok-msg">{scanSummary}</p>}
        </section>
      )}

      {tab === "duplicates" && (
        <section className="panel" aria-label="Mükerrerler">
          <div className="actions row">
            <button type="button" className="btn ghost" onClick={() => refreshDuplicates().catch((e) => setError(String(e)))}>
              Yenile
            </button>
            <button type="button" className="btn ghost" onClick={previewRecycleFirstDup} disabled={busy}>
              Seçilmeyen için geri dönüşüm önizle
            </button>
            <span className="pill">Silme yok</span>
          </div>
          {groups.length === 0 && <p className="empty">Mükerrer grup yok.</p>}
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
                          setKeepMap((prev) => ({ ...prev, [group.id]: m.fileId }))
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
            </article>
          ))}
        </section>
      )}

      {tab === "similar" && (
        <section className="panel" aria-label="Benzer">
          <div className="actions row">
            <button type="button" className="btn" onClick={runSimilar} disabled={busy || !hasApi}>
              {busy ? "Analiz…" : "dHash analiz (BMP fixture)"}
            </button>
            <span className="pill">Otomatik silme yok</span>
          </div>
          {similar.length === 0 && (
            <p className="empty">
              Benzer grup yok. Testdata içinde BMP fixture tarayıp analiz edin.
            </p>
          )}
          {similar.map((g) => (
            <article key={g.id} className="drive">
              <div className="drive-head">
                <h2>{g.members.length} benzer görsel</h2>
                <span className="muted">eşik ≤ {g.threshold ?? "?"}</span>
              </div>
              <ul className="members">
                {g.members.map((m, idx) => (
                  <li key={m.fileId || m.id || idx}>
                    <span>
                      <strong>{m.name || pathName(m.path || m.fullPath)}</strong>
                      <em>{m.fullPath || m.path}</em>
                      {(m.phash || m.hash) && (
                        <em className="hash">{m.phash || m.hash}</em>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {tab === "plan" && (
        <section className="panel" aria-label="Plan">
          <div className="actions row">
            <button type="button" className="btn" onClick={buildPlan} disabled={busy || !hasApi}>
              Plan oluştur
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={approveAndDryRun}
              disabled={busy || !plan}
            >
              Onayla + dry-run
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={approveAndRealSandboxCopy}
              disabled={busy || !plan}
            >
              Onayla + gerçek sandbox kopya
            </button>
            <span className="pill">
              Taşıma = kopya; kaynak silme kapalı (recycle önizleme ayrı)
            </span>
            <button
              type="button"
              className="btn ghost"
              onClick={runClassify}
              disabled={busy || !hasApi}
            >
              Sınıflandır
            </button>
            <span className="pill ok">Varsayılan dry-run</span>
          </div>
          {planMsg && <p className="ok-msg">{planMsg}</p>}
          {classifications.length > 0 && (
            <article className="drive">
              <div className="drive-head">
                <h2>Sınıflandırma ({classifications.length})</h2>
              </div>
              <ul className="members">
                {classifications.slice(0, 30).map((c) => (
                  <li key={c.path}>
                    <span>
                      <strong>
                        {c.kind} · {c.categoryFolder} · {c.confidence}
                        {c.realFormat ? ` · ${c.realFormat}` : ""}
                      </strong>
                      <em>{c.path}</em>
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          )}
          {!plan && <p className="empty">Önce tarama, sonra plan oluşturun.</p>}
          {plan && (
            <article className="drive">
              <div className="drive-head">
                <h2>
                  {plan.itemCount} öğe · {plan.status}
                </h2>
                <span className="muted">
                  dry-run: {plan.dryRun ? "evet" : "hayır"}
                </span>
              </div>
              <p className="path">Hedef kök: {plan.targetRoot}</p>
              <ul className="members">
                {plan.items.slice(0, 40).map((it) => (
                  <li key={it.id}>
                    <span>
                      <strong>
                        {it.action} · {it.category || "?"} · {it.status}
                      </strong>
                      <em>
                        {it.sourcePath} → {it.targetPath}
                      </em>
                    </span>
                  </li>
                ))}
              </ul>
              {plan.items.length > 40 && (
                <p className="meta-line">… ve {plan.items.length - 40} öğe daha</p>
              )}
            </article>
          )}
        </section>
      )}

      {tab === "recycle" && (
        <section className="panel" aria-label="Geri dönüşüm">
          <div className="actions row">
            <button
              type="button"
              className="btn ghost"
              onClick={() => refreshRecycle().catch((e) => setError(String(e)))}
            >
              Yenile
            </button>
            <button type="button" className="btn ghost" onClick={previewRecycleFirstDup} disabled={busy}>
              Dry-run önizleme
            </button>
            <button type="button" className="btn ghost" onClick={realRecycleFirstDup} disabled={busy}>
              Onaylı sandbox taşıma
            </button>
            <span className="pill">Windows Geri Dönüşüm Kutusu değil · kalıcı silme yok</span>
          </div>
          {recycle.length === 0 && (
            <p className="empty">Kayıt yok. Dry-run önizleme ile taslak oluşturulabilir.</p>
          )}
          {recycle.map((item) => (
            <article key={item.id} className="drive">
              <div className="drive-head">
                <h2>{pathName(item.originalPath)}</h2>
                <span className="muted">{item.deletedAt}</span>
              </div>
              <p className="path">{item.originalPath}</p>
              <p className="path">→ {item.recyclePath}</p>
              <p className="meta-line">
                Dosya taşınmadı (dry-run). Kalıcı silme yok.
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

function pathName(p?: string) {
  if (!p) return "—";
  const parts = p.split(/[/\\]/);
  return parts[parts.length - 1] || p;
}
