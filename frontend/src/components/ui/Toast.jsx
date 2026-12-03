import { Icon } from "./Icon";

const TOAST_ICONS = {
  default: { name: "content_copy", color: "text-primary" },
  success: { name: "check_circle", color: "text-success" },
  error: { name: "error", color: "text-error" },
};

export function Toast({ message, variant = "default", onDismiss }) {
  if (!message) return null;
  const icon = TOAST_ICONS[variant] || TOAST_ICONS.default;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-lg right-lg z-50 inline-flex items-center gap-md px-md py-sm bg-surface border border-border rounded shadow-ambient"
    >
      <Icon name={icon.name} className={`text-[18px] ${icon.color}`} />
      <span className="font-body text-body-md text-on-surface">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss feedback"
          className="text-text-secondary hover:text-on-surface ml-sm"
        >
          <Icon name="close" className="text-[16px]" />
        </button>
      )}
    </div>
  );
}
