import { useCallback, useEffect, useMemo, useState } from "react";
import { reposApi } from "../services/api";
import { formatRelativeTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import { ConnectRepoModal } from "../components/dashboard/ConnectRepoModal";
import {
  Button,
  Card,
  Icon,
  SearchInput,
  StatusBadge,
  Toast,
} from "../components/ui";

const STATUS_META = {
  READY: { badge: "success", label: "Synced" },
  INDEXING: { badge: "indexing", label: "Indexing" },
  PENDING: { badge: "neutral", label: "Queued" },
  FAILED: { badge: "error", label: "Failed" },
};

function getActivityMeta(repo) {
  if (repo.status === "READY") {
    return {
      icon: "check_circle",
      iconContainer: "bg-success-container text-success",
      title: "Indexing completed",
      description: `${repo.fileCount} files indexed (${repo.chunkCount} chunks) on ${repo.defaultBranch}`,
      timestamp: repo.lastIndexedAt || repo.updatedAt,
    };
  }
  if (repo.status === "INDEXING") {
    return {
      icon: "sync",
      iconContainer: "bg-surface-secondary text-primary",
      title: "Indexing in progress",
      description: `Scanning & embedding ${repo.defaultBranch}`,
      timestamp: repo.updatedAt,
    };
  }
  if (repo.status === "FAILED") {
    return {
      icon: "error",
      iconContainer: "bg-error-container text-error",
      title: "Indexing failed",
      description: repo.errorMessage || `Failed while indexing ${repo.defaultBranch}`,
      timestamp: repo.updatedAt,
    };
  }
  return {
    icon: "schedule",
    iconContainer: "bg-surface-secondary text-primary",
    title: "Indexing queued",
    description: `Waiting for worker on ${repo.defaultBranch}`,
    timestamp: repo.updatedAt,
  };
}

export function DashboardPage() {
  const [repositories, setRepositories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [connectOpen, setConnectOpen] = useState(false);
  const [retryingRepoId, setRetryingRepoId] = useState(null);
  const [toast, setToast] = useState({ message: "", variant: "success" });

  const showToast = useCallback((message, variant = "success") => {
    setToast({ message, variant });
  }, []);

  useEffect(() => {
    if (!toast.message) return undefined;
    const timer = setTimeout(() => setToast({ message: "", variant: "success" }), 3000);
    return () => clearTimeout(timer);
  }, [toast.message]);

  const fetchRepositories = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await reposApi.list();
      setRepositories(Array.isArray(data?.repositories) ? data.repositories : []);
      if (!silent) setError(null);
    } catch (err) {
      if (!silent) {
        setError(err?.message || "Failed to load repositories.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchRepositories();
  }, [fetchRepositories]);

  const hasActiveJobs = useMemo(
    () =>
      repositories.some(
        (repo) => repo.status === "PENDING" || repo.status === "INDEXING"
      ),
    [repositories]
  );

  useEffect(() => {
    if (!hasActiveJobs) return undefined;
    const interval = setInterval(() => {
      fetchRepositories({ silent: true });
    }, 4000);
    return () => clearInterval(interval);
  }, [hasActiveJobs, fetchRepositories]);

  const filteredRepositories = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return repositories;
    return repositories.filter((repo) =>
      `${repo.name} ${repo.owner} ${repo.fullName}`.toLowerCase().includes(query)
    );
  }, [repositories, searchQuery]);

  const totalFiles = useMemo(
    () => repositories.reduce((sum, repo) => sum + (repo.fileCount || 0), 0),
    [repositories]
  );

  const handleIndexed = async (result) => {
    const fullName = result?.repository?.fullName || "repository";
    showToast(`Indexing queued for ${fullName}`, "success");
    await fetchRepositories({ silent: true });
  };

  const handleRetryRepo = async (repo) => {
    setRetryingRepoId(repo.id);
    try {
      await reposApi.indexRepo({
        fullName: repo.fullName,
        branch: repo.defaultBranch,
      });
      showToast(`Re-indexing queued for ${repo.fullName}`, "success");
      await fetchRepositories({ silent: true });
    } catch (err) {
      showToast(err?.message || "Failed to retry repository indexing.", "error");
    } finally {
      setRetryingRepoId(null);
    }
  };

  return (
    <AppShell mode="dashboard" workspaceRepos={repositories}>
      <div
        id="overview"
        className="max-w-6xl mx-auto px-md md:px-xl py-lg md:py-xl flex flex-col gap-xl"
      >
        {/* Dashboard Header */}
        <header
          id="repositories"
          className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-lg border-b border-border"
        >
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

        {/* Summary Strip */}
        {!loading && !error && repositories.length > 0 && (
          <div className="flex items-center justify-between gap-md">
            <div className="inline-flex items-center gap-xs px-md py-xs rounded bg-surface-secondary border border-border font-label text-label-md text-on-surface">
              <Icon name="folder_copy" className="text-[16px] text-primary" />
              <span>Connected ({repositories.length})</span>
            </div>

            <div className="flex items-center gap-sm">
              <span className="hidden sm:inline font-body text-body-sm text-text-secondary tabular-nums">
                {totalFiles} total files indexed
              </span>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => fetchRepositories()}
                title="Refresh repository status"
              >
                <Icon name="refresh" className="text-[15px]" />
                <span>Refresh</span>
              </Button>
            </div>
          </div>
        )}

        {/* Loading Skeletons */}
        {loading ? (
          <section
            aria-label="Loading repositories"
            className="grid grid-cols-1 md:grid-cols-2 gap-md items-stretch"
          >
            {[1, 2, 3, 4].map((skeleton) => (
              <Card
                key={skeleton}
                variant="elevated"
                className="p-lg flex flex-col justify-between gap-md animate-pulse"
              >
                <div className="flex flex-col gap-md">
                  <div className="flex items-start justify-between gap-sm">
                    <div className="flex flex-col gap-xs">
                      <div className="h-5 w-40 bg-surface-secondary rounded-sm" />
                      <div className="h-3.5 w-32 bg-surface-secondary rounded-sm" />
                    </div>
                    <div className="h-6 w-16 bg-surface-secondary rounded-full" />
                  </div>
                  <div className="flex flex-col gap-xs">
                    <div className="h-3.5 w-28 bg-surface-secondary rounded-sm" />
                    <div className="w-full h-1.5 bg-surface-secondary rounded-full" />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-md border-t border-border">
                  <div className="h-3.5 w-24 bg-surface-secondary rounded-sm" />
                  <div className="h-7 w-28 bg-surface-secondary rounded" />
                </div>
              </Card>
            ))}
          </section>
        ) : error ? (
          <Card variant="elevated" className="p-xl flex flex-col items-center text-center gap-md">
            <div className="w-10 h-10 rounded-full bg-error-container border border-error/30 flex items-center justify-center text-error">
              <Icon name="error" className="text-[20px]" />
            </div>
            <div className="max-w-md flex flex-col gap-xs">
              <h2 className="font-title text-title-md text-on-surface">
                Failed to load repositories
              </h2>
              <p className="font-body text-body-sm text-text-secondary">{error}</p>
            </div>
            <Button variant="primary" size="sm" onClick={() => fetchRepositories()}>
              Retry
            </Button>
          </Card>
        ) : repositories.length === 0 ? (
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
                Connect a GitHub repository to generate searchable documentation, architecture explanations, and repository-aware AI chat.
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={() => setConnectOpen(true)}
              className="gap-sm"
            >
              <Icon name="account_tree" className="text-[18px]" />
              <span>Connect your first repository</span>
            </Button>
            <p className="font-body text-body-sm text-text-secondary">
              Read-only access · Setup in seconds · Asynchronous indexing
            </p>
          </Card>
        ) : (
          <div className="flex flex-col gap-xl">
            {filteredRepositories.length === 0 ? (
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
                {filteredRepositories.map((repo, idx) => {
                  const statusMeta = STATUS_META[repo.status] || STATUS_META.PENDING;
                  const timeLabel = repo.lastIndexedAt
                    ? `Synced ${formatRelativeTime(repo.lastIndexedAt)}`
                    : formatRelativeTime(repo.updatedAt)
                    ? `Updated ${formatRelativeTime(repo.updatedAt)}`
                    : null;

                  return (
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
                              <Icon
                                name="account_tree"
                                className="text-[18px] text-primary shrink-0"
                              />
                              <h2 className="font-title text-title-md text-on-surface">
                                {repo.name}
                              </h2>
                              {typeof repo.isPrivate === "boolean" && (
                                <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary">
                                  {repo.isPrivate ? "Private" : "Public"}
                                </span>
                              )}
                              {repo.language && (
                                <span className="font-label text-label-md text-text-secondary">
                                  {repo.language}
                                </span>
                              )}
                            </div>
                            <p className="font-code text-code-sm text-text-secondary mt-xs">
                              {repo.fullName}
                              {repo.defaultBranch ? ` · ${repo.defaultBranch}` : ""}
                            </p>
                            {repo.description && (
                              <p className="font-body text-body-sm text-text-secondary mt-xs line-clamp-2">
                                {repo.description}
                              </p>
                            )}
                          </div>
                          <StatusBadge variant={statusMeta.badge}>
                            {statusMeta.label}
                          </StatusBadge>
                        </header>

                        <div className="flex flex-col gap-xs">
                          <div className="flex items-center justify-between text-body-sm text-text-secondary tabular-nums">
                            {repo.status === "READY" ? (
                              <>
                                <span>{repo.fileCount} files indexed</span>
                                <span>{repo.chunkCount} chunks</span>
                              </>
                            ) : repo.status === "FAILED" ? (
                              <span className="text-error truncate">
                                {repo.errorMessage || "Indexing failed."}
                              </span>
                            ) : repo.status === "INDEXING" ? (
                              <span>Indexing repository...</span>
                            ) : (
                              <span>Queued for indexing...</span>
                            )}
                          </div>
                          <div className="w-full h-1.5 bg-surface-secondary rounded-full overflow-hidden">
                            {repo.status === "READY" ? (
                              <div className="h-full bg-primary rounded-full w-full" />
                            ) : repo.status === "FAILED" ? (
                              <div className="h-full bg-error/40 rounded-full w-full" />
                            ) : (
                              <div
                                className={`h-full bg-sage rounded-full animate-pulse ${
                                  repo.status === "INDEXING" ? "w-2/3" : "w-1/4"
                                }`}
                              />
                            )}
                          </div>
                        </div>
                      </div>

                      <footer className="flex items-center justify-between gap-sm pt-md border-t border-border">
                        <span className="font-body text-body-sm text-text-secondary">
                          {timeLabel || "—"}
                        </span>
                        <div className="flex items-center gap-xs">
                          {repo.status === "FAILED" && (
                            <Button
                              variant="secondary"
                              size="xs"
                              disabled={retryingRepoId === repo.id}
                              onClick={() => handleRetryRepo(repo)}
                            >
                              <Icon name="refresh" className="text-[14px]" />
                              <span>
                                {retryingRepoId === repo.id ? "Queuing..." : "Retry"}
                              </span>
                            </Button>
                          )}
                          <Button
                            to={`/repos/${repo.id}`}
                            variant={idx === 0 && repo.status === "READY" ? "primary" : "secondary"}
                            size="xs"
                          >
                            <span>Open repository</span>
                            <Icon name="arrow_forward" className="text-[15px]" />
                          </Button>
                        </div>
                      </footer>
                    </Card>
                  );
                })}
              </section>
            )}

            {/* Recent Activity (derived from real Repository records) */}
            <Card
              as="section"
              id="recent-activity"
              aria-labelledby="activity-heading"
              variant="plain"
              className="p-lg"
            >
              <div className="flex items-center justify-between pb-md border-b border-border">
                <div>
                  <h2
                    id="activity-heading"
                    className="font-headline text-headline-md text-on-surface"
                  >
                    Recent activity
                  </h2>
                  <p className="font-body text-body-sm text-text-secondary">
                    Latest repository indexing status across your workspace.
                  </p>
                </div>
                {hasActiveJobs && (
                  <span className="font-label text-label-sm uppercase text-primary shrink-0">
                    POLLING LIVE
                  </span>
                )}
              </div>

              <ul className="divide-y divide-border">
                {repositories.slice(0, 5).map((repo) => {
                  const activity = getActivityMeta(repo);
                  const relative = formatRelativeTime(activity.timestamp);

                  return (
                    <li
                      key={repo.id}
                      className="py-md flex items-center justify-between gap-md"
                    >
                      <div className="flex items-center gap-md min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full border border-border flex items-center justify-center shrink-0 ${activity.iconContainer}`}
                        >
                          <Icon name={activity.icon} className="text-[16px]" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-body text-body-md text-on-surface">
                            {activity.title} ·{" "}
                            <span className="font-code text-code-sm">{repo.fullName}</span>
                          </p>
                          <p className="font-body text-body-sm text-text-secondary truncate">
                            {activity.description}
                          </p>
                        </div>
                      </div>
                      {relative && (
                        <span className="font-body text-body-sm text-text-secondary shrink-0">
                          {relative}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>
        )}
      </div>

      <ConnectRepoModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        connectedRepositories={repositories}
        onIndexed={handleIndexed}
      />

      <Toast
        message={toast.message}
        variant={toast.variant}
        onDismiss={() => setToast({ message: "", variant: "success" })}
      />
    </AppShell>
  );
}
