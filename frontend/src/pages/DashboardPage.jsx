import { useState } from "react";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, Modal, SearchInput, StatusBadge, Tabs } from "../components/ui";

const INITIAL_REPOSITORIES = [
  {
    id: "acme-platform",
    name: "acme-platform",
    owner: "acme-labs",
    branch: "main",
    visibility: "Private",
    status: "success",
    statusLabel: "Synced",
    filesIndexed: 142,
    progress: 100,
    updatedLabel: "Synced 2h ago",
    primaryAction: true,
  },
  {
    id: "coursemind-ai",
    name: "coursemind-ai",
    owner: "coursemind",
    branch: "main",
    visibility: "Private",
    status: "indexing",
    statusLabel: "Indexing",
    filesIndexed: 89,
    progress: 68,
    updatedLabel: "Started 14m ago",
  },
  {
    id: "cinevo",
    name: "cinevo",
    owner: "cinevo-hq",
    branch: "main",
    visibility: "Public",
    status: "success",
    statusLabel: "Synced",
    filesIndexed: 214,
    progress: 100,
    updatedLabel: "Synced 1d ago",
  },
  {
    id: "sensegrid",
    name: "sensegrid",
    owner: "sensegrid-io",
    branch: "main",
    visibility: "Public",
    status: "success",
    statusLabel: "Synced",
    filesIndexed: 64,
    progress: 100,
    updatedLabel: "Synced 6m ago",
  },
];

const RECENT_ACTIVITY = [
  {
    id: "act-1",
    icon: "sync",
    iconContainer: "bg-surface-secondary text-primary",
    title: "Repository synchronized",
    repo: "sensegrid",
    description: "Synced latest commit on main (3 updated files)",
    time: "6m ago",
  },
  {
    id: "act-2",
    icon: "auto_awesome",
    iconContainer: "bg-surface-secondary text-primary",
    title: "Documentation generated",
    repo: "acme-platform",
    description: "Updated API reference for src/lib/auth.ts",
    time: "2h ago",
  },
  {
    id: "act-3",
    icon: "check_circle",
    iconContainer: "bg-success-container text-success",
    title: "Indexing completed",
    repo: "cinevo",
    description: "214 source files understood across 11 directories",
    time: "1d ago",
  },
  {
    id: "act-4",
    icon: "link",
    iconContainer: "bg-surface-secondary text-primary",
    title: "Repository connected",
    repo: "coursemind-ai",
    description: "Connected via GitHub OAuth with read-only access",
    time: "2d ago",
  },
];

