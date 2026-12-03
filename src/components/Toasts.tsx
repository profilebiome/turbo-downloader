import { AlertIcon, CheckIcon, InfoIcon, XIcon } from "./Icons";

export interface ToastItem {
  id: number;
  title: string;
  text?: string;
  tone: "success" | "info" | "error";
}

interface ToastsProps {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}

export function Toasts({ items, onDismiss }: ToastsProps) {
  return (
    <div className="toasts" role="region" aria-label="Avisos" aria-live="polite">
      {items.map((toast) => (
        <div key={toast.id} className={`toast toast--${toast.tone}`} role="status">
          <span className="toast__icon" aria-hidden="true">
            {toast.tone === "success" ? (
              <CheckIcon size={16} />
            ) : toast.tone === "error" ? (
              <AlertIcon size={16} />
            ) : (
              <InfoIcon size={16} />
            )}
          </span>
          <div className="toast__body">
            <p className="toast__title">{toast.title}</p>
            {toast.text && <p className="toast__text">{toast.text}</p>}
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={() => onDismiss(toast.id)}
            aria-label="Descartar aviso"
          >
            <XIcon size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
