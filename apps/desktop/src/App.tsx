import { useEffect, useState, useTransition } from "react";
import {
  Onboarding,
  dismissOnboarding,
  shouldShowOnboarding,
} from "./Onboarding";

type Tab =
  | "dashboard"
  | "scan"
  | "duplicates"
  | "similar"
  | "plan"
  | "recycle"
  | "history"
  | "versions";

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

const PHASE_TR: Record<string, string> = {
  walk: "Dosyalar taranıyor",
  index: "İndeksleniyor",
  hash: "Hash hesaplanıyor",
  done: "Tamamlandı",
};

function scanProgressPercent(p: ScanProgressView | null): {
  pct: number;
  indeterminate: boolean;
  label: string;
} {
  if (!p) {
    return { pct: 0, indeterminate: true, label: "Hazırlanıyor…" };
  }
  if (p.status === "paused") {
    return {
      pct:
        p.phase === "hash" && p.filesSeen > 0
          ? Math.round((p.hashed / p.filesSeen) * 100)
          : Math.min(90, p.filesSeen),
      indeterminate: p.phase !== "hash" || p.filesSeen === 0,
      label: "Duraklatıldı",
    };
  }
  if (p.phase === "done" || p.status === "completed") {
    return { pct: 100, indeterminate: false, label: "Tamamlandı" };
  }
  if (p.phase === "hash" && p.filesSeen > 0) {
    const pct = Math.min(99, Math.round((p.hashed / p.filesSeen) * 100));
    return {
      pct,
      indeterminate: false,
      label: `Hash ${p.hashed} / ${p.filesSeen} (%${pct})`,
    };
  }
  // walk / index — toplam bilinmiyor
  return {
    pct: Math.min(85, 8 + (p.filesSeen % 80)),
    indeterminate: true,
    label: `${PHASE_TR[p.phase] || p.phase} · ${p.filesSeen} dosya`,
  };
}

const TABS: Array<[Tab, string]> = [
  ["dashboard", "Genel bakış"],
  ["scan", "Tarama"],
  ["duplicates", "Mükerrerler"],
  ["similar", "Benzer"],
  ["versions", "Sürümler"],
  ["plan", "İşlem planı"],
  ["recycle", "Geri dönüşüm"],
  ["history", "Geçmiş"],
];

function getApi() {
  return window.arkivDisk ?? window.diskYonetimi;
}

