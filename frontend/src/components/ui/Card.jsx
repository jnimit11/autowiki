const CARD_VARIANTS = {
  elevated: "bg-surface border border-border rounded-md shadow-card",
  plain: "bg-surface border border-border rounded-md",
  filled: "bg-surface-secondary border border-border rounded-md",
  danger: "bg-surface border border-error/30 rounded-md",
};

export function Card({
  as: Component = "div",
  variant = "elevated",
  className = "",
  children,
  ...props
}) {
  const base = CARD_VARIANTS[variant] || CARD_VARIANTS.elevated;
  return (
    <Component className={`${base} ${className}`} {...props}>
      {children}
    </Component>
  );
}
