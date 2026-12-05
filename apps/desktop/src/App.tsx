import { useCallback, useEffect, useRef, useState } from "react";
import {
  Onboarding,
  dismissOnboarding,
  shouldShowOnboarding,
} from "./Onboarding";
import { OrganizePanel } from "./OrganizePanel";
import { hasApi, invoke, requireMethod, subscribe, type RunFn } from "./api";
import { toUserError, type UserError } from "./errors";
import {
  ACTION_TR,
  EVENT_TR,
  ITEM_STATUS_TR,
  describeEvent,
  formatBytes,
  formatDate,
  formatNumber,
  isSystemDrive,
  pathName,
} from "./format";
import {
  Btn,
  ConfirmDialog,
  ErrorBanner,
  Notice,
  ProgressBar,
  Spinner,
  type ConfirmRequest,
} from "./ui";

type Tab =
  | "dashboard"
  | "organize"
  | "scan"
  | "duplicates"
  | "similar"
  | "history"
  | "versions"
  | "plan"
  | "recycle";

const MAIN_TABS: Array<[Tab, string]> = [
  ["dashboard", "Genel bakış"],
  ["organize", "Diski düzenle"],
  ["scan", "Tarama"],
  ["duplicates", "Mükerrerler"],
  ["similar", "Benzer görseller"],
  ["history", "Geçmiş"],
];

const ADVANCED_TABS: Array<[Tab, string]> = [
  ["versions", "Dosya sürümleri"],
  ["plan", "Kopyalama planı"],
  ["recycle", "Geri dönüşüm"],
];

const TITLES: Record<Tab, string> = {
  dashboard: "Genel bakış",
  organize: "Diski düzenle",
  scan: "Tarama",
  duplicates: "Mükerrer dosyalar",
  similar: "Benzer görseller",
  versions: "Dosya sürümleri",
  plan: "Kopyalama planı",
  recycle: "Geri dönüşüm",
  history: "Geçmiş",
};

const LEDES: Record<Tab, string> = {
  dashboard:
    "Bağlı disklerinizi görün; bir diski türüne göre düzenleyin ya da tarayın.",
  organize:
    "Seçtiğiniz diskteki dosyaları türüne göre klasörlere ayırın. Önce önizleme görürsünüz; onaylamadan hiçbir dosya taşınmaz.",
  scan: "Diskteki dosyaları tarayarak birebir aynı ve benzer dosyaları bulun.",
  duplicates: "Birebir aynı dosyalar. Saklamak istediğiniz kopyayı seçin.",
  similar:
    "Birebir aynı olmasa da birbirine çok benzeyen fotoğraflar. Hiçbir dosya otomatik silinmez.",
  versions:
    "Aynı dosyanın farklı sürümleri olabilecek gruplar. Yalnızca öneridir; hiçbir şey değiştirilmez.",
  plan: "Taranan dosyaların uygulamanın kendi klasörüne kopyalanma planı. Özgün dosyalar değişmez.",
  recycle:
    "Uygulamanın kendi geri dönüşüm alanı (Windows Geri Dönüşüm Kutusu değildir). Dosyalar kalıcı olarak silinmez.",
  history: "Yaptığınız tarama, düzenleme ve kopyalama işlemleri.",
};

const PHASE_TR: Record<string, string> = {
  walk: "Dosyalar taranıyor",
  index: "Dosyalar kaydediliyor",
  hash: "Dosyalar karşılaştırılıyor",
  done: "Tamamlandı",
};

const ADVANCED_SET = new Set<Tab>(ADVANCED_TABS.map(([id]) => id));
/** core: RECYCLE_MOVE_CONFIRM_PHRASE / REAL_WRITE_CONFIRM_PHRASE */
const WRITE_CONFIRM = "GERCEK_KOPYA_ONAY";

function scanProgressView(p: ScanProgressView | null): {
  pct: number | null;
  label: string;
} {
  if (!p) return { pct: null, label: "Hazırlanıyor…" };
  if (p.status === "paused") {
    return {
      pct:
        p.phase === "hash" && p.filesSeen > 0
          ? Math.round((p.hashed / p.filesSeen) * 100)
          : null,
      label: "Duraklatıldı",
    };
  }
  if (p.phase === "done" || p.status === "completed") {
    return { pct: 100, label: "Tamamlandı" };
  }
  if (p.phase === "hash" && p.filesSeen > 0) {
    const pct = Math.min(99, Math.round((p.hashed / p.filesSeen) * 100));
    return {
      pct,
      label: `${PHASE_TR.hash}: ${formatNumber(p.hashed)} / ${formatNumber(p.filesSeen)}`,
    };
  }
  return {
    pct: null,
    label: `${PHASE_TR[p.phase] || "Çalışıyor"} · ${formatNumber(p.filesSeen)} dosya`,
  };
}

