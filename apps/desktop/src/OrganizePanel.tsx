import { useEffect, useMemo, useState } from "react";
import { hasApi, requireMethod, subscribe, type RunFn } from "./api";
import { formatBytes, formatNumber, isSystemDrive } from "./format";
import { Btn, Notice, ProgressBar } from "./ui";

/** core: DISK_ORGANIZE_CONFIRM_PHRASE */
const ORGANIZE_CONFIRM_PHRASE = "DISKI_DUZENLE_ONAY";

type Stage = "pick" | "preview" | "running" | "done";

interface Props {
  drives: DriveInfo[];
  drivesLoaded: boolean;
  initialDriveId: string | null;
  run: RunFn;
  busyKey: string | null;
  onRefreshDrives: () => void;
}

export function OrganizePanel({
  drives,
  drivesLoaded,
  initialDriveId,
  run,
  busyKey,
  onRefreshDrives,
}: Props) {
  const [driveId, setDriveId] = useState<string | null>(initialDriveId);
  const [byDate, setByDate] = useState(true);
  const [stage, setStage] = useState<Stage>("pick");
  const [plan, setPlan] = useState<DiskOrganizePlanView | null>(null);
  const [result, setResult] = useState<DiskOrganizeResultView | null>(null);
  const [undone, setUndone] = useState<DiskOrganizeUndoView | null>(null);
  const [progress, setProgress] = useState<DiskOrganizeProgressView | null>(null);
  const [ack, setAck] = useState(false);
  const [failedNote, setFailedNote] = useState<string | null>(null);

  const available = hasApi() && typeof window.arkivDisk?.planDiskOrganize === "function";
  const sorted = useMemo(
    () =>
      [...drives].sort(
        (a, b) =>
          Number(b.isRemovable) - Number(a.isRemovable) ||
          a.letter.localeCompare(b.letter),
      ),
    [drives],
  );
  const drive = drives.find((d) => d.id === driveId) ?? null;
  const busy = busyKey !== null;

  useEffect(() => {
    if (initialDriveId) setDriveId(initialDriveId);
  }, [initialDriveId]);

  useEffect(
    () =>
      subscribe((api) =>
        api.onDiskOrganizeProgress?.((p) => setProgress(p)),
      ),
    [],
  );

  const reset = () => {
    setStage("pick");
    setPlan(null);
    setResult(null);
    setUndone(null);
    setProgress(null);
    setAck(false);
    setFailedNote(null);
  };

  const pickDrive = (id: string) => {
    if (id === driveId) return;
    setDriveId(id);
    reset();
  };

  const createPlan = async () => {
    if (!drive) return;
    setFailedNote(null);
    const out = await run("organize-plan", "Dosyalar inceleniyor…", (api) =>
      requireMethod(api, "planDiskOrganize")({
        rootPath: drive.rootPath,
        photoSubfolders: byDate ? "year-month" : "none",
      }),
    );
    if (out) {
      setPlan(out);
      setAck(false);
      setStage("preview");
    }
  };

  const apply = async () => {
    if (!plan || !ack) return;
    setProgress(null);
    setStage("running");
    const out = await run("organize-apply", "Dosyalar düzenleniyor…", (api) =>
      requireMethod(api, "applyDiskOrganize")({
        planId: plan.id,
        confirmPhrase: ORGANIZE_CONFIRM_PHRASE,
      }),
      { quiet: true },
    );
    if (out) {
      setResult(out);
      setUndone(null);
      setStage("done");
    } else {
      setFailedNote(
        "Düzenleme tamamlanamadı. Bir kısım dosya taşınmış olabilir; Geçmiş ekranından geri alabilirsiniz.",
      );
      setPlan(null);
      setStage("pick");
    }
  };

  const undo = async () => {
    if (!result) return;
    setProgress(null);
    const out = await run("organize-undo", "Değişiklikler geri alınıyor…", (api) =>
      requireMethod(api, "undoDiskOrganize")(result.planId),
    );
    if (out) setUndone(out);
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : null;

  return (
    <section className="panel" aria-label="Diski düzenle">
      {!available && (
        <Notice tone="warn">
          Bu özellik uygulamanın bu sürümünde henüz etkin değil. Uygulamayı
          güncelleyin ya da yeniden başlatın.
        </Notice>
      )}
      {failedNote && <Notice tone="warn">{failedNote}</Notice>}

      <ol className="steps" aria-label="Adımlar">
        {(
          [
            ["pick", "Disk seç"],
            ["preview", "Önizle"],
            ["running", "Düzenle"],
            ["done", "Sonuç"],
          ] as Array<[Stage, string]>
        ).map(([id, label], i) => (
          <li
            key={id}
            className={stage === id ? "active" : ""}
            aria-current={stage === id ? "step" : undefined}
          >
            <span className="step-num">{i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {stage === "pick" && (
        <>
          <div className="card stack">
            <h2>Düzenlenecek diski seçin</h2>
            <p className="muted">
              Seçtiğiniz diskteki dosyalar yalnızca o diskin içinde
              Fotoğraflar, Videolar, Belgeler, Müzik, Arşivler ve Diğer
              klasörlerine taşınır. Hiçbir dosya silinmez.
            </p>
            {!drivesLoaded && <p className="muted">Diskler aranıyor…</p>}
            {drivesLoaded && drives.length === 0 && (
              <p className="empty">
                Bağlı disk bulunamadı. Diski takıp «Diskleri yenile»ye basın.
              </p>
            )}
            <div className="choice-list" role="radiogroup" aria-label="Diskler">
              {sorted.map((d) => {
                const blocked = isSystemDrive(d);
                const selected = d.id === driveId;
                return (
                  <label
                    key={d.id}
                    className={`choice ${selected ? "selected" : ""} ${blocked ? "disabled" : ""}`}
                  >
                    <input
                      type="radio"
                      name="organize-drive"
                      checked={selected}
                      disabled={blocked || busy}
                      onChange={() => pickDrive(d.id)}
                    />
                    <span className="choice-main">
                      <strong>
                        {d.letter}: {d.label || "Adsız disk"}
                      </strong>
                      <span className="muted">
                        {d.isRemovable ? "Taşınabilir" : "Yerel disk"} ·{" "}
                        {d.fileSystem || "?"} · {formatBytes(d.usedBytes)} dolu ·{" "}
                        {formatBytes(d.freeBytes)} boş
                      </span>
                      {blocked && (
                        <span className="muted">
                          Sistem diski düzenlenemez.
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={byDate}
                onChange={(e) => setByDate(e.target.checked)}
                disabled={busy}
              />
              Fotoğrafları çekim tarihine göre yıl/ay klasörlerine ayır
            </label>
            <div className="row">
              <Btn
                variant="primary"
                onClick={createPlan}
                loading={busyKey === "organize-plan"}
                disabled={!available || !drive || busy}
              >
                Önizlemeyi hazırla
              </Btn>
              <Btn onClick={onRefreshDrives} disabled={busy}>
                Diskleri yenile
              </Btn>
              {!drive && <span className="muted">Önce bir disk seçin.</span>}
            </div>
          </div>
        </>
      )}

      {stage === "preview" && plan && (
        <>
          <div className="card stack">
            <h2>Önizleme</h2>
            <p className="muted">
              Henüz hiçbir dosya taşınmadı. Aşağıdaki plan onaylarsanız
              uygulanacak.
            </p>
            <div className="stats">
              <div className="stat">
                <strong>{formatNumber(plan.moveCount)}</strong>
                <span>dosya taşınacak</span>
              </div>
              <div className="stat">
                <strong>{formatBytes(plan.totalBytes)}</strong>
                <span>toplam boyut</span>
              </div>
              <div className="stat">
                <strong>{plan.categories.length}</strong>
                <span>kategori</span>
              </div>
            </div>

            {plan.moveCount === 0 ? (
              <p className="empty">
                Taşınacak dosya yok. Disk zaten düzenli olabilir ya da
                dosyalar korumalı olduğu için yerinde bırakıldı.
              </p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Klasör</th>
                    <th className="num">Dosya</th>
                    <th className="num">Boyut</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.categories.map((c) => (
                    <tr key={c.category}>
                      <td>{c.category}</td>
                      <td className="num">{formatNumber(c.count)}</td>
                      <td className="num">{formatBytes(c.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <ul className="notes">
              {plan.renamedCount > 0 && (
                <li>
                  {formatNumber(plan.renamedCount)} dosyanın adı çakışmayı
                  önlemek için “ad (2)” biçiminde değişecek; hiçbir dosyanın
                  üzerine yazılmaz.
                </li>
              )}
              {plan.alreadyOrganizedCount > 0 && (
                <li>
                  {formatNumber(plan.alreadyOrganizedCount)} dosya zaten
                  düzenli klasörlerde; dokunulmayacak.
                </li>
              )}
              {plan.keptInPlaceCount > 0 && (
                <li>
                  {formatNumber(plan.keptInPlaceCount)} program/sistem dosyası
                  yerinde kalacak.
                </li>
              )}
              {plan.skippedProgramFolders > 0 && (
                <li>
                  {formatNumber(plan.skippedProgramFolders)} program klasörü
                  bozulmaması için atlandı.
                </li>
              )}
              {plan.unreadableCount > 0 && (
                <li>
                  {formatNumber(plan.unreadableCount)} öğe okunamadığı için
                  atlandı.
                </li>
              )}
            </ul>

            {plan.truncated && (
              <Notice tone="warn">
                Çok sayıda dosya var; bu plan yalnızca ilk{" "}
                {formatNumber(plan.moveCount)} dosyayı kapsıyor. Bittikten
                sonra kalanlar için yeniden düzenleyebilirsiniz.
              </Notice>
            )}

            {plan.folders.length > 0 && (
              <details className="tech">
                <summary>Klasör dağılımı ({plan.folders.length})</summary>
                <ul className="plain-list">
                  {plan.folders.map((f) => (
                    <li key={f.folder}>
                      <code>{f.folder}</code>
                      <span className="muted">
                        {formatNumber(f.count)} dosya · {formatBytes(f.bytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {plan.sample.length > 0 && (
              <details className="tech">
                <summary>Örnek taşımalar</summary>
                <ul className="plain-list">
                  {plan.sample.slice(0, 40).map((s) => (
                    <li key={s.sourceRelative}>
                      <span className="path">
                        {s.sourceRelative} → {s.targetRelative}
                      </span>
                    </li>
                  ))}
                </ul>
                {plan.moveCount > 40 && (
                  <p className="muted">
                    … ve {formatNumber(plan.moveCount - 40)} dosya daha
                  </p>
                )}
              </details>
            )}
          </div>

          {plan.moveCount > 0 && (
            <div className="card stack">
              <label className="check">
                <input
                  type="checkbox"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                  disabled={busy}
                />
                Dosyaların {drive ? `${drive.letter}: diski` : "diskin"}{" "}
                içinde taşınacağını anlıyorum. Silme yapılmaz ve işlemi Geçmiş
                ekranından geri alabilirim.
              </label>
              <div className="row">
                <Btn
                  variant="primary"
                  onClick={apply}
                  disabled={!ack || busy}
                  loading={busyKey === "organize-apply"}
                >
                  Düzenlemeyi başlat
                </Btn>
                <Btn variant="ghost" onClick={reset} disabled={busy}>
                  Vazgeç
                </Btn>
              </div>
            </div>
          )}
          {plan.moveCount === 0 && (
            <div className="row">
              <Btn onClick={reset}>Geri dön</Btn>
            </div>
          )}
        </>
      )}

      {stage === "running" && (
        <div className="card stack" aria-live="polite">
          <h2>Dosyalar düzenleniyor…</h2>
          <ProgressBar
            percent={pct}
            label={
              progress
                ? `${formatNumber(progress.done)} / ${formatNumber(progress.total)}`
                : "Hazırlanıyor"
            }
          />
          <p className="muted">
            {progress
              ? `${formatNumber(progress.done)} / ${formatNumber(progress.total)} dosya`
              : "Hazırlanıyor…"}
            {" · Diski çıkarmayın."}
          </p>
        </div>
      )}

      {stage === "done" && result && (
        <div className="card stack">
          <h2>{undone ? "Geri alındı" : "Düzenleme tamamlandı"}</h2>
          {!undone ? (
            <>
              <Notice tone={result.failed > 0 ? "warn" : "ok"}>
                {formatNumber(result.moved)} dosya taşındı
                {result.skipped > 0 &&
                  `, ${formatNumber(result.skipped)} dosya atlandı`}
                {result.failed > 0 &&
                  `, ${formatNumber(result.failed)} dosya taşınamadı`}
                .
                {result.renamed > 0 &&
                  ` ${formatNumber(result.renamed)} dosyanın adı çakışma nedeniyle değişti.`}
              </Notice>
              {result.errors.length > 0 && (
                <details className="tech">
                  <summary>Taşınamayan dosyalar ({result.errors.length})</summary>
                  <ul className="plain-list">
                    {result.errors.map((e) => (
                      <li key={e.path}>
                        <span className="path">{e.path}</span>
                        <span className="muted">{e.message}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <>
              <Notice tone={undone.conflicts + undone.failed > 0 ? "warn" : "ok"}>
                {formatNumber(undone.restored)} dosya eski yerine konuldu
                {undone.conflicts > 0 &&
                  `, ${formatNumber(undone.conflicts)} dosya eski yerinde aynı adlı dosya olduğu için bırakıldı`}
                {undone.missing > 0 &&
                  `, ${formatNumber(undone.missing)} dosya bulunamadı`}
                .
              </Notice>
              {undone.errors.length > 0 && (
                <details className="tech">
                  <summary>Ayrıntılar</summary>
                  <ul className="plain-list">
                    {undone.errors.map((e) => (
                      <li key={e.path}>
                        <span className="path">{e.path}</span>
                        <span className="muted">{e.message}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
          <div className="row">
            {!undone && result.undoable && (
              <Btn
                variant="secondary"
                onClick={undo}
                loading={busyKey === "organize-undo"}
                disabled={busy}
              >
                Geri al
              </Btn>
            )}
            <Btn variant="primary" onClick={reset} disabled={busy}>
              Yeni düzenleme
            </Btn>
          </div>
        </div>
      )}
    </section>
  );
}
