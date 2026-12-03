import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { formatDateTime, formatRelativeTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, StatusBadge, Toast } from "../components/ui";

const STATUS_META = {
  READY: { badge: "success", label: "Synced" },
  INDEXING: { badge: "indexing", label: "Indexing" },
  PENDING: { badge: "neutral", label: "Queued" },
  FAILED: { badge: "error", label: "Failed" },
};

function getIndexingPanelMeta(repo) {
  if (repo.status === "READY") {
    return {
      icon: "auto_awesome",
      iconBox: "bg-surface-secondary border-border text-primary",
      title: "Repository indexed",
      description: `${repo.fileCount} files indexed across ${repo.chunkCount} chunks.`,
    };
  }
  if (repo.status === "INDEXING") {
    return {
      icon: "sync",
      iconBox: "bg-surface-secondary border-border text-primary",
      title: "Indexing in progress",
      description: `Scanning files and generating embeddings on ${repo.defaultBranch}.`,
    };
  }
  if (repo.status === "FAILED") {
    return {
      icon: "error",
      iconBox: "bg-error-container border-error/30 text-error",
      title: "Indexing failed",
      description:
        repo.errorMessage || `Indexing failed on branch ${repo.defaultBranch}.`,
    };
  }
  return {
    icon: "schedule",
    iconBox: "bg-surface-secondary border-border text-primary",
    title: "Queued for indexing",
    description: `Waiting for background indexing worker on ${repo.defaultBranch}.`,
  };
}

