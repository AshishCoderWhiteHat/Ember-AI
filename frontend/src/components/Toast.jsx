import { useEffect } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export default function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => onDismiss(), 4000);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const iconMap = {
    success: <CheckCircle2 size={16} style={{ color: "var(--status-ok)" }} />,
    error: <AlertCircle size={16} style={{ color: "var(--status-err)" }} />,
    info: <Info size={16} style={{ color: "var(--accent-amber)" }} />,
  };

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm max-w-md"
      style={{
        backgroundColor: "var(--bg-card)",
        border: "1px solid var(--border-strong)",
        boxShadow: "var(--shadow-card)",
        color: "var(--text-primary)",
      }}
      role="status"
      aria-live="polite"
    >
      <span className="shrink-0">{iconMap[toast.type] || iconMap.info}</span>
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded p-1 transition-colors hover:opacity-80"
        style={{ color: "var(--text-secondary)" }}
        aria-label="Dismiss notification"
      >
        <X size={14} />
      </button>
    </div>
  );
}
