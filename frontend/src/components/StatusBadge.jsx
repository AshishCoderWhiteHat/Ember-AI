export default function StatusBadge({ tone = "neutral", label, dot = true }) {
  const styles = {
    ok: {
      color: "var(--status-ok)",
      bg: "var(--status-ok-bg)",
      border: "rgba(34, 197, 94, 0.24)",
    },
    warn: {
      color: "var(--status-warn)",
      bg: "var(--status-warn-bg)",
      border: "rgba(245, 158, 11, 0.28)",
    },
    err: {
      color: "var(--status-err)",
      bg: "var(--status-err-bg)",
      border: "rgba(239, 68, 68, 0.25)",
    },
    neutral: {
      color: "var(--text-secondary)",
      bg: "var(--bg-secondary)",
      border: "var(--border-subtle)",
    },
  };

  const theme = styles[tone] || styles.neutral;

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap"
      style={{
        color: theme.color,
        backgroundColor: theme.bg,
        border: `1px solid ${theme.border}`,
      }}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 rounded-full shrink-0"
          style={{ backgroundColor: theme.color }}
        />
      )}
      {label}
    </span>
  );
}