export function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [drivesLoaded, setDrivesLoaded] = useState(false);
  const [selectedDriveId, setSelectedDriveId] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    name: string;
    version?: string;
    testdataPath: string;
  } | null>(null);

  const [error, setError] = useState<UserError | null>(null);
  const [notice, setNotice] = useState<{
    tone: "ok" | "info" | "warn";
    text: string;
  } | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [busyQuiet, setBusyQuiet] = useState(false);
  const busyRef = useRef<string | null>(null);

  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null);

  const [scanned, setScanned] = useState(false);
  const [progress, setProgress] = useState<ScanProgressView | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [groups, setGroups] = useState<DuplicateGroupView[]>([]);
  const [keepMap, setKeepMap] = useState<Record<string, string>>({});
  const [recycledIds, setRecycledIds] = useState<Set<string>>(new Set());
  const [similar, setSimilar] = useState<SimilarGroupView[]>([]);
  const [similarRan, setSimilarRan] = useState(false);
  const [versions, setVersions] = useState<VersionFamilyView[]>([]);
  const [versionsRan, setVersionsRan] = useState(false);
  const [plan, setPlan] = useState<OperationPlanView | null>(null);
  const [recycle, setRecycle] = useState<RecycleItemView[]>([]);
  const [history, setHistory] = useState<HistoryEventView[]>([]);

  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [linkState, setLinkState] = useState<DiskLinkStateView | null>(null);
  const [pausedForDisconnect, setPausedForDisconnect] = useState(false);

  const apiReady = hasApi();
  const busy = busyKey !== null;
  const scanning = busyKey === "scan";

  /* ---------- Tek kapıdan çalıştırıcı: kilit + etiket + sade hata ---------- */

  const run: RunFn = useCallback(async (key, label, fn, opts) => {
    if (busyRef.current) return undefined; // çift tıklama / eşzamanlı çağrı
    busyRef.current = key;
    setBusyKey(key);
    setBusyLabel(label);
    setBusyQuiet(!!opts?.quiet);
    setError(null);
    try {
      return await invoke(fn);
    } catch (err) {
      setError(toUserError(err));
      return undefined;
    } finally {
      busyRef.current = null;
      setBusyKey(null);
      setBusyLabel(null);
      setBusyQuiet(false);
    }
  }, []);

  /** Kilitsiz kısa çağrı (tarama duraklat/devam/iptal gibi). */
  const quick = useCallback(
    async (fn: (api: ArkivDiskApi) => Promise<unknown>) => {
      try {
        await invoke(fn);
      } catch (err) {
        setError(toUserError(err));
      }
    },
    [],
  );

  const ask = useCallback(
    (req: ConfirmRequest) =>
      new Promise<boolean>((resolve) => {
        confirmResolver.current = resolve;
        setConfirmReq(req);
      }),
    [],
  );

  const onConfirmResult = useCallback((ok: boolean) => {
    confirmResolver.current?.(ok);
    confirmResolver.current = null;
    setConfirmReq(null);
  }, []);

  const goTab = (next: Tab) => {
    setTab(next);
    setNotice(null);
    if (ADVANCED_SET.has(next)) setShowAdvanced(true);
  };

  /* ---------- Veri yenileme ---------- */

  const refreshDrives = useCallback(async () => {
    const list = await run("drives", "Diskler yenileniyor…", (api) =>
      api.listDrives(),
    );
    if (list) setDrives(list);
    setDrivesLoaded(true);
  }, [run]);

  const applyDuplicates = (list: DuplicateGroupView[]) => {
    setGroups(list);
    setRecycledIds(new Set());
    setKeepMap((prev) => {
      const next = { ...prev };
      for (const g of list) {
        if (!next[g.id] && g.members[0]) next[g.id] = g.members[0].fileId;
      }
      return next;
    });
  };

  const refreshDuplicates = async () => {
    const list = await run("dups", "Liste yenileniyor…", (api) =>
      api.listDuplicates(),
    );
    if (list) applyDuplicates(list);
  };

  const refreshRecycle = useCallback(async () => {
    const list = await run("recycle-list", "Liste yenileniyor…", (api) =>
      api.listRecycle(),
    );
    if (list) setRecycle(list);
  }, [run]);

  const refreshHistory = useCallback(async () => {
    const list = await run("history", "Geçmiş yükleniyor…", (api) =>
      api.listHistory({ limit: 80 }),
    );
    if (list) setHistory(list);
  }, [run]);

  /* ---------- Başlangıç ---------- */

  useEffect(() => {
    setShowOnboarding(shouldShowOnboarding());
  }, []);

  useEffect(
    () =>
      subscribe((api) => api.onShowHelp?.(() => setShowOnboarding(true))),
    [],
  );

  useEffect(() => subscribe((api) => api.onScanProgress((p) => setProgress(p))), []);

  useEffect(() => {
    if (!hasApi()) return;
    void refreshDrives();
    invoke(async (api) => {
      const m = await api.getMeta();
      setMeta({
        name: m.name,
        version: m.version,
        testdataPath: m.testdataPath,
      });
      // Önceden tarama yapıldı mı? (analiz düğmelerini buna göre açarız)
      const events = await api.listHistory({ limit: 300 });
      if (events.some((e) => e.eventType === "scan_done")) setScanned(true);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab === "history") void refreshHistory();
    if (tab === "recycle") void refreshRecycle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  /* ---------- Disk bağlantı yoklaması (kaynak/hedef işaretliyken) ---------- */

  useEffect(() => {
    if (sourceIds.length === 0 && !targetId) {
      setLinkState(null);
      return;
    }
    let cancelled = false;
    const known = new Map<string, DriveInfo>();
    for (const d of drives) known.set(d.id, d);

    const tick = async () => {
      try {
        await invoke(async (api) => {
          const list = await api.listDrives();
          if (cancelled) return;
          for (const d of list) known.set(d.id, d);
          setDrives(list);
          const sourceRefs = sourceIds.map((id) => {
            const d = known.get(id);
            return { id, rootPath: d?.rootPath || id, letter: d?.letter };
          });
          const targetRef = targetId
            ? {
                id: targetId,
                rootPath: known.get(targetId)?.rootPath || targetId,
                letter: known.get(targetId)?.letter,
              }
            : null;
          const state = await api.evaluateDiskLink({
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
            if (scanning) await api.pauseScan();
          }
        });
      } catch {
        /* arka plan yoklaması — sessiz */
      }
    };
    void tick();
    const timer = window.setInterval(tick, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceIds, targetId, pausedForDisconnect, scanning]);

  /* ---------- Disk seçimi / rol işaretleme ---------- */

  const selectedDrive = drives.find((d) => d.id === selectedDriveId) ?? null;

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

  /* ---------- İşlemler ---------- */

  const runScan = async (target: { rootPath?: string; label: string }) => {
    setScanSummary(null);
    setNotice(null);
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
    const out = await run(
      "scan",
      "Tarama sürüyor…",
      async (api) => {
        const r = await api.startScan({
          rootPath: target.rootPath,
          label: target.label,
        });
        const dups = await api.listDuplicates();
        return { r, dups };
      },
      { quiet: true },
    );
    if (out) {
      setProgress(out.r.progress);
      setScanSummary(
        `${formatNumber(out.r.progress.filesSeen)} dosya tarandı, ${formatNumber(out.r.duplicateCount)} mükerrer grup bulundu.`,
      );
      applyDuplicates(out.dups);
      setScanned(true);
    } else {
      setProgress(null);
    }
  };

  const pickFolderAndScan = async () => {
    const picker = window.arkivDisk?.pickFolder;
    if (!picker) return;
    let folder: string | null = null;
    try {
      folder = await picker({ title: "Taranacak klasörü seçin" });
    } catch (e) {
      setError(toUserError(e));
      return;
    }
    if (!folder) return;
    const label = folder.split(/[\\/]/).filter(Boolean).pop() || folder;
    void runScan({ rootPath: folder, label });
  };

  const startDriveScan = (d: DriveInfo | null) => {
    if (!d) return;
    setSelectedDriveId(d.id);
    void runScan({ rootPath: d.rootPath, label: d.label || `${d.letter}:` });
  };

  const runSimilar = async () => {
    const out = await run("similar", "Benzer görseller aranıyor…", (api) =>
      api.analyzeSimilar({ threshold: 10 }),
    );
    if (out) {
      setSimilar(out);
      setSimilarRan(true);
    }
  };

  const runVersions = async () => {
    const out = await run("versions", "Dosya sürümleri inceleniyor…", (api) =>
      api.analyzeVersions(),
    );
    if (out) {
      setVersions(out);
      setVersionsRan(true);
    }
  };

  const buildPlan = async () => {
    setNotice(null);
    const out = await run("plan", "Plan hazırlanıyor…", (api) =>
      api.createPlan({ defaultAction: "copy" }),
    );
    if (out) setPlan(out);
  };

  const dryRunPlan = async () => {
    if (!plan) return;
    const out = await run("plan-dry", "Plan deneniyor…", async (api) => {
      await api.approvePlan(plan.id);
      return api.executePlan(plan.id);
    });
    if (out) {
      setPlan(out.plan);
      setNotice({
        tone: "ok",
        text: `Deneme tamamlandı: ${formatNumber(out.results.length)} öğe kontrol edildi. Hiçbir dosya kopyalanmadı.`,
      });
    }
  };

  const copyPlan = async () => {
    if (!plan) return;
    const ok = await ask({
      title: "Planı uygula",
      body: (
        <p>
          {formatNumber(plan.itemCount)} dosya uygulamanın kendi klasörüne
          kopyalanacak. Özgün dosyalarınız değişmez ve hiçbir şey silinmez.
        </p>
      ),
      confirmLabel: "Kopyala",
    });
    if (!ok) return;
    const out = await run("plan-copy", "Dosyalar kopyalanıyor…", async (api) => {
      await api.approvePlan(plan.id);
      return api.executePlan(plan.id, {
        forceRealWrite: true,
        confirmPhrase: WRITE_CONFIRM,
      });
    });
    if (out) {
      setPlan(out.plan);
      const copied = out.results.filter((r) => r.status === "copied").length;
      setNotice({
        tone: "ok",
        text: `${formatNumber(copied)} dosya kopyalandı. Özgün dosyalar silinmedi.`,
      });
    }
  };

  const recycleGroup = async (group: DuplicateGroupView) => {
    const victims = group.members.filter(
      (m) => m.fileId !== keepMap[group.id] && !recycledIds.has(m.fileId),
    );
    if (victims.length === 0) return;
    const ok = await ask({
      title: "Seçilmeyen kopyaları geri dönüşüme al",
      body: (
        <>
          <p>
            Saklamayı seçtiğiniz kopya yerinde kalır. Şu {victims.length} dosya
            uygulamanın geri dönüşüm alanına taşınır (kalıcı silinmez, sonradan
            geri yüklenebilir):
          </p>
          <ul className="plain-list">
            {victims.map((v) => (
              <li key={v.fileId}>
                <span className="path">{v.fullPath}</span>
              </li>
            ))}
          </ul>
        </>
      ),
      confirmLabel: "Geri dönüşüme al",
      danger: true,
    });
    if (!ok) return;
    const doneIds: string[] = [];
    const count = await run(
      `recycle-${group.id}`,
      "Dosyalar geri dönüşüme alınıyor…",
      async (api) => {
        const move = requireMethod(api, "moveToRecycle");
        for (const v of victims) {
          await move(v.fullPath, {
            forceRealWrite: true,
            confirmPhrase: WRITE_CONFIRM,
          });
          doneIds.push(v.fileId);
        }
        return doneIds.length;
      },
    );
    if (doneIds.length > 0) {
      setRecycledIds((prev) => new Set([...prev, ...doneIds]));
    }
    if (count) {
      setNotice({
        tone: "ok",
        text: `${formatNumber(count)} dosya geri dönüşüm alanına taşındı. Geri yüklemek için Gelişmiş › Geri dönüşüm ekranını kullanın.`,
      });
    }
  };

  const restoreItem = async (item: RecycleItemView) => {
    const ok = await ask({
      title: "Dosyayı geri yükle",
      body: (
        <p>
          <strong>{pathName(item.originalPath)}</strong> eski konumuna geri
          konulacak:
          <br />
          <span className="path">{item.originalPath}</span>
        </p>
      ),
      confirmLabel: "Geri yükle",
    });
    if (!ok) return;
    const out = await run(
      `restore-${item.id}`,
      "Dosya geri yükleniyor…",
      (api) =>
        api.restoreRecycle(item.id, {
          forceRealWrite: true,
          confirmPhrase: WRITE_CONFIRM,
        }),
    );
    if (out) {
      setNotice({
        tone: out.ok ? "ok" : "warn",
        text: out.ok ? "Dosya geri yüklendi." : out.message,
      });
      await refreshRecycle();
    }
  };

  const undoOrganizeFromHistory = async (planId: string) => {
    const ok = await ask({
      title: "Düzenlemeyi geri al",
      body: (
        <p>
          Bu düzenlemede taşınan dosyalar eski klasörlerine geri konacak. Eski
          yerinde aynı adlı bir dosya varsa üzerine yazılmaz.
        </p>
      ),
      confirmLabel: "Geri al",
    });
    if (!ok) return;
    const out = await run("history-undo", "Değişiklikler geri alınıyor…", (api) =>
      requireMethod(api, "undoDiskOrganize")(planId),
    );
    if (out) {
      setNotice({
        tone: out.conflicts + out.failed > 0 ? "warn" : "ok",
        text: `${formatNumber(out.restored)} dosya eski yerine konuldu${out.conflicts ? `, ${formatNumber(out.conflicts)} çakışma nedeniyle bırakıldı` : ""}.`,
      });
      await refreshHistory();
    }
  };

  const closeOnboarding = (dontShowAgain: boolean) => {
    if (dontShowAgain) dismissOnboarding();
    setShowOnboarding(false);
  };

  const scanView = scanProgressView(progress);
  const needScan = !scanned;

  /* ---------- Görünüm ---------- */

  const visibleGroups = groups
    .map((g) => ({
      ...g,
      members: g.members.filter((m) => !recycledIds.has(m.fileId)),
    }))
    .filter((g) => g.members.length >= 2);

  const undoneOrganizePlans = new Set(
    history
      .filter((e) => e.eventType === "disk_organize_undone" && e.planId)
      .map((e) => e.planId as string),
  );

  return (
    <div className="app">
      <Onboarding open={showOnboarding} onClose={closeOnboarding} />
      <ConfirmDialog request={confirmReq} onResult={onConfirmResult} />

      <header className="top">
        <div>
          <p className="brand">{meta?.name ?? "ArkivDisk"}</p>
          <h1>{TITLES[tab]}</h1>
          <p className="lede">{LEDES[tab]}</p>
        </div>
        <div className="top-actions">
          <Btn variant="ghost" onClick={() => setShowOnboarding(true)}>
            Yardım
          </Btn>
          {(tab === "dashboard" || tab === "organize") && (
            <Btn
              onClick={refreshDrives}
              loading={busyKey === "drives"}
              disabled={busy || !apiReady}
            >
              Diskleri yenile
            </Btn>
          )}
        </div>
      </header>

      <nav className="nav" aria-label="Ekranlar">
        {MAIN_TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`nav-item ${tab === id ? "active" : ""}`}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => goTab(id)}
          >
            {label}
          </button>
        ))}
        <span className="nav-sep" aria-hidden="true" />
        <button
          type="button"
          className="nav-item nav-more"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
        >
          Gelişmiş {showAdvanced ? "▴" : "▾"}
        </button>
        {showAdvanced &&
          ADVANCED_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${tab === id ? "active" : ""}`}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => goTab(id)}
            >
              {label}
            </button>
          ))}
      </nav>

      {!apiReady && (
        <Notice tone="warn">
          Masaüstü uygulamasına bağlanılamadı. Uygulamayı kapatıp yeniden açın.
        </Notice>
      )}

      {linkState && linkState.status !== "ok" && (
        <aside className="banner banner-warn" role="status">
          <div className="banner-body">
            <p className="banner-title">{linkState.message}</p>
            <p className="muted">{linkState.uiHint}</p>
            {linkState.canResume && (
              <Btn onClick={acknowledgeReconnect}>Bağlantıyı onayla</Btn>
            )}
          </div>
        </aside>
      )}

      {error && <ErrorBanner error={error} onClose={() => setError(null)} />}
      {notice && (
        <Notice tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      {busy && busyLabel && !busyQuiet && (
        <aside className="card busy-card" aria-live="polite">
          <div className="row between">
            <strong className="row">
              <Spinner />
              {busyLabel}
            </strong>
          </div>
          <ProgressBar percent={null} label={busyLabel} />
        </aside>
      )}

      {/* ---------------- Genel bakış ---------------- */}
      {tab === "dashboard" && (
        <section className="stack" aria-label="Bağlı diskler">
          {drivesLoaded && drives.length === 0 && (
            <p className="empty">
              Bağlı disk bulunamadı. Diski takıp «Diskleri yenile»ye basın.
            </p>
          )}
          {!drivesLoaded && apiReady && <p className="muted">Diskler aranıyor…</p>}
          <div className="drive-grid">
            {drives.map((drive) => {
              const pct =
                drive.totalBytes > 0
                  ? Math.round((drive.usedBytes / drive.totalBytes) * 100)
                  : 0;
              const role = driveRole(drive.id);
              const system = isSystemDrive(drive);
              return (
                <article
                  key={drive.id}
                  className={`card drive role-${role}`}
                >
                  <div className="row between">
                    <h2>
                      {drive.letter}: {drive.label || "Adsız disk"}
                    </h2>
                    <span className="badge">
                      {system
                        ? "Sistem diski"
                        : drive.isRemovable
                          ? "Taşınabilir"
                          : "Yerel disk"}
                    </span>
                  </div>
                  <div className="bar" aria-hidden>
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="muted">
                    {formatBytes(drive.usedBytes)} dolu ·{" "}
                    {formatBytes(drive.freeBytes)} boş ·{" "}
                    {formatBytes(drive.totalBytes)} · {drive.fileSystem || "?"}
                  </p>
                  <div className="row">
                    <Btn
                      variant="primary"
                      disabled={busy || !apiReady || system}
                      title={
                        system ? "Sistem diski düzenlenemez" : undefined
                      }
                      onClick={() => {
                        setSelectedDriveId(drive.id);
                        goTab("organize");
                      }}
                    >
                      Düzenle
                    </Btn>
                    <Btn
                      disabled={busy || !apiReady}
                      onClick={() => startDriveScan(drive)}
                    >
                      Tara
                    </Btn>
                  </div>
                </article>
              );
            })}
          </div>

          {drives.length > 0 && (
            <details className="card tech advanced">
              <summary>Gelişmiş: kaynak ve hedef işaretleme</summary>
              <p className="muted">
                İki disk arasında kopyalama yaparken kullanılır. İşaretli bir
                disk çıkarılırsa tarama güvenle duraklatılır.
              </p>
              <ul className="plain-list">
                {drives.map((d) => {
                  const role = driveRole(d.id);
                  return (
                    <li key={d.id} className="row between">
                      <span>
                        {d.letter}: {d.label || "Adsız disk"}
                      </span>
                      <span className="row">
                        <Btn
                          variant={role === "source" ? "primary" : "secondary"}
                          onClick={() => toggleSource(d.id)}
                        >
                          {role === "source" ? "Kaynak ✓" : "Kaynak yap"}
                        </Btn>
                        <Btn
                          variant={role === "target" ? "primary" : "secondary"}
                          onClick={() => setAsTarget(d.id)}
                        >
                          {role === "target" ? "Hedef ✓" : "Hedef yap"}
                        </Btn>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Btn variant="ghost" onClick={clearRoles}>
                İşaretleri temizle
              </Btn>
            </details>
          )}
        </section>
      )}

      {/* ---------------- Diski düzenle ---------------- */}
      {tab === "organize" && (
        <OrganizePanel
          drives={drives}
          drivesLoaded={drivesLoaded}
          initialDriveId={selectedDriveId}
          run={run}
          busyKey={busyKey}
          onRefreshDrives={refreshDrives}
        />
      )}

      {/* ---------------- Tarama ---------------- */}
      {tab === "scan" && (
        <section className="stack" aria-label="Tarama">
          <div className="card stack">
            <label className="field">
              <span>Taranacak disk</span>
              <select
                value={selectedDriveId ?? ""}
                onChange={(e) => setSelectedDriveId(e.target.value || null)}
                disabled={busy}
              >
                <option value="">Bir disk seçin…</option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.letter}: {d.label || "Adsız disk"} (
                    {formatBytes(d.usedBytes)} dolu)
                  </option>
                ))}
              </select>
            </label>
            <div className="row">
              <Btn
                variant="primary"
                onClick={() => startDriveScan(selectedDrive)}
                loading={scanning}
                disabled={busy || !apiReady || !selectedDrive}
              >
                {scanning ? "Taranıyor…" : "Taramayı başlat"}
              </Btn>
              <Btn
                onClick={() => void pickFolderAndScan()}
                disabled={busy || !apiReady || scanning}
              >
                Klasör seç ve tara
              </Btn>
              <Btn
                disabled={!scanning}
                onClick={() => quick((api) => api.pauseScan())}
              >
                Duraklat
              </Btn>
              <Btn
                disabled={!scanning}
                onClick={() => quick((api) => api.resumeScan())}
              >
                Devam et
              </Btn>
              <Btn
                variant="danger"
                disabled={!scanning}
                onClick={() => quick((api) => api.cancelScan())}
              >
                İptal
              </Btn>
            </div>
            {!selectedDrive && !scanning && (
              <p className="muted">
                Taramak için bir disk seçin. Disk listesi Genel bakış
                ekranındadır.
              </p>
            )}
            {meta?.testdataPath && (
              <details className="tech">
                <summary>Gelişmiş</summary>
                <div className="row">
                  <Btn
                    disabled={busy || !apiReady}
                    onClick={() =>
                      runScan({
                        rootPath: meta.testdataPath,
                        label: "ornek-klasor",
                      })
                    }
                  >
                    Örnek klasörü tara
                  </Btn>
                </div>
              </details>
            )}
          </div>

          {!progress && !scanSummary && (
            <p className="empty">Henüz tarama yapılmadı.</p>
          )}
          {progress && (
            <article className="card stack">
              <div className="row between">
                <h2>{scanView.label}</h2>
                {scanView.pct !== null && (
                  <span className="muted">%{scanView.pct}</span>
                )}
              </div>
              <ProgressBar percent={scanView.pct} label={scanView.label} />
              <p className="muted">
                {formatNumber(progress.filesSeen)} dosya ·{" "}
                {formatBytes(progress.bytesSeen)}
              </p>
              {progress.currentPath && scanning && (
                <p className="path">{progress.currentPath}</p>
              )}
              {progress.errors.length > 0 && (
                <details className="tech">
                  <summary>
                    {formatNumber(progress.errors.length)} öğe okunamadı
                  </summary>
                  <ul className="plain-list">
                    {progress.errors.slice(0, 50).map((e) => (
                      <li key={e.path}>
                        <span className="path">{e.path}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          )}
          {scanSummary && <Notice tone="ok">{scanSummary}</Notice>}
        </section>
      )}

      {/* ---------------- Mükerrerler ---------------- */}
      {tab === "duplicates" && (
        <section className="stack" aria-label="Mükerrerler">
          <div className="row">
            <Btn
              onClick={refreshDuplicates}
              loading={busyKey === "dups"}
              disabled={busy || !apiReady}
            >
              Listeyi yenile
            </Btn>
          </div>
          {visibleGroups.length === 0 && (
            <p className="empty">
              {needScan
                ? "Henüz tarama yapılmadı. Önce bir disk tarayın."
                : "Mükerrer dosya bulunmadı."}
            </p>
          )}
          {visibleGroups.map((group) => (
            <article key={group.id} className="card stack">
              <div className="row between">
                <h2>{group.members.length} kopya</h2>
                <span className="muted">
                  Dosya başına {formatBytes(group.sizeBytes)} · kazanılabilir{" "}
                  {formatBytes(group.reclaimableBytes)}
                </span>
              </div>
              <ul className="members">
                {group.members.map((m) => (
                  <li key={m.fileId}>
                    <label className="member">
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
                        <span className="path">{m.fullPath}</span>
                        {keepMap[group.id] === m.fileId && (
                          <span className="badge ok">Saklanacak</span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="row">
                <Btn
                  variant="danger"
                  onClick={() => recycleGroup(group)}
                  loading={busyKey === `recycle-${group.id}`}
                  disabled={busy || !apiReady}
                >
                  Seçilmeyenleri geri dönüşüme al
                </Btn>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* ---------------- Benzer görseller ---------------- */}
      {tab === "similar" && (
        <section className="stack" aria-label="Benzer görseller">
          <div className="row">
            <Btn
              variant="primary"
              onClick={runSimilar}
              loading={busyKey === "similar"}
              disabled={busy || !apiReady || needScan}
            >
              Benzer görselleri bul
            </Btn>
            {needScan && (
              <span className="muted">Önce bir disk taramanız gerekir.</span>
            )}
          </div>
          {similar.length === 0 && (
            <p className="empty">
              {similarRan
                ? "Benzer görsel bulunmadı."
                : needScan
                  ? "Henüz tarama yapılmadı."
                  : "Aramak için «Benzer görselleri bul»a basın."}
            </p>
          )}
          {similar.map((g) => (
            <article key={g.id} className="card stack">
              <h2>{g.members.length} benzer görsel</h2>
              <ul className="members">
                {g.members.map((m, idx) => (
                  <li key={m.fileId || m.id || idx}>
                    <span className="member">
                      <span>
                        <strong>
                          {m.name || pathName(m.path || m.fullPath)}
                        </strong>
                        <span className="path">{m.fullPath || m.path}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {/* ---------------- Dosya sürümleri ---------------- */}
      {tab === "versions" && (
        <section className="stack" aria-label="Dosya sürümleri">
          <div className="row">
            <Btn
              variant="primary"
              onClick={runVersions}
              loading={busyKey === "versions"}
              disabled={busy || !apiReady || needScan}
            >
              Analiz et
            </Btn>
            {needScan && (
              <span className="muted">Önce bir disk taramanız gerekir.</span>
            )}
          </div>
          {versions.length === 0 && (
            <p className="empty">
              {versionsRan
                ? "Sürüm grubu bulunmadı."
                : needScan
                  ? "Henüz tarama yapılmadı."
                  : "Aramak için «Analiz et»e basın."}
            </p>
          )}
          {versions.map((fam) => (
            <article key={fam.id} className="card stack">
              <div className="row between">
                <h2>{fam.groupKey}</h2>
                <span className="muted">{fam.members.length} dosya</span>
              </div>
              <p className="muted">{fam.reason}</p>
              <ul className="members">
                {fam.members.map((m) => (
                  <li key={m.fileId}>
                    <span className="member">
                      <span>
                        <strong>{m.name}</strong>
                        <span className="muted">{formatBytes(m.sizeBytes)}</span>
                        <span className="path">{m.fullPath}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}

      {/* ---------------- Kopyalama planı ---------------- */}
      {tab === "plan" && (
        <section className="stack" aria-label="Kopyalama planı">
          <div className="row">
            <Btn
              variant="primary"
              onClick={buildPlan}
              loading={busyKey === "plan"}
              disabled={busy || !apiReady || needScan}
            >
              Plan hazırla
            </Btn>
            <Btn
              onClick={dryRunPlan}
              loading={busyKey === "plan-dry"}
              disabled={busy || !plan}
            >
              Planı dene
            </Btn>
            <Btn
              onClick={copyPlan}
              loading={busyKey === "plan-copy"}
              disabled={busy || !plan}
            >
              Onayla ve kopyala
            </Btn>
            {needScan && (
              <span className="muted">Önce bir disk taramanız gerekir.</span>
            )}
          </div>
          {!plan && (
            <p className="empty">
              {needScan
                ? "Henüz tarama yapılmadı."
                : "Plan yok. «Plan hazırla» ile önizleme oluşturun."}
            </p>
          )}
          {plan && (
            <article className="card stack">
              <div className="row between">
                <h2>{formatNumber(plan.itemCount)} öğe</h2>
                <span className="muted">
                  Hedef: <span className="path">{plan.targetRoot}</span>
                </span>
              </div>
              <ul className="members">
                {plan.items.slice(0, 40).map((it) => (
                  <li key={it.id}>
                    <span className="member">
                      <span>
                        <strong>
                          {ACTION_TR[it.action] ?? it.action} ·{" "}
                          {ITEM_STATUS_TR[it.status] ?? it.status}
                        </strong>
                        <span className="path">
                          {it.sourcePath} → {it.targetPath}
                        </span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {plan.items.length > 40 && (
                <p className="muted">
                  … ve {formatNumber(plan.items.length - 40)} öğe daha
                </p>
              )}
            </article>
          )}
        </section>
      )}

      {/* ---------------- Geri dönüşüm ---------------- */}
      {tab === "recycle" && (
        <section className="stack" aria-label="Geri dönüşüm">
          <div className="row">
            <Btn
              onClick={refreshRecycle}
              loading={busyKey === "recycle-list"}
              disabled={busy || !apiReady}
            >
              Listeyi yenile
            </Btn>
          </div>
          {recycle.length === 0 && (
            <p className="empty">
              Geri dönüşümde dosya yok. Mükerrerler ekranından dosya
              ekleyebilirsiniz.
            </p>
          )}
          {recycle.map((item) => (
            <article key={item.id} className="card stack">
              <div className="row between">
                <h2>{pathName(item.originalPath)}</h2>
                <span className="muted">{formatDate(item.deletedAt)}</span>
              </div>
              <p className="path">{item.originalPath}</p>
              <div className="row">
                {item.restoredAt ? (
                  <span className="badge ok">Geri yüklendi</span>
                ) : (
                  <Btn
                    onClick={() => restoreItem(item)}
                    loading={busyKey === `restore-${item.id}`}
                    disabled={busy}
                  >
                    Geri yükle
                  </Btn>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {/* ---------------- Geçmiş ---------------- */}
      {tab === "history" && (
        <section className="stack" aria-label="Geçmiş">
          <div className="row">
            <Btn
              onClick={refreshHistory}
              loading={busyKey === "history"}
              disabled={busy || !apiReady}
            >
              Yenile
            </Btn>
          </div>
          {history.length === 0 && (
            <p className="empty">
              Henüz kayıt yok. Tarama ya da düzenleme yaptığınızda burada
              görünür.
            </p>
          )}
          {history.map((ev) => {
            const summary = describeEvent(ev.eventType, ev.detail);
            const canUndo =
              ev.eventType === "disk_organize_applied" &&
              !!ev.planId &&
              Number(ev.detail?.moved ?? 0) > 0 &&
              !undoneOrganizePlans.has(ev.planId);
            return (
              <article key={ev.id} className="card stack">
                <div className="row between">
                  <h2>{EVENT_TR[ev.eventType] ?? "İşlem"}</h2>
                  <span className="muted">{formatDate(ev.createdAt)}</span>
                </div>
                {summary && <p>{summary}</p>}
                {canUndo && (
                  <div className="row">
                    <Btn
                      onClick={() => undoOrganizeFromHistory(ev.planId!)}
                      loading={busyKey === "history-undo"}
                      disabled={busy}
                    >
                      Geri al
                    </Btn>
                  </div>
                )}
                {ev.detail && (
                  <details className="tech">
                    <summary>Teknik ayrıntı</summary>
                    <pre>{JSON.stringify(ev.detail, null, 2)}</pre>
                  </details>
                )}
              </article>
            );
          })}
        </section>
      )}

      <footer className="about">
        <strong>ArkivDisk</strong>
        {meta?.version ? ` · v${meta.version}` : ""} — Dosyalarınız yalnızca siz
        onaylayınca taşınır; hiçbir dosya otomatik silinmez.
      </footer>
    </div>
  );
}
