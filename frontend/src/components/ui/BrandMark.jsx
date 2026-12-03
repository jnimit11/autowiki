import { Link } from "react-router-dom";
import { Icon } from "./Icon";

export function BrandMark({ to = "/", compact = false }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
    >
      <span
        className={`${
          compact ? "w-6 h-6" : "w-7 h-7"
        } rounded bg-primary text-on-primary flex items-center justify-center shrink-0`}
      >
        <Icon name="menu_book" className={compact ? "text-[14px]" : "text-[16px]"} />
      </span>
      <span className="font-title text-title-md text-on-surface tracking-tight">
        autowiki.
      </span>
    </Link>
  );
}
