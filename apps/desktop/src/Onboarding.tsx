import { useEffect, useRef, useState } from "react";

export const ONBOARDING_STORAGE_KEY = "arkivdisk.onboarding.dismissed";

const STEPS = [
  {
    title: "ArkivDisk ne işe yarar?",
    body: "Bağlı diskleri tarar, birebir aynı ve benzer dosyaları bulur, dosyalarınızı türüne göre düzenlemenize yardımcı olur.",
  },
  {
    title: "Önce önizleme, sonra onay",
    body: "Her işlemden önce ne olacağını görürsünüz. Siz onaylamadan hiçbir dosya taşınmaz ya da kopyalanmaz.",
  },
  {
    title: "Silme yok, geri alma var",
    body: "Hiçbir dosya otomatik silinmez. Disk düzenlemelerini Geçmiş ekranından geri alabilirsiniz.",
  },
] as const;

type Props = {
  open: boolean;
  onClose: (dontShowAgain: boolean) => void;
};

export function Onboarding({ open, onClose }: Props) {
  const [step, setStep] = useState(0);
  const [dontShow, setDontShow] = useState(false);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) primaryRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(dontShow);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, dontShow]);

  if (!open) return null;

  const last = step >= STEPS.length - 1;
  const current = STEPS[step];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboard-title"
    >
      <div className="modal onboard">
        <p className="brand">ArkivDisk · Hoş geldiniz</p>
        <h2 id="onboard-title">{current.title}</h2>
        <p className="lede">{current.body}</p>

        <ol className="onboard-steps" aria-label="Adımlar">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={i === step ? "active" : i < step ? "done" : ""}
            >
              <span className="step-num">{i + 1}</span>
              <span>{s.title}</span>
            </li>
          ))}
        </ol>

        <label className="check">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => setDontShow(e.target.checked)}
          />
          Bir daha gösterme
        </label>

        <div className="row end">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onClose(dontShow)}
          >
            Kapat
          </button>
          {step > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setStep((s) => s - 1)}
            >
              Geri
            </button>
          )}
          {!last ? (
            <button
              ref={primaryRef}
              type="button"
              className="btn btn-primary"
              onClick={() => setStep((s) => s + 1)}
            >
              İleri
            </button>
          ) : (
            <button
              ref={primaryRef}
              type="button"
              className="btn btn-primary"
              onClick={() => onClose(dontShow)}
            >
              Başla
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function shouldShowOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) !== "1";
  } catch {
    return true;
  }
}

export function dismissOnboarding(): void {
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
  } catch {
    /* ignore */
  }
}
