export function Icon({ name, className = "text-[18px]", label }) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
    >
      {name}
    </span>
  );
}