export function DashboardPage() {
  const [activeTab, setActiveTab] = useState("connected");
  const [searchQuery, setSearchQuery] = useState("");
  const [connectOpen, setConnectOpen] = useState(false);
  const [repoInput, setRepoInput] = useState("");

  const query = searchQuery.trim().toLowerCase();
  const visibleRepos = INITIAL_REPOSITORIES.filter(
    (repo) =>
      !query ||
      `${repo.name} ${repo.owner}`.toLowerCase().includes(query)
  );

  const totalFiles = INITIAL_REPOSITORIES.reduce((sum, r) => sum + r.filesIndexed, 0);

  const closeConnectModal = () => {
    setConnectOpen(false);
    setRepoInput("");
  };

  return (
    <AppShell mode="dashboard">
      <div id="overview" className="max-w-6xl mx-auto px-md md:px-xl py-lg md:py-xl flex flex-col gap-xl">
        {/* Dashboard Header */}
        <header id="repositories" className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-lg border-b border-border">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Your repositories
            </h1>
            <p className="font-body text-body-md text-text-secondary mt-xs">
              Everything your codebase knows, in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search repositories..."
              ariaLabel="Search repositories"
              className="w-full sm:w-64"
            />
            <Button
              variant="primary"
              size="md"
              onClick={() => setConnectOpen(true)}
              className="shrink-0"
            >
              <Icon name="add" className="text-[18px]" />
              <span>Connect repository</span>
            </Button>
          </div>
        </header>

        {/* View State Switcher */}
        <div className="flex items-center justify-between gap-md">
          <Tabs
            ariaLabel="Dashboard view state"
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              { id: "connected", label: `Connected (${INITIAL_REPOSITORIES.length})`, icon: "folder_copy" },
              { id: "empty", label: "Empty state", icon: "inbox" },
            ]}
          />

          <span className="hidden sm:inline font-body text-body-sm text-text-secondary tabular-nums">
            {totalFiles} total files indexed
          </span>
        </div>

        {/* Connected Panel */}
        {activeTab === "connected" ? (
          <div className="flex flex-col gap-xl">
            {visibleRepos.length === 0 ? (
              <Card variant="plain" className="p-lg text-center">
                <p className="font-body text-body-md text-text-secondary">
                  No connected repositories match "{searchQuery.trim()}".
                </p>
              </Card>
            ) : (
            <section
              aria-label="Connected repositories"
              className="grid grid-cols-1 md:grid-cols-2 gap-md items-stretch"
            >
              {visibleRepos.map((repo) => (
                <Card
                  key={repo.id}
                  as="article"
                  variant="elevated"
                  className="p-lg flex flex-col justify-between gap-md h-full"
                >
                  <div className="flex flex-col gap-md">
                    <header className="flex items-start justify-between gap-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-xs flex-wrap">
                          <Icon name="account_tree" className="text-[18px] text-primary shrink-0" />
                          <h2 className="font-title text-title-md text-on-surface">
                            {repo.name}
                          </h2>
                          <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary">
                            {repo.visibility}
                          </span>
                        </div>
                        <p className="font-code text-code-sm text-text-secondary mt-xs">
                          {repo.owner} · {repo.branch}
                        </p>
                      </div>
                      <StatusBadge variant={repo.status}>{repo.statusLabel}</StatusBadge>
                    </header>

                    <div className="flex flex-col gap-xs">
                      <div className="flex items-center justify-between text-body-sm text-text-secondary tabular-nums">
                        <span>{repo.filesIndexed} files indexed</span>
                        <span>{repo.progress}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-secondary rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            repo.status === "indexing" ? "bg-sage" : "bg-primary"
                          }`}
                          style={{ width: `${repo.progress}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <footer className="flex items-center justify-between pt-md border-t border-border">
                    <span className="font-body text-body-sm text-text-secondary">
                      {repo.updatedLabel}
                    </span>
                    <Button
                      to={`/repos/${repo.id}`}
                      variant={repo.primaryAction ? "primary" : "secondary"}
                      size="xs"
                    >
                      <span>Open repository</span>
                      <Icon name="arrow_forward" className="text-[15px]" />
                    </Button>
                  </footer>
                </Card>
              ))}
            </section>
            )}

            {/* Recent Activity */}
            <Card
              as="section"
              id="recent-activity"
              aria-labelledby="activity-heading"
              variant="plain"
              className="p-lg"
            >
              <div className="flex items-center justify-between pb-md border-b border-border">
                <div>
                  <h2 id="activity-heading" className="font-headline text-headline-md text-on-surface">
                    Recent activity
                  </h2>
                  <p className="font-body text-body-sm text-text-secondary">
                    Latest indexing and documentation events across your workspace.
                  </p>
                </div>
                <span className="font-label text-label-sm uppercase text-text-secondary shrink-0">
                  LIVE LOG
                </span>
              </div>

              <ul className="divide-y divide-border">
                {RECENT_ACTIVITY.map((entry) => (
                  <li key={entry.id} className="py-md flex items-center justify-between gap-md">
                    <div className="flex items-center gap-md min-w-0">
                      <span
                        className={`w-8 h-8 rounded-full border border-border flex items-center justify-center shrink-0 ${entry.iconContainer}`}
                      >
                        <Icon name={entry.icon} className="text-[16px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-body text-body-md text-on-surface">
                          {entry.title} · <span className="font-code text-code-sm">{entry.repo}</span>
                        </p>
                        <p className="font-body text-body-sm text-text-secondary">
                          {entry.description}
                        </p>
                      </div>
                    </div>
                    <span className="font-body text-body-sm text-text-secondary shrink-0">
                      {entry.time}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        ) : (
          <Card
            as="article"
            variant="elevated"
            className="p-2xl md:p-3xl flex flex-col items-center justify-center text-center gap-lg"
          >
            <div className="w-12 h-12 rounded-full bg-surface-secondary border border-border flex items-center justify-center text-primary">
              <Icon name="menu_book" className="text-[24px]" />
            </div>
            <div className="max-w-md flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase text-text-secondary">
                GETTING STARTED
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
                Your code deserves to be understood.
              </h2>
              <p className="font-body text-body-md text-text-secondary text-pretty">
                Connect a public or private GitHub repository to generate searchable documentation, architecture explanations, and repository-aware AI chat.
              </p>
            </div>
            <Button variant="primary" size="lg" onClick={() => setConnectOpen(true)} className="gap-sm">
              <Icon name="account_tree" className="text-[18px]" />
              <span>Connect your first repository</span>
            </Button>
            <p className="font-body text-body-sm text-text-secondary">
              Read-only access · Setup in seconds · Always in sync
            </p>
          </Card>
        )}
      </div>

      {/* Connect Repository Modal */}
      <Modal
        open={connectOpen}
        onClose={closeConnectModal}
        title="Connect a GitHub repository"
        subtitle="Read-only access · Always in sync with main."
        footer={
          <>
            <Button variant="secondary" size="md" onClick={closeConnectModal}>
              Cancel
            </Button>
            <Button type="submit" form="connect-repo-form" variant="primary" size="md">
              Index repository
            </Button>
          </>
        }
      >
        <form
          id="connect-repo-form"
          onSubmit={(e) => {
            e.preventDefault();
            closeConnectModal();
          }}
        >
          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">
              Repository URL or owner/name
            </span>
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="acme-labs/new-service"
              className="w-full bg-background border border-border rounded px-md py-sm font-code text-code-sm text-on-surface placeholder:text-text-secondary focus:border-primary focus:ring-1 focus:ring-primary"
            />
          </label>
        </form>
      </Modal>
    </AppShell>
  );
}
