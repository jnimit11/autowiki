const BADGE_VARIANTS = {
  success: {
    container: "bg-success-container text-on-success-container",
    dot: "bg-success",
  },
  indexing: {
    container: "bg-surface-secondary border border-border text-on-surface",
    dot: "bg-sage animate-pulse",
  },
  neutral: {
    container: "bg-surface-secondary border border-border text-text-secondary",
    dot: "bg-sage",
  },
  error: {
    container: "bg-error-container text-on-error-container",
    dot: "bg-error",
  },
};

export function StatusBadge({
  variant = "success",
  showDot = true,
  className = "",
  children,
}) {
  const styles = BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral;

  return (
    <span
      className={`inline-flex items-center gap-xs px-sm py-0.5 rounded-full font-label text-label-md shrink-0 ${styles.container} ${className}`}
    >
      {showDot && <span className={`w-1.5 h-1.5 rounded-full ${styles.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
}
