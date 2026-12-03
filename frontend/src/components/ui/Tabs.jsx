import { Icon } from "./Icon";

export function Tabs({ tabs, activeTab, onChange, ariaLabel = "View tabs" }) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center p-xs bg-surface-secondary border border-border rounded"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange?.(tab.id)}
            className={`inline-flex items-center gap-xs px-md py-xs rounded-sm font-label text-label-md transition-colors duration-state-change ${
              isActive
                ? "bg-surface text-on-surface border border-border shadow-[0_1px_2px_rgba(32,39,34,0.04)]"
                : "text-text-secondary hover:text-on-surface border border-transparent"
            }`}
          >
            {tab.icon && (
              <Icon
                name={tab.icon}
                className={`text-[16px] ${isActive ? "text-primary" : ""}`}
              />
            )}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
