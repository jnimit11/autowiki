import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export function DropdownMenu({
  trigger,
  items = [],
  selectedValue,
  onSelect,
  align = "right",
  menuWidthClass = "w-48",
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div onClick={() => setOpen((prev) => !prev)}>{trigger({ open })}</div>
      {open && (
        <ul
          role="menu"
          className={`absolute ${
            align === "left" ? "left-0 right-0" : "right-0"
          } mt-xs ${menuWidthClass} bg-surface border border-border rounded p-xs shadow-ambient z-20`}
        >
          {items.map((item) => {
            const isSelected = selectedValue !== undefined && item.value === selectedValue;
            const isDisabled = Boolean(item.disabled);
            return (
              <li key={item.value} role="menuitem">
                <button
                  type="button"
                  disabled={isDisabled}
                  title={item.title}
                  onClick={() => {
                    if (isDisabled) return;
                    onSelect?.(item);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-sm px-sm py-xs rounded-sm font-label text-label-md text-left transition-colors duration-state-change ${
                    isDisabled
                      ? "opacity-50 cursor-not-allowed text-text-secondary"
                      : isSelected
                      ? "bg-surface-secondary text-on-surface"
                      : "text-text-secondary hover:bg-surface-secondary hover:text-on-surface"
                  }`}
                >
                  <span className={item.mono ? "font-code text-code-sm" : ""}>
                    {item.label}
                  </span>
                  {item.shortcut ? (
                    <span className="font-code text-code-sm text-text-secondary">
                      {item.shortcut}
                    </span>
                  ) : isSelected ? (
                    <Icon name="check" className="text-[15px] text-primary" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
