import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { BrandMark, DropdownMenu, Icon, Modal, Toast } from "../ui";

const WORKSPACE_REPOS_FALLBACK = [
  { id: "acme-platform", name: "acme-platform", owner: "acme-labs", branch: "main", active: true },
  { id: "coursemind-ai", name: "coursemind-ai", owner: "coursemind", branch: "main" },
  { id: "cinevo", name: "cinevo", owner: "cinevo-hq", branch: "main" },
  { id: "sensegrid", name: "sensegrid", owner: "sensegrid-io", branch: "main" },
];

function getInitials(user) {
  const source = (user?.name || user?.username || "AW").trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppShell({
  mode = "workspace",
  repoId = "acme-platform",
  repoName,
  repoOwner = "acme-labs",
  branch = "main",
  workspaceRepos,
  breadcrumbs = [],
  headerActions,
  sidebarExtra,
  customSidebarContent,
  sidebarFooter,
  rightPanel,
  children,
}) {
  const { user, logout, isLoggingOut } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const navigate = useNavigate();

  const sidebarRepos = workspaceRepos ?? WORKSPACE_REPOS_FALLBACK;
  const activeRepoLabel = repoName || repoId;

  const renderDashboardWorkspaceList = (onNavigate) => (
    <div className="flex flex-col gap-xs">
      <span className="px-sm font-label text-label-sm uppercase text-text-secondary">
        WORKSPACE
      </span>
      {sidebarRepos.length === 0 ? (
        <p className="px-sm py-xs font-body text-body-sm text-text-secondary">
          No connected repositories
        </p>
      ) : (
        <ul className="flex flex-col gap-xs">
          {sidebarRepos.map((repo, idx) => {
            const isReady = repo.status ? repo.status === "READY" : Boolean(repo.active || idx === 0);
            return (
              <li key={repo.id}>
                <Link
                  to={`/repos/${repo.id}`}
                  onClick={onNavigate}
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
                  {isReady && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-success shrink-0"
                      title="Ready"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const handleLogout = async () => {
    setLogoutError("");
    try {
      await logout();
      setDrawerOpen(false);
      navigate("/", { replace: true });
    } catch (err) {
      setLogoutError(err?.message || "Unable to sign out right now.");
    }
  };

  const displayName = user?.name || user?.username || "GitHub User";
  const displaySubtext =
    user?.email || (user?.username ? `@${user.username}` : "");
  const initials = getInitials(user);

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

  const renderRepoSelector = () => {
    const selectorRepos =
      workspaceRepos !== undefined
        ? workspaceRepos.length > 0
          ? workspaceRepos
          : [{ id: repoId, name: activeRepoLabel }]
        : WORKSPACE_REPOS_FALLBACK;

    return (
      <DropdownMenu
        align="left"
        menuWidthClass="w-full"
        selectedValue={repoId}
        items={selectorRepos.map((r) => ({ value: r.id, label: r.name || r.fullName || r.id }))}
        onSelect={(item) => {
          if (item.value && item.value !== repoId) {
            navigate(`/repos/${item.value}`);
          }
        }}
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
                <p className="font-label text-label-md text-on-surface truncate">
                  {activeRepoLabel}
                </p>
                <p className="font-code text-code-sm text-text-secondary truncate">
                  {repoOwner ? `${repoOwner}${branch ? ` · ${branch}` : ""}` : branch}
                </p>
              </div>
            </div>
            <Icon name="unfold_more" className="text-[16px] text-text-secondary shrink-0" />
          </button>
        )}
      />
    );
  };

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
        title={mode === "dashboard" ? "autowiki." : activeRepoLabel}
      >
        <div className="flex flex-col gap-lg flex-1">
          {customSidebarContent ? customSidebarContent(() => setDrawerOpen(false)) : renderNavLinks(() => setDrawerOpen(false))}
          {mode === "dashboard" && renderDashboardWorkspaceList(() => setDrawerOpen(false))}
          {sidebarExtra}
          <div className="pt-md mt-auto border-t border-border flex items-center justify-between gap-sm">
            <div className="flex items-center gap-sm min-w-0">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={displayName}
                  className="w-8 h-8 rounded-full border border-border object-cover shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-surface-secondary border border-border flex items-center justify-center font-label text-label-md text-primary shrink-0">
                  {initials}
                </span>
              )}
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface truncate">
                  {displayName}
                </p>
                {displaySubtext && (
                  <p className="font-body text-body-sm text-text-secondary truncate">
                    {displaySubtext}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label="Sign out"
              title="Sign out"
              className="p-xs rounded text-text-secondary hover:text-on-surface hover:bg-surface-secondary transition-colors duration-state-change shrink-0"
            >
              <Icon name="logout" className="text-[18px]" />
            </button>
          </div>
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

          {mode === "dashboard" && renderDashboardWorkspaceList()}

          {sidebarExtra}
        </div>

        {/* Sidebar Footer */}
        {sidebarFooter ? (
          sidebarFooter
        ) : (
          <div className="flex flex-col gap-sm pt-md border-t border-border">
            {mode === "dashboard" && sidebarRepos[0]?.id && (
              <Link
                to={`/repos/${sidebarRepos[0].id}/settings`}
                className="flex items-center gap-sm px-sm py-xs rounded text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface font-label text-label-md transition-colors duration-state-change"
              >
                <Icon name="settings" className="text-[18px]" />
                <span>Settings</span>
              </Link>
            )}
            <div className="flex items-center justify-between gap-sm px-xs py-xs">
              <div className="flex items-center gap-sm min-w-0">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={displayName}
                    className="w-8 h-8 rounded-full border border-border object-cover shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-surface-secondary border border-border flex items-center justify-center font-label text-label-md text-primary shrink-0">
                    {initials}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="font-label text-label-md text-on-surface truncate">
                    {displayName}
                  </p>
                  {displaySubtext && (
                    <p className="font-body text-body-sm text-text-secondary truncate">
                      {displaySubtext}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label="Sign out"
                title="Sign out"
                className="p-xs rounded text-text-secondary hover:text-on-surface hover:bg-surface-secondary transition-colors duration-state-change shrink-0"
              >
                <Icon name="logout" className="text-[18px]" />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Area */}
      <div className="flex-1 min-w-0 w-full flex flex-col">
        {(breadcrumbs.length > 0 || headerActions) && (
          <header className="w-full bg-surface border-b border-border px-md md:px-xl py-sm flex flex-wrap items-center justify-between gap-md">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-xs min-w-0 max-w-full font-body text-body-sm text-text-secondary">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.label} className="inline-flex items-center gap-xs min-w-0 max-w-full">
                  {idx > 0 && <span aria-hidden="true">/</span>}
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className={`hover:text-on-surface transition-colors break-words ${
                        crumb.mono ? "font-code text-code-sm" : ""
                      }`}
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-on-surface font-label text-label-md break-words">
                      {crumb.label}
                    </span>
                  )}
                </span>
              ))}
            </nav>

            {headerActions && (
              <div className="flex flex-wrap items-center gap-sm max-w-full">{headerActions}</div>
            )}
          </header>
        )}

        <main className="flex-1 min-w-0 w-full flex flex-col">{children}</main>
      </div>

      {rightPanel}
      <Toast
        message={logoutError}
        variant="error"
        onDismiss={() => setLogoutError("")}
      />
    </div>
  );
}
