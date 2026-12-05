import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { UserError } from "./errors";

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

type Variant = "primary" | "secondary" | "danger" | "ghost";

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** Bu düğmenin işlemi çalışıyor: spinner gösterir ve tıklamayı kapatır. */
  loading?: boolean;
}

export function Btn({
  variant = "secondary",
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: BtnProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ErrorBanner({
  error,
  onClose,
}: {
  error: UserError;
  onClose: () => void;
}) {
  return (
    <div className="banner banner-error" role="alert">
      <div className="banner-body">
        <p className="banner-title">{error.message}</p>
        {error.detail && (
          <details className="tech">
            <summary>Teknik ayrıntı</summary>
            <pre>{error.detail}</pre>
          </details>
        )}
      </div>
      <button
        type="button"
        className="icon-btn"
        onClick={onClose}
        aria-label="Hatayı kapat"
      >
        ×
      </button>
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  onClose,
}: {
  tone?: "info" | "ok" | "warn";
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div className={`banner banner-${tone}`} role="status">
      <div className="banner-body">{children}</div>
      {onClose && (
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Kapat"
        >
          ×
        </button>
      )}
    </div>
  );
}

export interface ConfirmRequest {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
}

export function ConfirmDialog({
  request,
  onResult,
}: {
  request: ConfirmRequest | null;
  onResult: (ok: boolean) => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Güvenli seçenek (Vazgeç) varsayılan odakta
    if (request) cancelRef.current?.focus();
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onResult(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [request, onResult]);

  if (!request) return null;
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <h2 id="confirm-title">{request.title}</h2>
        <div className="modal-body">{request.body}</div>
        <div className="row end">
          <button
            ref={cancelRef}
            type="button"
            className="btn btn-ghost"
            onClick={() => onResult(false)}
          >
            Vazgeç
          </button>
          <button
            type="button"
            className={`btn ${request.danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => onResult(true)}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProgressBar({
  percent,
  label,
}: {
  /** null → belirsiz (animasyonlu) */
  percent: number | null;
  label: string;
}) {
  return (
    <div
      className={`progress ${percent === null ? "indeterminate" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      aria-valuetext={label}
    >
      <div
        className="progress-fill"
        style={percent === null ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}
