import { Icon } from "./Icon";

export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  ariaLabel,
  shortcut,
  className = "",
  surface = "surface",
}) {
  const bgClass =
    surface === "background"
      ? "bg-background focus-within:bg-surface"
      : "bg-surface";

  return (
    <label
      className={`flex items-center ${bgClass} border border-border rounded px-sm py-xs focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-colors duration-state-change ${className}`}
    >
      <Icon name="search" className="text-[16px] text-text-secondary mr-xs shrink-0" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className="w-full bg-transparent border-none p-0 font-body text-body-sm text-on-surface placeholder:text-text-secondary focus:ring-0"
      />
      {shortcut && (
        <span className="font-code text-code-sm text-text-secondary bg-surface-secondary border border-border px-xs rounded-sm shrink-0 ml-xs">
          {shortcut}
        </span>
      )}
    </label>
  );
}
