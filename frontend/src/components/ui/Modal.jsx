import { useEffect } from "react";
import { Icon } from "./Icon";

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  variant = "standard",
  footer,
  maxWidthClass = "max-w-md",
  children,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  if (variant === "drawer") {
    return (
      <div className="fixed inset-0 z-40 flex">
        <div
          className="fixed inset-0 bg-on-surface/30 transition-opacity duration-surface-enter"
          onClick={onClose}
          aria-hidden="true"
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={title || "Navigation"}
          className="relative z-50 h-full w-72 bg-surface text-on-surface border-r border-border p-md shadow-[8px_0_24px_rgba(32,39,34,0.08)] flex flex-col overflow-y-auto"
        >
          <div className="flex items-center justify-between pb-md border-b border-border mb-md">
            <span className="font-title text-title-md text-on-surface">{title}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className="inline-flex items-center justify-center w-8 h-8 rounded border border-border text-text-secondary hover:bg-surface-secondary"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
          {children}
        </aside>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-md">
      <div
        className="fixed inset-0 bg-on-surface/30 transition-opacity duration-surface-enter"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role={variant === "alert" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="autowiki-modal-title"
        className={`relative z-50 bg-surface text-on-surface border border-border rounded-lg p-lg ${maxWidthClass} w-full shadow-modal`}
      >
        <header
          className={`flex items-start justify-between gap-md ${
            variant === "alert" ? "pb-sm" : "pb-md border-b border-border"
          }`}
        >
          <div>
            <h2 id="autowiki-modal-title" className="font-title text-title-lg text-on-surface">
              {title}
            </h2>
            {subtitle && (
              <p className="font-body text-body-sm text-text-secondary mt-xs">
                {subtitle}
              </p>
            )}
          </div>
          {variant !== "alert" && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="inline-flex items-center justify-center w-8 h-8 rounded border border-border text-text-secondary hover:bg-surface-secondary shrink-0"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          )}
        </header>

        <div className={variant === "alert" ? "pb-md" : "py-md"}>{children}</div>

        {footer && (
          <footer className="flex items-center justify-end gap-sm pt-md border-t border-border">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