export function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    name: string;
    version?: string;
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
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [linkState, setLinkState] = useState<DiskLinkStateView | null>(null);
  const [pausedForDisconnect, setPausedForDisconnect] = useState(false);
  const [history, setHistory] = useState<HistoryEventView[]>([]);
  const [versions, setVersions] = useState<VersionFamilyView[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const api = typeof window !== "undefined" ? getApi() : undefined;
  const hasApi = !!api;

  useEffect(() => {
    setShowOnboarding(shouldShowOnboarding());
  }, []);

  useEffect(() => {
    const bridge = getApi();
    if (!bridge?.onShowHelp) return;
    return bridge.onShowHelp(() => {
      setShowOnboarding(true);
    });
  }, []);

  const titles: Record<Tab, string> = {
    dashboard: "Genel bakış",
    scan: "Tarama",
    duplicates: "Mükerrer dosyalar",
    similar: "Benzer görseller",
    versions: "Olası sürüm aileleri",
    plan: "İşlem planı",
    recycle: "Geri dönüşüm",
    history: "İşlem geçmişi",
  };

  const ledes: Record<Tab, string> = {
    dashboard:
      "Salt okunur disk listesi. Kaynak/hedef işaretleme yerel seçimdir — gerçek disk yazma yok.",
    scan: "Yalnızca örnek klasör taranır. Duraklat / iptal / devam desteklenir.",
    duplicates:
      "Korunacak kopyayı seçin. Silme yok; yalnızca onaylı tercih.",
    similar:
      "dHash benzerlik grupları. Birebir mükerrer değildir; otomatik silme yok.",
    versions:
      "Aynı isim ailesi + boyut/hash yakınlığı. Aday gruplar; silme / birleştirme yok.",
    plan: "Hedef yolları önizleyin, onaylayın, dry-run çalıştırın. Gerçek yazma kapalı.",
    recycle:
      "Uygulama geri dönüşümü. Geri alma sandbox’ta; kalıcı silme yok. Dry-run varsayılan.",
    history:
      "Tarama, plan, kopya ve geri dönüşüm olayları (SQLite). Salt okunur günlük.",
  };

  const driveRole = (id: string): DriveRole => {
    if (targetId === id) return "target";
    if (sourceIds.includes(id)) return "source";
    return "none";
  };

  const toggleSource = (id: string) => {
    setTargetId((t) => (t === id ? null : t));
    setSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const setAsTarget = (id: string) => {
    setSourceIds((prev) => prev.filter((x) => x !== id));
    setTargetId((t) => (t === id ? null : id));
  };

  const clearRoles = () => {
    setSourceIds([]);
    setTargetId(null);
    setPausedForDisconnect(false);
    setLinkState(null);
  };

  const refreshDrives = () => {
    const bridge = getApi();
    if (!bridge) {
      setError(
        "Electron API bağlı değil. Uygulamayı `npm run dev:app` ile başlatın.",
      );
      return;
    }
    startTransition(async () => {
      setError(null);
      const metaResult = await Promise.allSettled([bridge.getMeta()]);
      const drivesResult = await Promise.allSettled([bridge.listDrives()]);

      if (metaResult[0].status === "fulfilled") {
        const m = metaResult[0].value;
        setMeta({
          name: m.name,
          version: m.version,
          testdataPath: m.testdataPath,
          dbPath: m.dbPath,
        });
      }

      if (drivesResult[0].status === "fulfilled") {
        setDrives(drivesResult[0].value);
      } else {
        const raw =
          drivesResult[0].reason instanceof Error
            ? drivesResult[0].reason.message
            : String(drivesResult[0].reason);
        setError(
          raw.includes("drives:list") || raw.includes("invoking remote")
            ? "Disk listesi alınamadı. «Diskleri yenile» ile tekrar deneyin. (Güvenli mod; yazma yok.)"
            : raw,
        );
      }

      if (
        metaResult[0].status === "rejected" &&
        drivesResult[0].status === "rejected"
      ) {
        setError(
          "Uygulama köprüsü hazır değil. Uygulamayı yeniden başlatın veya Yardım’a bakın.",
        );
      }
    });
  };

  const refreshDuplicates = async () => {
    const bridge = getApi();
    if (!bridge) return;
    const list = await bridge.listDuplicates();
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
    const bridge = getApi();
    if (!bridge) return;
    return bridge.onScanProgress((p) => setProgress(p));
  }, []);

  useEffect(() => {
    const bridge = getApi();
    if (!bridge) return;
    if (sourceIds.length === 0 && !targetId) {
      setLinkState(null);
      return;
    }
    let cancelled = false;
    const known = new Map<string, DriveInfo>();
    for (const d of drives) known.set(d.id, d);

    const tick = async () => {
      try {
        const list = await bridge.listDrives();
        if (cancelled) return;
        for (const d of list) known.set(d.id, d);
        setDrives(list);
        const sourceRefs = sourceIds.map((id) => {
          const d = known.get(id);
          return {
            id,
            rootPath: d?.rootPath || id,
            letter: d?.letter,
          };
        });
        const targetRef = targetId
          ? {
              id: targetId,
              rootPath: known.get(targetId)?.rootPath || targetId,
              letter: known.get(targetId)?.letter,
            }
          : null;
        const state = await bridge.evaluateDiskLink({
          sources: sourceRefs,
          target: targetRef,
          presentDrives: list.map((d) => ({
            id: d.id,
            rootPath: d.rootPath,
            letter: d.letter,
          })),
          wasPausedForDisconnect: pausedForDisconnect,
        });
        if (cancelled) return;
        setLinkState(state);
        if (
          (state.status === "source_missing" ||
            state.status === "target_missing") &&
          !pausedForDisconnect
        ) {
          setPausedForDisconnect(true);
          if (scanning) await bridge.pauseScan();
        }
      } catch {
        /* bağlantı yoklaması — sessiz */
      }
    };
    tick();
    const timer = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceIds, targetId, pausedForDisconnect, scanning]);

  const runScan = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setScanning(true);
    setScanSummary(null);
    setError(null);
    setProgress({
      sessionId: "",
      status: "running",
      filesSeen: 0,
      bytesSeen: 0,
      hashed: 0,
      phase: "walk",
      errors: [],
    });
    setTab("scan");
    try {
      const result = await bridge.startScan({
        rootPath: meta?.testdataPath,
        label: "ornek-klasor",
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
    const bridge = getApi();
    if (!bridge) return;
    setBusy(true);
    setBusyLabel("Benzer görseller analiz ediliyor…");
    setError(null);
    try {
      const groups = await bridge.analyzeSimilar({ threshold: 10 });
      setSimilar(groups);
      setTab("similar");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const buildPlan = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setBusy(true);
    setBusyLabel("İşlem planı oluşturuluyor…");
    setError(null);
    setPlanMsg(null);
    try {
      const p = await bridge.createPlan({
        defaultAction: "copy",
      });
      setPlan(p);
      setTab("plan");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const approveAndDryRun = async () => {
    const bridge = getApi();
    if (!bridge || !plan) return;
    setBusy(true);
    setBusyLabel("Dry-run çalışıyor…");
    setError(null);
    try {
      await bridge.approvePlan(plan.id);
      const executed = await bridge.executePlan(plan.id);
      setPlan(executed.plan);
      setPlanMsg(
        `Dry-run tamam: ${executed.results.length} öğe. Gerçek yazma yok. (${executed.results.filter((r) => r.status === "dry_run").length} simülasyon)`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const approveAndRealSandboxCopy = async () => {
    const bridge = getApi();
    if (!bridge || !plan) return;
    const ok = window.confirm(
      "Gerçek kopya yalnızca uygulama sandbox hedefine yazılır. Silme yok. Devam?",
    );
    if (!ok) return;
    setBusy(true);
    setBusyLabel("Sandbox kopya çalışıyor…");
    setError(null);
    try {
      await bridge.approvePlan(plan.id);
      const executed = await bridge.executePlan(plan.id, {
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
      setBusyLabel(null);
    }
  };

  const runClassify = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setBusy(true);
    setBusyLabel("Sınıflandırma çalışıyor…");
    try {
      const results = await bridge.classifyIndexed();
      setClassifications(results);
      setTab("plan");
      setPlanMsg(
        `Sınıflandırma: ${results.length} dosya (uzantı+imza+iskelet metadata).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const refreshRecycle = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setRecycle(await bridge.listRecycle());
  };

  const previewRecycleFirstDup = async () => {
    const bridge = getApi();
    if (!bridge) return;
    const victim = groups[0]?.members.find(
      (m) => m.fileId !== keepMap[groups[0].id],
    );
    if (!victim) {
      setError("Önce tarama + mükerrer grup ve korunacak seçimi gerekir.");
      return;
    }
    setBusy(true);
    try {
      const out = await bridge.previewRecycle(victim.fullPath);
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
    const bridge = getApi();
    if (!bridge) return;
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
      const out = await bridge.moveToRecycle!(victim.fullPath, {
        forceRealWrite: true,
        confirmPhrase: "GERCEK_KOPYA_ONAY",
      });
      setPlanMsg(out.message || "Geri dönüşüm taşıma tamam.");
      await refreshRecycle();
      setTab("recycle");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const restoreItem = async (itemId: string, real: boolean) => {
    const bridge = getApi();
    if (!bridge) return;
    if (real) {
      const ok = window.confirm(
        "Sandbox geri yükleme: recycle → orijinal yol (kopya). Kalıcı silme yok. Devam?",
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const out = await bridge.restoreRecycle(
        itemId,
        real
          ? { forceRealWrite: true, confirmPhrase: "GERCEK_KOPYA_ONAY" }
          : {},
      );
      setPlanMsg(out.message);
      await refreshRecycle();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const acknowledgeReconnect = () => {
    setPausedForDisconnect(false);
    setLinkState((s) =>
      s
        ? {
            ...s,
            status: "ok",
            canResume: false,
            message: "Bağlantı onaylandı.",
            uiHint: "Bağlantı sağlıklı.",
          }
        : s,
    );
  };

  const refreshHistory = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setHistory(await bridge.listHistory({ limit: 80 }));
  };

  const runVersions = async () => {
    const bridge = getApi();
    if (!bridge) return;
    setBusy(true);
    setBusyLabel("Sürüm aileleri analiz ediliyor…");
    try {
      const families = await bridge.analyzeVersions();
      setVersions(families);
      setTab("versions");
      setPlanMsg(`Sürüm adayları: ${families.length} aile (silmesiz).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const scanBar = scanProgressPercent(progress);

  const closeOnboarding = (dontShowAgain: boolean) => {
    if (dontShowAgain) dismissOnboarding();
    setShowOnboarding(false);
  };

  return (
    <div className="app">
      <Onboarding open={showOnboarding} onClose={closeOnboarding} />

      <header className="top">
        <div>
          <p className="brand">{meta?.name ?? "ArkivDisk"}</p>
          <h1>{titles[tab]}</h1>
          <p className="lede">{ledes[tab]}</p>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => setShowOnboarding(true)}
          >
            Yardım
          </button>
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
        </div>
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
        {sourceIds.length > 0 && (
          <span className="pill">{sourceIds.length} kaynak seçili</span>
        )}
        {targetId && <span className="pill">1 hedef seçili</span>}
        {linkState && linkState.status !== "ok" && (
          <span
            className={`pill ${linkState.status === "awaiting_reconnect" ? "ok" : "warn"}`}
          >
            Bağlantı: {linkState.status}
          </span>
        )}
      </section>

      {linkState && linkState.status !== "ok" && (
        <aside className="link-banner" role="status">
          <p>
            <strong>{linkState.message}</strong>
          </p>
          <p className="meta-line">{linkState.uiHint}</p>
          {linkState.canResume && (
            <button
              type="button"
              className="btn ghost"
              onClick={acknowledgeReconnect}
            >
              Bağlantıyı onayla / devam hazır
            </button>
          )}
        </aside>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {planMsg && tab !== "plan" && <p className="ok-msg">{planMsg}</p>}

      {busy && busyLabel && (
        <aside className="progress-panel" aria-live="polite">
          <div className="progress-head">
            <strong>{busyLabel}</strong>
            <span className="muted">Çalışıyor…</span>
          </div>
          <div
            className="progress-track indeterminate"
            role="progressbar"
            aria-valuetext={busyLabel}
          >
            <div className="progress-fill" />
          </div>
        </aside>
      )}

      {tab === "dashboard" && (
        <section className="drives" aria-label="Bağlı diskler">
          <p className="meta-line">
            Kaynak/hedef işaretleme yalnızca seçim durumudur. Bu ekrandan gerçek
            diske yazılmaz / formatlanmaz.
          </p>
          {drives.length === 0 && !error && (
            <p className="empty">
              Henüz disk listesi yok. «Diskleri yenile» ile tekrar deneyin veya
              Yardım’dan güvenli akışı okuyun.
            </p>
          )}
          {drives.map((drive) => {
            const pct =
              drive.totalBytes > 0
                ? Math.round((drive.usedBytes / drive.totalBytes) * 100)
                : 0;
            const role = driveRole(drive.id);
            return (
              <article
                key={drive.id}
                className={`drive role-${role}`}
                data-role={role}
              >
                <div className="drive-head">
                  <h2>
                    {drive.letter}: {drive.label || "Adsız birim"}
                  </h2>
                  <span className="muted">
                    {drive.fileSystem || "?"} ·{" "}
                    {drive.isRemovable ? "Taşınabilir" : "Yerel"}
                    {role !== "none" && (
                      <>
                        {" "}
                        ·{" "}
                        <strong>
                          {role === "source" ? "Kaynak" : "Hedef"}
                        </strong>
                      </>
                    )}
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
                <div className="actions row tight">
                  <button
                    type="button"
                    className={`btn ghost ${role === "source" ? "active-role" : ""}`}
                    onClick={() => toggleSource(drive.id)}
                  >
                    {role === "source" ? "Kaynak ✓" : "Kaynak yap"}
                  </button>
                  <button
                    type="button"
                    className={`btn ghost ${role === "target" ? "active-role" : ""}`}
                    onClick={() => setAsTarget(drive.id)}
                  >
                    {role === "target" ? "Hedef ✓" : "Hedef yap"}
                  </button>
                </div>
              </article>
            );
          })}
          <div className="actions row">
            <button type="button" className="btn ghost" onClick={clearRoles}>
              Seçimleri temizle
            </button>
            <button
              type="button"
              className="btn"
              onClick={runScan}
              disabled={scanning || !hasApi}
            >
              Örnek klasörü tara
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={runSimilar}
              disabled={busy || !hasApi}
            >
              Benzer analiz
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={buildPlan}
              disabled={busy || !hasApi}
            >
              Plan oluştur
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={runClassify}
              disabled={busy || !hasApi}
            >
              Sınıflandır
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={runVersions}
              disabled={busy || !hasApi}
            >
              Sürüm adayları
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                refreshHistory()
                  .then(() => setTab("history"))
                  .catch((e) => setError(String(e)));
              }}
              disabled={!hasApi}
            >
              Geçmiş
            </button>
          </div>
        </section>
      )}

      {tab === "scan" && (
        <section className="panel" aria-label="Tarama">
          <div className="actions row">
            <button
              type="button"
              className="btn"
              onClick={runScan}
              disabled={scanning || !hasApi}
            >
              {scanning ? "Taranıyor…" : "Örnek klasörü tara"}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!scanning}
              onClick={() => getApi()?.pauseScan()}
            >
              Duraklat
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!scanning}
              onClick={() => getApi()?.resumeScan()}
            >
              Devam
            </button>
            <button
              type="button"
              className="btn ghost danger"
              disabled={!scanning}
              onClick={() => getApi()?.cancelScan()}
            >
              İptal
            </button>
          </div>
          {!progress && !scanSummary && (
            <p className="empty">
              Henüz tarama yok. «Örnek klasörü tara» ile güvenli deneme
              taramasını başlatın.
            </p>
          )}
          {progress && (
            <article className="drive">
              <div className="drive-head">
                <h2>
                  {PHASE_TR[progress.phase] || progress.phase}
                  {progress.status === "paused" ? " (duraklatıldı)" : ""}
                </h2>
                <span className="muted">
                  {scanBar.indeterminate
                    ? scanBar.label
                    : `%${scanBar.pct}`}
                </span>
              </div>
              <div
                className={`progress-track ${scanBar.indeterminate ? "indeterminate" : ""}`}
                role="progressbar"
                aria-valuenow={scanBar.indeterminate ? undefined : scanBar.pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuetext={scanBar.label}
              >
                <div
                  className="progress-fill"
                  style={
                    scanBar.indeterminate
                      ? undefined
                      : { width: `${scanBar.pct}%` }
                  }
                />
              </div>
              <p className="meta-line">
                {scanBar.label} · Dosya {progress.filesSeen} · Hash{" "}
                {progress.hashed} · {formatBytes(progress.bytesSeen)}
                {scanning ? " · canlı" : ""}
              </p>
              {progress.currentPath && (
                <p className="path">{progress.currentPath}</p>
              )}
            </article>
          )}
          {scanSummary && <p className="ok-msg">{scanSummary}</p>}
        </section>
      )}

      {tab === "duplicates" && (
        <section className="panel" aria-label="Mükerrerler">
          <div className="actions row">
            <button
              type="button"
              className="btn ghost"
              onClick={() =>
                refreshDuplicates().catch((e) => setError(String(e)))
              }
            >
              Yenile
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={previewRecycleFirstDup}
              disabled={busy}
            >
              Seçilmeyen için geri dönüşüm önizle
            </button>
            <span className="pill">Silme yok</span>
          </div>
          {groups.length === 0 && (
            <p className="empty">
              Mükerrer grup yok. Önce taramayı tamamlayın; sonuçlar burada
              listelenir.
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
            </article>
          ))}
        </section>
      )}

      {tab === "similar" && (
        <section className="panel" aria-label="Benzer">
          <div className="actions row">
            <button
              type="button"
              className="btn"
              onClick={runSimilar}
              disabled={busy || !hasApi}
            >
              {busy ? "Analiz…" : "Benzer görsel analizi"}
            </button>
            <span className="pill">Otomatik silme yok</span>
          </div>
          {similar.length === 0 && (
            <p className="empty">
              Benzer grup yok. Önce örnek klasörü tarayıp analiz edin.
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
                      <strong>
                        {m.name || pathName(m.path || m.fullPath)}
                      </strong>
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
            <button
              type="button"
              className="btn"
              onClick={buildPlan}
              disabled={busy || !hasApi}
            >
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
          {!plan && (
            <p className="empty">
              Plan yok. Önce tarama yapın, sonra «Plan oluştur» ile dry-run
              önizleme alın.
            </p>
          )}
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
                <p className="meta-line">
                  … ve {plan.items.length - 40} öğe daha
                </p>
              )}
            </article>
          )}
        </section>
      )}

      {tab === "versions" && (
        <section className="panel" aria-label="Sürüm aileleri">
          <div className="actions row">
            <button
              type="button"
              className="btn"
              onClick={runVersions}
              disabled={busy || !hasApi}
            >
              Analiz et
            </button>
            <span className="pill">Silme yok · yalnız aday gruplar</span>
          </div>
          {versions.length === 0 && (
            <p className="empty">
              Sürüm ailesi yok. Önce örnek klasörü tarayıp analiz edin.
            </p>
          )}
          {versions.map((fam) => (
            <article key={fam.id} className="drive">
              <div className="drive-head">
                <h2>{fam.groupKey}</h2>
                <span className="muted">{fam.members.length} dosya</span>
              </div>
              <p className="meta-line">{fam.reason}</p>
              <ul className="members">
                {fam.members.map((m) => (
                  <li key={m.fileId}>
                    <span>
                      <strong>{m.name}</strong>
                      <em>
                        {formatBytes(m.sizeBytes)}
                        {m.hash ? ` · ${m.hash.slice(0, 12)}…` : ""}
                      </em>
                      <em>{m.fullPath}</em>
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {tab === "history" && (
        <section className="panel" aria-label="İşlem geçmişi">
          <div className="actions row">
            <button
              type="button"
              className="btn ghost"
              onClick={() => refreshHistory().catch((e) => setError(String(e)))}
            >
              Yenile
            </button>
            <span className="pill">SQLite · salt okunur günlük</span>
          </div>
          {history.length === 0 && (
            <p className="empty">
              Kayıt yok. Tarama / plan / geri dönüşüm sonrası burada görünür.
            </p>
          )}
          {history.map((ev) => (
            <article key={ev.id} className="drive">
              <div className="drive-head">
                <h2>{ev.eventType}</h2>
                <span className="muted">{ev.createdAt}</span>
              </div>
              {ev.planId && <p className="meta-line">plan: {ev.planId}</p>}
              {ev.detail && (
                <p className="path">{JSON.stringify(ev.detail)}</p>
              )}
            </article>
          ))}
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
            <button
              type="button"
              className="btn ghost"
              onClick={previewRecycleFirstDup}
              disabled={busy}
            >
              Dry-run önizleme
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={realRecycleFirstDup}
              disabled={busy}
            >
              Onaylı sandbox taşıma
            </button>
            <span className="pill">
              Windows Geri Dönüşüm Kutusu değil · kalıcı silme yok
            </span>
          </div>
          {recycle.length === 0 && (
            <p className="empty">
              Kayıt yok. Dry-run önizleme ile taslak oluşturulabilir.
            </p>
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
                Kalıcı silme yok. Geri yükleme sandbox yollarında kopya bırakır.
              </p>
              <div className="actions row tight">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => restoreItem(item.id, false)}
                >
                  Geri al (dry-run)
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => restoreItem(item.id, true)}
                >
                  Onaylı sandbox geri al
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      <footer className="about">
        <strong>ArkivDisk</strong>
        {meta?.version ? ` · v${meta.version}` : " · v0.3.0"} — güvenli tarama,
        mükerrer analizi ve onaylı arşiv planı. Dry-run varsayılan; kalıcı silme
        yok.
      </footer>
    </div>
  );
}

function pathName(p?: string) {
  if (!p) return "—";
  const parts = p.split(/[/\\]/);
  return parts[parts.length - 1] || p;
}