export function RepositoryWorkspacePage() {
  const { repoId } = useParams();
  const navigate = useNavigate();
  const { loginWithGitHub } = useAuth();

  const [repository, setRepository] = useState(null);
  const [workspaceRepos, setWorkspaceRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [retryingIndex, setRetryingIndex] = useState(false);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);
  const [toast, setToast] = useState({ message: "", variant: "success" });

  const showToast = useCallback((message, variant = "success") => {
    setToast({ message, variant });
  }, []);

  useEffect(() => {
    if (!toast.message) return undefined;
    const timer = setTimeout(() => setToast({ message: "", variant: "success" }), 3000);
    return () => clearTimeout(timer);
  }, [toast.message]);

  // Load repository list for the AppShell workspace selector dropdown.
  useEffect(() => {
    let cancelled = false;
    reposApi
      .list()
      .then((data) => {
        if (!cancelled && Array.isArray(data?.repositories)) {
          setWorkspaceRepos(data.repositories);
        }
      })
      .catch(() => {
        // Non-blocking: sidebar selector falls back gracefully if list fails.
      });
    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const fetchRepository = useCallback(
    async ({ silent = false, showSuccessToast = false } = {}) => {
      if (!repoId) {
        setLoading(true);
        setError(null);
        setErrorStatus(null);
        try {
          const listData = await reposApi.list();
          const firstRepo = Array.isArray(listData?.repositories)
            ? listData.repositories[0]
            : null;
          if (firstRepo?.id) {
            navigate(`/repos/${firstRepo.id}`, { replace: true });
            return;
          }
          setRepository(null);
          setError("No connected repositories found. Connect one from your dashboard.");
          setErrorStatus(404);
        } catch (err) {
          setError(err?.message || "Failed to load repositories.");
          setErrorStatus(err?.status ?? null);
        } finally {
          setLoading(false);
        }
        return;
      }

      if (!silent) {
        setLoading(true);
        setError(null);
        setErrorStatus(null);
      } else {
        setRefreshing(true);
      }

      try {
        const data = await reposApi.getById(repoId);
        const fetched = data?.repository || null;
        if (!fetched) {
          setRepository(null);
          setError("Repository not found.");
          setErrorStatus(404);
        } else {
          setRepository(fetched);
          setError(null);
          setErrorStatus(null);
          if (showSuccessToast) {
            showToast("Repository status refreshed", "success");
          }
        }
      } catch (err) {
        if (!silent) {
          setRepository(null);
          setError(err?.message || "Failed to load repository details.");
          setErrorStatus(err?.status ?? null);
        } else {
          showToast(err?.message || "Failed to refresh repository.", "error");
        }
      } finally {
        if (!silent) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }
    },
    [repoId, navigate, showToast]
  );

  // Immediately clear stale repository state when `repoId` changes before fetching the new one.
  useEffect(() => {
    let cancelled = false;
    setRepository(null);
    setError(null);
    setErrorStatus(null);
    setLoading(true);

    const run = async () => {
      if (!repoId) {
        try {
          const listData = await reposApi.list();
          if (cancelled) return;
          const firstRepo = Array.isArray(listData?.repositories)
            ? listData.repositories[0]
            : null;
          if (firstRepo?.id) {
            navigate(`/repos/${firstRepo.id}`, { replace: true });
            return;
          }
          setError("No connected repositories found. Connect one from your dashboard.");
          setErrorStatus(404);
        } catch (err) {
          if (cancelled) return;
          setError(err?.message || "Failed to load repositories.");
          setErrorStatus(err?.status ?? null);
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }

      try {
        const data = await reposApi.getById(repoId);
        if (cancelled) return;
        const fetched = data?.repository || null;
        if (!fetched) {
          setRepository(null);
          setError("Repository not found.");
          setErrorStatus(404);
        } else {
          setRepository(fetched);
        }
      } catch (err) {
        if (cancelled) return;
        setRepository(null);
        setError(err?.message || "Failed to load repository details.");
        setErrorStatus(err?.status ?? null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [repoId, navigate]);

  const activeRepo =
    repository && (!repoId || repository.id === repoId) ? repository : null;

  const isIndexingActive =
    activeRepo?.status === "PENDING" || activeRepo?.status === "INDEXING";

  useEffect(() => {
    if (!isIndexingActive || !repoId) return undefined;
    const interval = setInterval(() => {
      fetchRepository({ silent: true });
    }, 4000);
    return () => clearInterval(interval);
  }, [isIndexingActive, repoId, fetchRepository]);

  const handleRetryIndex = async () => {
    if (!activeRepo || retryingIndex) return;
    setRetryingIndex(true);
    try {
      await reposApi.indexRepo({
        fullName: activeRepo.fullName,
        branch: activeRepo.defaultBranch,
      });
      showToast(`Re-indexing queued for ${activeRepo.fullName}`, "success");
      await fetchRepository({ silent: true });
    } catch (err) {
      showToast(err?.message || "Failed to queue repository re-indexing.", "error");
    } finally {
      setRetryingIndex(false);
    }
  };

  const statusMeta = activeRepo
    ? STATUS_META[activeRepo.status] || STATUS_META.PENDING
    : null;
  const indexingMeta = activeRepo ? getIndexingPanelMeta(activeRepo) : null;
  const headerTimestamp = activeRepo
    ? activeRepo.lastIndexedAt
      ? `Synced ${formatRelativeTime(activeRepo.lastIndexedAt)}`
      : formatRelativeTime(activeRepo.updatedAt)
      ? `Updated ${formatRelativeTime(activeRepo.updatedAt)}`
      : null
    : null;

  const selectorRepos =
    workspaceRepos.length > 0
      ? workspaceRepos
      : activeRepo
      ? [activeRepo]
      : [];

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (loading ? "Loading..." : "Repository")}
      repoOwner={activeRepo?.owner || ""}
      branch={activeRepo?.defaultBranch || ""}
      workspaceRepos={selectorRepos}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        ...(activeRepo
          ? [{ label: activeRepo.fullName, to: `/repos/${activeRepo.id}`, mono: true }]
          : repoId
          ? [{ label: repoId, mono: true }]
          : []),
        { label: "Overview" },
      ]}
      headerActions={
        activeRepo ? (
          <>
            <span className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
              <Icon name="account_tree" className="text-[15px] text-primary" />
              <span>{activeRepo.defaultBranch}</span>
            </span>

            {headerTimestamp && (
              <span
                title={formatDateTime(activeRepo.lastIndexedAt || activeRepo.updatedAt) || undefined}
                className="hidden sm:inline font-body text-body-sm text-text-secondary"
              >
                {headerTimestamp}
              </span>
            )}

            <StatusBadge variant={statusMeta.badge}>{statusMeta.label}</StatusBadge>

            <Button
              variant="secondary"
              size="xs"
              disabled={refreshing}
              onClick={() => fetchRepository({ silent: true, showSuccessToast: true })}
              title="Refresh repository details"
            >
              <Icon name="refresh" className="text-[15px]" />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          </>
        ) : null
      }
    >
      <div className="max-w-6xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-lg">
        {loading ? (
          <div aria-label="Loading repository workspace" className="flex flex-col gap-lg animate-pulse">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <div className="h-8 w-56 bg-surface-secondary rounded-sm" />
                <div className="h-4 w-44 bg-surface-secondary rounded-sm" />
              </div>
              <div className="h-4 w-64 bg-surface-secondary rounded-sm" />
            </div>

            <Card variant="elevated" className="p-md flex flex-col gap-sm">
              <div className="flex items-center gap-sm">
                <div className="w-8 h-8 rounded bg-surface-secondary" />
                <div className="flex flex-col gap-xs">
                  <div className="h-4 w-40 bg-surface-secondary rounded-sm" />
                  <div className="h-3.5 w-64 bg-surface-secondary rounded-sm" />
                </div>
              </div>
              <div className="w-full h-1.5 bg-surface-secondary rounded-full" />
              <div className="h-3.5 w-48 bg-surface-secondary rounded-sm" />
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-md">
              <Card variant="plain" className="lg:col-span-5 p-md h-64" />
              <Card variant="plain" className="lg:col-span-7 p-md h-64" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
              <Card variant="plain" className="p-md h-24" />
              <Card variant="plain" className="p-md h-24" />
              <Card variant="plain" className="p-md h-24" />
            </div>
          </div>
        ) : error || !activeRepo ? (
          <Card variant="elevated" className="p-2xl flex flex-col items-center text-center gap-md">
            <div className="w-12 h-12 rounded-full bg-error-container border border-error/30 flex items-center justify-center text-error">
              <Icon
                name={errorStatus === 404 ? "folder_off" : "error"}
                className="text-[24px]"
              />
            </div>
            <div className="max-w-md flex flex-col gap-xs">
              <h1 className="font-headline text-headline-md text-on-surface">
                {errorStatus === 404
                  ? "Repository not found"
                  : errorStatus === 401
                  ? "Session expired"
                  : "Unable to load repository"}
              </h1>
              <p className="font-body text-body-md text-text-secondary">
                {error || "This repository could not be found or is inaccessible."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-sm">
              {errorStatus === 401 ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => loginWithGitHub(repoId ? `/repos/${repoId}` : "/dashboard")}
                >
                  <Icon name="login" className="text-[16px]" />
                  <span>Sign in with GitHub</span>
                </Button>
              ) : (
                repoId && (
                  <Button variant="secondary" size="sm" onClick={() => fetchRepository()}>
                    <Icon name="refresh" className="text-[16px]" />
                    <span>Retry</span>
                  </Button>
                )
              )}
              <Button variant={errorStatus === 401 ? "secondary" : "primary"} size="sm" to="/dashboard">
                <Icon name="arrow_back" className="text-[16px]" />
                <span>Back to dashboard</span>
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Repository Overview Header */}
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div>
                <div className="flex items-center gap-sm flex-wrap">
                  <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                    {activeRepo.name}
                  </h1>
                  {typeof activeRepo.isPrivate === "boolean" && (
                    <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary">
                      {activeRepo.isPrivate ? "Private" : "Public"}
                    </span>
                  )}
                </div>
                <p className="font-code text-code-sm text-text-secondary mt-xs">
                  {activeRepo.fullName}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-md font-body text-body-sm text-text-secondary">
                <span className="inline-flex items-center gap-xs">
                  <Icon name="corporate_fare" className="text-[16px] text-primary" />
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.owner}
                  </span>
                </span>
                <span aria-hidden="true" className="text-border">·</span>
                <span className="inline-flex items-center gap-xs">
                  <Icon name="account_tree" className="text-[16px]" />
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.defaultBranch}
                  </span>
                </span>
                {activeRepo.lastCommitSha && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span
                      title={`Commit ${activeRepo.lastCommitSha}`}
                      className="inline-flex items-center gap-xs font-code text-code-sm text-on-surface"
                    >
                      <Icon name="commit" className="text-[16px] text-text-secondary" />
                      {activeRepo.lastCommitSha.slice(0, 7)}
                    </span>
                  </>
                )}
                {headerTimestamp && (
                  <>
                    <span aria-hidden="true" className="text-border">·</span>
                    <span>{headerTimestamp}</span>
                  </>
                )}
              </div>
            </section>

            {/* Indexing Status Panel */}
            <Card as="section" variant="elevated" className="p-md flex flex-col gap-sm">
              <div className="flex items-start justify-between gap-md flex-wrap">
                <div className="flex items-center gap-sm min-w-0">
                  <div
                    className={`w-8 h-8 rounded border flex items-center justify-center shrink-0 ${indexingMeta.iconBox}`}
                  >
                    <Icon name={indexingMeta.icon} className="text-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-title text-title-md text-on-surface">
                      {indexingMeta.title}
                    </h2>
                    <p
                      className={`font-body text-body-sm ${
                        activeRepo.status === "FAILED"
                          ? "text-error"
                          : "text-text-secondary"
                      }`}
                    >
                      {indexingMeta.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-sm shrink-0">
                  {activeRepo.status === "FAILED" && (
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={retryingIndex}
                      onClick={handleRetryIndex}
                    >
                      <Icon name="refresh" className="text-[14px]" />
                      <span>{retryingIndex ? "Queuing..." : "Retry indexing"}</span>
                    </Button>
                  )}
                  <StatusBadge variant={statusMeta.badge}>{statusMeta.label}</StatusBadge>
                </div>
              </div>

              <div className="w-full h-1.5 bg-surface-secondary rounded-full overflow-hidden">
                {activeRepo.status === "READY" ? (
                  <div className="h-full bg-primary rounded-full w-full" />
                ) : activeRepo.status === "FAILED" ? (
                  <div className="h-full bg-error/40 rounded-full w-full" />
                ) : (
                  <div
                    className={`h-full bg-sage rounded-full animate-pulse ${
                      activeRepo.status === "INDEXING" ? "w-2/3" : "w-1/4"
                    }`}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-sm font-body text-body-sm text-text-secondary pt-xs">
                <span className="inline-flex items-center gap-xs">
                  <Icon
                    name={
                      activeRepo.status === "READY"
                        ? "check_circle"
                        : activeRepo.status === "FAILED"
                        ? "error"
                        : "schedule"
                    }
                    className={`text-[15px] ${
                      activeRepo.status === "READY"
                        ? "text-success"
                        : activeRepo.status === "FAILED"
                        ? "text-error"
                        : "text-primary"
                    }`}
                  />
                  <span>
                    Branch{" "}
                    <span className="font-code text-code-sm text-on-surface">
                      {activeRepo.defaultBranch}
                    </span>
                    {activeRepo.lastCommitSha && (
                      <>
                        {" "}
                        · Commit{" "}
                        <span
                          title={activeRepo.lastCommitSha}
                          className="font-code text-code-sm text-on-surface"
                        >
                          {activeRepo.lastCommitSha.slice(0, 7)}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span className="tabular-nums">
                  {activeRepo.lastIndexedAt
                    ? `Last indexed ${formatDateTime(activeRepo.lastIndexedAt)}`
                    : `Updated ${formatDateTime(activeRepo.updatedAt) || "—"}`}
                </span>
              </div>
            </Card>

            {/* File Explorer & Workspace Overview Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-md items-start">
              {/* Static Placeholder Clearly Separated From Live Backend Data */}
              <Card
                as="aside"
                variant="plain"
                className="lg:col-span-5 p-md flex flex-col gap-md"
              >
                <div className="flex items-center justify-between gap-sm pb-sm border-b border-border">
                  <div className="flex items-center gap-xs">
                    <Icon name="folder" className="text-[16px] text-on-surface" />
                    <h2 className="font-label text-label-lg text-on-surface">
                      File explorer
                    </h2>
                  </div>
                  <span className="font-label text-label-md text-text-secondary tabular-nums">
                    {activeRepo.fileCount} files indexed
                  </span>
                </div>

                <div className="p-md rounded bg-background border border-dashed border-border flex flex-col gap-sm">
                  <div className="flex items-center justify-between gap-xs">
                    <span className="font-label text-label-sm uppercase text-text-secondary">
                      INDEXED FILES PREVIEW
                    </span>
                    <span className="px-xs py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-sm text-text-secondary">
                      Deferred
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-text-secondary">
                    No repository file-tree endpoint is available yet.{" "}
                    <span className="font-code text-code-sm text-on-surface">
                      {activeRepo.fullName}
                    </span>{" "}
                    has{" "}
                    <span className="font-label text-on-surface tabular-nums">
                      {activeRepo.fileCount}
                    </span>{" "}
                    indexed files across{" "}
                    <span className="font-label text-on-surface tabular-nums">
                      {activeRepo.chunkCount}
                    </span>{" "}
                    chunks.
                  </p>
                  <div className="pt-xs">
                    <Button
                      to={`/repos/${activeRepo.id}/files`}
                      variant="secondary"
                      size="xs"
                    >
                      <Icon name="folder_open" className="text-[14px]" />
                      <span>Indexed files section</span>
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Workspace Sections & Available Backend Metadata */}
              <Card
                as="article"
                variant="plain"
                className="lg:col-span-7 p-md md:p-lg flex flex-col gap-md"
              >
                <div className="flex items-center justify-between pb-sm border-b border-border">
                  <div className="flex items-center gap-xs">
                    <Icon name="auto_awesome" className="text-[16px] text-primary" />
                    <span className="font-label text-label-lg text-on-surface">
                      Workspace sections
                    </span>
                  </div>
                  <span className="font-code text-code-sm text-text-secondary">
                    {activeRepo.id}
                  </span>
                </div>

                <div className="flex flex-col gap-sm">
                  <h2 className="font-headline text-headline-md text-on-surface">
                    {activeRepo.fullName}
                  </h2>
                  <p className="font-body text-body-md text-text-secondary">
                    Repository overview is connected to live workspace metadata. Dedicated Wiki, Ask Repository, Indexed Files, and Index History views preserve this repository route for upcoming phases.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm pt-xs border-t border-border">
                  <div className="p-sm rounded bg-background border border-border flex flex-col gap-xs">
                    <span className="font-label text-label-sm uppercase text-text-secondary">
                      WIKI PAGES AVAILABLE
                    </span>
                    <span className="font-title text-title-md text-on-surface tabular-nums">
                      {Array.isArray(activeRepo.wikiPages)
                        ? `${activeRepo.wikiPages.length} ${
                            activeRepo.wikiPages.length === 1 ? "page" : "pages"
                          }`
                        : "0 pages"}
                    </span>
                    <Button
                      to={`/repos/${activeRepo.id}/wiki`}
                      variant="secondary"
                      size="xs"
                      className="self-start mt-xs"
                    >
                      <Icon name="auto_stories" className="text-[14px]" />
                      <span>Open Wiki</span>
                    </Button>
                  </div>

                  <div className="p-sm rounded bg-background border border-border flex flex-col gap-xs">
                    <span className="font-label text-label-sm uppercase text-text-secondary">
                      CHAT SESSIONS
                    </span>
                    <span className="font-title text-title-md text-on-surface tabular-nums">
                      {Array.isArray(activeRepo.chatSessions)
                        ? `${activeRepo.chatSessions.length} ${
                            activeRepo.chatSessions.length === 1 ? "session" : "sessions"
                          }`
                        : "0 sessions"}
                    </span>
                    <Button
                      to={`/repos/${activeRepo.id}/ask`}
                      variant="secondary"
                      size="xs"
                      className="self-start mt-xs"
                    >
                      <Icon name="chat_bubble_outline" className="text-[14px]" />
                      <span>Ask Repository</span>
                    </Button>
                  </div>
                </div>
              </Card>
            </section>

            {/* Repository Metadata Summary Cards */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-md">
              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  REPOSITORY IDENTITY
                </span>
                <p className="font-title text-title-md text-on-surface truncate">
                  {activeRepo.fullName}
                </p>
                <p className="font-body text-body-sm text-text-secondary">
                  {activeRepo.isPrivate ? "Private" : "Public"} · Branch{" "}
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.defaultBranch}
                  </span>
                </p>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  INDEXING METRICS
                </span>
                <p className="font-title text-title-md text-on-surface tabular-nums">
                  {activeRepo.fileCount} files · {activeRepo.chunkCount} chunks
                </p>
                <p className="font-body text-body-sm text-text-secondary truncate">
                  {activeRepo.lastCommitSha ? (
                    <>
                      Last commit{" "}
                      <span
                        title={activeRepo.lastCommitSha}
                        className="font-code text-code-sm text-on-surface"
                      >
                        {activeRepo.lastCommitSha.slice(0, 7)}
                      </span>
                    </>
                  ) : (
                    "No commit SHA recorded yet"
                  )}
                </p>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  INDEXING TIMELINE
                </span>
                <p className="font-title text-title-md text-on-surface">
                  {activeRepo.lastIndexedAt
                    ? formatRelativeTime(activeRepo.lastIndexedAt)
                    : "Not indexed yet"}
                </p>
                <p className="font-body text-body-sm text-text-secondary">
                  {activeRepo.lastIndexedAt
                    ? formatDateTime(activeRepo.lastIndexedAt)
                    : `Updated ${formatDateTime(activeRepo.updatedAt) || "—"}`}
                </p>
              </Card>
            </section>
          </>
        )}
      </div>

      <Toast
        message={toast.message}
        variant={toast.variant}
        onDismiss={() => setToast({ message: "", variant: "success" })}
      />
    </AppShell>
  );
}
