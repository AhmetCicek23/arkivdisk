import { useState } from "react";

export const ONBOARDING_STORAGE_KEY = "arkivdisk.onboarding.dismissed";

const STEPS = [
  {
    title: "ArkivDisk ne işe yarar?",
    body: "Bağlı diskleri tarar, mükerrer ve benzer dosyaları bulur, arşivleme planını önizler. Amacı güvenli inceleme ve onaylı taşıma/kopyadır.",
  },
  {
    title: "Güvenli akış",
    body: "Tarama → Mükerrer / benzer inceleme → İşlem planı → Onay. Her adımda ne olacağını görürsünüz; otomatik silme yoktur.",
  },
  {
    title: "Dry-run varsayılan",
    body: "Varsayılan olarak gerçek yazma yapılmaz. Kullanıcı diskine izinsiz yazılmaz; kalıcı silme ve format kapalıdır. Gerçek sandbox işlemi ayrı onay ister.",
  },
] as const;

type Props = {
  open: boolean;
  onClose: (dontShowAgain: boolean) => void;
};

export function Onboarding({ open, onClose }: Props) {
  const [step, setStep] = useState(0);
  const [dontShow, setDontShow] = useState(false);

  if (!open) return null;

  const last = step >= STEPS.length - 1;
  const current = STEPS[step];

  return (
    <div className="onboard-backdrop" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
      <div className="onboard">
        <p className="brand">ArkivDisk · İlk yardım</p>
        <h2 id="onboard-title">{current.title}</h2>
        <p className="lede">{current.body}</p>

        <ol className="onboard-steps" aria-label="Adımlar">
          {STEPS.map((s, i) => (
            <li key={s.title} className={i === step ? "active" : i < step ? "done" : ""}>
              <span className="onboard-num">{i + 1}</span>
              <span>{s.title}</span>
            </li>
          ))}
        </ol>

        <label className="onboard-check">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => setDontShow(e.target.checked)}
          />
          Bir daha gösterme
        </label>

        <div className="actions row">
          {step > 0 && (
            <button type="button" className="btn ghost" onClick={() => setStep((s) => s - 1)}>
              Geri
            </button>
          )}
          {!last ? (
            <button type="button" className="btn" onClick={() => setStep((s) => s + 1)}>
              İleri
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => onClose(dontShow)}>
              Başla
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => onClose(dontShow)}>
            Kapat
          </button>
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
