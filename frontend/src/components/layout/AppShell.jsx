import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { BrandMark, DropdownMenu, Icon, Modal } from "../ui";

const WORKSPACE_REPOS_FALLBACK = [
  { id: "acme-platform", name: "acme-platform", owner: "acme-labs", branch: "main", active: true },
  { id: "coursemind-ai", name: "coursemind-ai", owner: "coursemind", branch: "main" },
  { id: "cinevo", name: "cinevo", owner: "cinevo-hq", branch: "main" },
  { id: "sensegrid", name: "sensegrid", owner: "sensegrid-io", branch: "main" },
];

export function AppShell({
  mode = "workspace",
  repoId = "acme-platform",
  repoOwner = "acme-labs",
  branch = "main",
  breadcrumbs = [],
  headerActions,
  sidebarExtra,
  customSidebarContent,
  sidebarFooter,
  rightPanel,
  user = { initials: "AR", name: "Alex Rivera", email: "alex@acme.dev" },
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();

  const workspaceNavItems = [
    { to: `/repos/${repoId}`, label: "Overview", icon: "dashboard", end: true },
    { to: `/repos/${repoId}/wiki`, label: "Wiki", icon: "auto_stories" },
    { to: `/repos/${repoId}/ask`, label: "Ask Repository", icon: "chat_bubble_outline" },
    { to: `/repos/${repoId}/files`, label: "Indexed Files", icon: "folder_open" },
    { to: `/repos/${repoId}/history`, label: "Index History", icon: "history" },
    { to: `/repos/${repoId}/settings`, label: "Repository Settings", icon: "settings" },
  ];

  const dashboardNavItems = [
    { id: "overview", label: "Overview", icon: "dashboard", hash: "#overview" },
    { id: "repositories", label: "Repositories", icon: "folder_copy", hash: "#repositories", defaultActive: true },
    { id: "recent-activity", label: "Recent activity", icon: "history", hash: "#recent-activity" },
  ];

  const handleDashboardNavClick = (hash, onNavigate) => {
    onNavigate?.();
    if (!hash) return;
    const target = document.getElementById(hash.replace("#", ""));
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const renderNavLinks = (onNavigate) => {
    if (mode === "dashboard") {
      return (
        <nav aria-label="Primary" className="flex flex-col gap-xs">
          {dashboardNavItems.map((item) => {
            const isActive = Boolean(item.defaultActive);
            return (
              <a
                key={item.id}
                href={item.hash}
                aria-current={isActive ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  handleDashboardNavClick(item.hash, onNavigate);
                }}
                className={`flex items-center gap-sm px-sm py-xs rounded font-label text-label-md transition-colors duration-state-change ${
                  isActive
                    ? "bg-surface-secondary text-on-surface"
                    : "text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface"
                }`}
              >
                <Icon
                  name={item.icon}
                  className={`text-[18px] ${isActive ? "text-primary" : ""}`}
                />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      );
    }

    return (
      <nav aria-label="Repository navigation" className="flex flex-col gap-xs">
        {workspaceNavItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-sm px-sm py-xs rounded font-label text-label-md transition-colors duration-state-change ${
                isActive
                  ? "bg-surface-secondary text-on-surface"
                  : "text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  name={item.icon}
                  className={`text-[18px] ${isActive ? "text-primary" : ""}`}
                />
                <span>{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    );
  };

  const renderRepoSelector = () => (
    <DropdownMenu
      align="left"
      menuWidthClass="w-full"
      selectedValue={repoId}
      items={WORKSPACE_REPOS_FALLBACK.map((r) => ({ value: r.id, label: r.name }))}
      onSelect={(item) => navigate(`/repos/${item.value}`)}
      trigger={({ open }) => (
        <button
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          className="w-full flex items-center justify-between p-sm rounded bg-background border border-border hover:border-sage transition-colors duration-state-change text-left"
        >
          <div className="flex items-center gap-sm min-w-0">
            <span className="w-7 h-7 rounded bg-surface border border-border flex items-center justify-center text-primary shrink-0">
              <Icon name="account_tree" className="text-[16px]" />
            </span>
            <div className="min-w-0">
              <p className="font-label text-label-md text-on-surface truncate">{repoId}</p>
              <p className="font-code text-code-sm text-text-secondary truncate">
                {repoOwner} · {branch}
              </p>
            </div>
          </div>
          <Icon name="unfold_more" className="text-[16px] text-text-secondary shrink-0" />
        </button>
      )}
    />
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background text-on-background font-body antialiased">
      {/* Mobile Top Bar */}
      <header className="lg:hidden w-full bg-surface border-b border-border px-md py-sm flex items-center justify-between gap-md">
        <BrandMark to="/dashboard" />
        <button
          type="button"
          aria-label="Open navigation"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-border text-on-surface hover:bg-surface-secondary"
        >
          <Icon name="menu" className="text-[20px]" />
        </button>
      </header>

      {/* Mobile Drawer */}
      <Modal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        variant="drawer"
        title={mode === "dashboard" ? "autowiki." : repoId}
      >
        <div className="flex flex-col gap-lg flex-1">
          {customSidebarContent ? customSidebarContent(() => setDrawerOpen(false)) : renderNavLinks(() => setDrawerOpen(false))}
          {mode === "dashboard" && (
            <div className="flex flex-col gap-xs">
              <span className="px-sm font-label text-label-sm uppercase text-text-secondary">
                WORKSPACE
              </span>
              <ul className="flex flex-col gap-xs">
                {WORKSPACE_REPOS_FALLBACK.map((repo, idx) => (
                  <li key={repo.id}>
                    <Link
                      to={`/repos/${repo.id}`}
                      onClick={() => setDrawerOpen(false)}
                      className={`flex items-center justify-between px-sm py-xs rounded font-label text-label-md transition-colors duration-state-change ${
                        idx === 0
                          ? "bg-surface-secondary/70 border border-border text-on-surface"
                          : "text-text-secondary hover:bg-surface-secondary/50 hover:text-on-surface"
                      }`}
                    >
                      <span className="inline-flex items-center gap-sm min-w-0">
                        <Icon
                          name="account_tree"
                          className={`text-[16px] shrink-0 ${idx === 0 ? "text-primary" : ""}`}
                        />
                        <span className="truncate">{repo.name}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {sidebarExtra}
        </div>
      </Modal>

      {/* Fixed Left Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between bg-surface border-r border-border p-md min-h-screen">
        <div className="flex flex-col gap-lg">
          <div className="px-xs">
            <BrandMark to="/dashboard" />
          </div>

          {mode === "workspace" && renderRepoSelector()}

          {customSidebarContent ? customSidebarContent() : renderNavLinks()}

          {mode === "dashboard" && (
            <div className="flex flex-col gap-xs">
              <span className="px-sm font-label text-label-sm uppercase text-text-secondary">
                WORKSPACE
              </span>
              <ul className="flex flex-col gap-xs">
                {WORKSPACE_REPOS_FALLBACK.map((repo, idx) => (
                  <li key={repo.id}>
                    <Link
                      to={`/repos/${repo.id}`}
                      className={`flex items-center justify-between px-sm py-xs rounded font-label text-label-md transition-colors duration-state-change ${
                        idx === 0
                          ? "bg-surface-secondary/70 border border-border text-on-surface"
                          : "text-text-secondary hover:bg-surface-secondary/50 hover:text-on-surface"
                      }`}
                    >
                      <span className="inline-flex items-center gap-sm min-w-0">
                        <Icon
                          name="account_tree"
                          className={`text-[16px] shrink-0 ${idx === 0 ? "text-primary" : ""}`}
                        />
                        <span className="truncate">{repo.name}</span>
                      </span>
                      {repo.active && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-success shrink-0"
                          title="Active"
                        />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sidebarExtra}
        </div>

        {/* Sidebar Footer */}
        {sidebarFooter ? (
          sidebarFooter
        ) : (
          <div className="flex flex-col gap-sm pt-md border-t border-border">
            {mode === "dashboard" && (
              <Link
                to={`/repos/${repoId}/settings`}
                className="flex items-center gap-sm px-sm py-xs rounded text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface font-label text-label-md transition-colors duration-state-change"
              >
                <Icon name="settings" className="text-[18px]" />
                <span>Settings</span>
              </Link>
            )}
            <div className="flex items-center gap-sm px-xs py-xs">
              <span className="w-8 h-8 rounded-full bg-surface-secondary border border-border flex items-center justify-center font-label text-label-md text-primary shrink-0">
                {user.initials}
              </span>
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface truncate">
                  {user.name}
                </p>
                <p className="font-body text-body-sm text-text-secondary truncate">
                  {user.email}
                </p>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Main Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {(breadcrumbs.length > 0 || headerActions) && (
          <header className="w-full bg-surface border-b border-border px-md md:px-xl py-sm flex flex-wrap items-center justify-between gap-md">
            <nav aria-label="Breadcrumb" className="flex items-center gap-xs font-body text-body-sm text-text-secondary">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.label} className="inline-flex items-center gap-xs">
                  {idx > 0 && <span aria-hidden="true">/</span>}
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className={`hover:text-on-surface transition-colors ${
                        crumb.mono ? "font-code text-code-sm" : ""
                      }`}
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-on-surface font-label text-label-md">
                      {crumb.label}
                    </span>
                  )}
                </span>
              ))}
            </nav>

            {headerActions && (
              <div className="flex flex-wrap items-center gap-sm">{headerActions}</div>
            )}
          </header>
        )}

        <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      </div>

      {rightPanel}
    </div>
  );
}
