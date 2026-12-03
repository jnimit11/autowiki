import { Link } from "react-router-dom";

const VARIANT_CLASSES = {
  primary:
    "bg-primary text-on-primary border border-primary hover:bg-deep-green hover:border-deep-green shadow-[0_2px_8px_rgba(32,39,34,0.08)]",
  secondary:
    "bg-surface text-on-surface border border-border hover:bg-surface-secondary",
  tertiary:
    "bg-transparent text-on-surface border border-transparent hover:bg-surface-secondary",
  destructive:
    "bg-error-container text-on-error-container border border-error/30 hover:bg-error hover:text-on-primary",
  destructiveSolid:
    "bg-error text-on-primary border border-error hover:opacity-90",
  icon:
    "bg-surface text-on-surface border border-border hover:bg-surface-secondary",
};

const SIZE_CLASSES = {
  xs: "px-sm py-xs text-label-md",
  sm: "px-md py-xs text-label-md",
  md: "px-md py-sm text-label-lg",
  lg: "px-lg py-sm text-label-lg",
  icon: "w-9 h-9 p-0",
  "icon-sm": "w-8 h-8 p-0",
};

export function Button({
  variant = "secondary",
  size = "md",
  to,
  href,
  type = "button",
  className = "",
  children,
  ...props
}) {
  const classes = [
    "inline-flex items-center justify-center gap-xs rounded font-label transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed",
    VARIANT_CLASSES[variant] || VARIANT_CLASSES.secondary,
    SIZE_CLASSES[size] || SIZE_CLASSES.md,
    className,
  ].join(" ");

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }

  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }

  return (
    <button type={type} className={classes} {...props}>
      {children}
    </button>
  );
}
