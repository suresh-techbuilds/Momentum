import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '@/services/appContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => {
        const icon =
          t.variant === 'success' ? (
            <CheckCircle2 size={16} color="var(--accent-secondary)" />
          ) : t.variant === 'warning' ? (
            <AlertTriangle size={16} color="var(--accent-highlight)" />
          ) : t.variant === 'error' ? (
            <XCircle size={16} color="var(--accent-danger)" />
          ) : (
            <Info size={16} color="var(--accent-info)" />
          );
        return (
          <div key={t.id} className={`toast ${t.variant}`} role="status">
            <span style={{ flexShrink: 0, marginTop: 1 }}>{icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{t.title}</div>
              {t.description && <div className="text-secondary" style={{ marginTop: 2 }}>{t.description}</div>}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ minWidth: 24, minHeight: 24 }}
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
