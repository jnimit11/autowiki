import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { formatDateTime, formatRelativeTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, SearchInput, StatusBadge, Toast } from "../components/ui";

const STATUS_BADGE_MAP = {
  READY: { variant: "success", label: "Synced" },
  INDEXING: { variant: "indexing", label: "Indexing" },
  PENDING: { variant: "neutral", label: "Queued" },
  FAILED: { variant: "error", label: "Failed" },
};

export function IndexedFilesPage() {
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

  // Non-blocking fetch for AppShell workspace selector dropdown.
  useEffect(() => {
    let cancelled = false;
    reposApi
      .list()
      .then((data) => {
        if (!cancelled && Array.isArray(data?.repositories)) {
          setWorkspaceRepos(data.repositories);
        }
      })
      .catch(() => {});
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
            navigate(`/repos/${firstRepo.id}/files`, { replace: true });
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
            showToast("Repository indexing status refreshed", "success");
          }
        }
      } catch (err) {
        if (!silent) {
          setRepository(null);
          setError(err?.message || "Failed to load repository.");
          setErrorStatus(err?.status ?? null);
        } else {
          showToast(err?.message || "Failed to refresh repository status.", "error");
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

  // Immediately clear stale repository data when `repoId` changes.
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
            navigate(`/repos/${firstRepo.id}/files`, { replace: true });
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
        setError(err?.message || "Failed to load repository.");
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

  const selectorRepos =
    workspaceRepos.length > 0
      ? workspaceRepos
      : activeRepo
      ? [activeRepo]
      : [];

  const statusMeta = activeRepo
    ? STATUS_BADGE_MAP[activeRepo.status] || STATUS_BADGE_MAP.PENDING
    : null;

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (loading ? "Loading..." : "Indexed Files")}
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
        { label: "Indexed Files" },
      ]}
      headerActions={
        activeRepo ? (
          <>
            <span className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
              <Icon name="account_tree" className="text-[15px] text-primary" />
              <span>{activeRepo.defaultBranch}</span>
            </span>
            {statusMeta && (
              <StatusBadge variant={statusMeta.variant}>{statusMeta.label}</StatusBadge>
            )}
            <Button
              variant="secondary"
              size="xs"
              disabled={refreshing}
              onClick={() => fetchRepository({ silent: true, showSuccessToast: true })}
              title="Refresh indexing metrics"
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
          <div aria-label="Loading indexed files" className="flex flex-col gap-lg animate-pulse">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <div className="h-8 w-48 bg-surface-secondary rounded-sm" />
                <div className="h-4 w-72 bg-surface-secondary rounded-sm" />
              </div>
              <div className="h-4 w-36 bg-surface-secondary rounded-sm" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
              <Card variant="plain" className="p-md h-24" />
              <Card variant="plain" className="p-md h-24" />
              <Card variant="plain" className="p-md h-24" />
            </div>

            <Card variant="plain" className="p-md h-16" />
            <Card variant="elevated" className="p-xl h-56" />
          </div>
        ) : error || !activeRepo ? (
          <Card
            variant="elevated"
            className="p-2xl flex flex-col items-center text-center gap-md"
          >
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
                  onClick={() =>
                    loginWithGitHub(repoId ? `/repos/${repoId}/files` : "/dashboard")
                  }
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
              <Button
                variant={errorStatus === 401 ? "secondary" : "primary"}
                size="sm"
                to="/dashboard"
              >
                <Icon name="arrow_back" className="text-[16px]" />
                <span>Back to dashboard</span>
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Page Header */}
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div>
                <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                  Indexed Files
                </h1>
                <p className="font-body text-body-md text-text-secondary mt-xs">
                  Repository indexing coverage for{" "}
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.fullName}
                  </span>
                  .
                </p>
              </div>
              <span className="font-body text-body-sm text-text-secondary tabular-nums">
                {activeRepo.fileCount} files indexed · {activeRepo.chunkCount} chunks
              </span>
            </section>

            {/* Real Repository Indexing Summary Strip */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-md">
              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  INDEXED INVENTORY
                </span>
                <p className="font-title text-title-md text-on-surface tabular-nums">
                  {activeRepo.fileCount} {activeRepo.fileCount === 1 ? "file" : "files"}
                </p>
                <p className="font-body text-body-sm text-text-secondary tabular-nums">
                  {activeRepo.chunkCount} vector chunks stored
                </p>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  BRANCH &amp; COMMIT
                </span>
                <p className="font-code text-code-md text-on-surface truncate">
                  {activeRepo.defaultBranch}
                </p>
                <p className="font-body text-body-sm text-text-secondary truncate">
                  {activeRepo.lastCommitSha ? (
                    <>
                      Commit{" "}
                      <span
                        title={activeRepo.lastCommitSha}
                        className="font-code text-code-sm text-on-surface"
                      >
                        {activeRepo.lastCommitSha.slice(0, 7)}
                      </span>
                    </>
                  ) : (
                    "No commit SHA recorded"
                  )}
                </p>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  LAST INDEXED
                </span>
                <p className="font-title text-title-md text-on-surface">
                  {activeRepo.lastIndexedAt
                    ? formatRelativeTime(activeRepo.lastIndexedAt)
                    : activeRepo.status === "FAILED"
                    ? "Failed"
                    : isIndexingActive
                    ? "In progress"
                    : "Not indexed"}
                </p>
                <p className="font-body text-body-sm text-text-secondary">
                  {activeRepo.lastIndexedAt
                    ? formatDateTime(activeRepo.lastIndexedAt)
                    : `Updated ${formatDateTime(activeRepo.updatedAt) || "—"}`}
                </p>
              </Card>
            </section>

            {/* Search & Filters (Preserved Stitch Layout, Disabled Until Backend API Exists) */}
            <Card
              as="section"
              aria-label="File filters unavailable"
              variant="plain"
              className="p-md flex flex-col gap-sm"
            >
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-md">
                <SearchInput
                  value=""
                  disabled
                  onChange={() => {}}
                  placeholder="File search unavailable (requires backend indexed-files API)"
                  ariaLabel="File search unavailable"
                  surface="background"
                  className="flex-1"
                />

                <div className="flex flex-wrap items-center gap-sm">
                  <select
                    aria-label="Filter by file type (unavailable)"
                    disabled
                    value="all"
                    onChange={() => {}}
                    title="Unavailable: backend does not expose per-file records yet."
                    className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-text-secondary opacity-60 cursor-not-allowed"
                  >
                    <option value="all">All types</option>
                  </select>

                  <select
                    aria-label="Filter by directory (unavailable)"
                    disabled
                    value="all"
                    onChange={() => {}}
                    title="Unavailable: backend does not expose per-file records yet."
                    className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-text-secondary opacity-60 cursor-not-allowed"
                  >
                    <option value="all">All directories</option>
                  </select>
                </div>
              </div>
              <p className="font-body text-body-sm text-text-secondary">
                Per-file search and filters are disabled because the backend API currently exposes aggregate repository counts only.
              </p>
            </Card>

            {/* Stitch Table Shell with Honest State Notice */}
            <Card
              as="section"
              aria-label="Indexed files status"
              variant="elevated"
              className="overflow-hidden"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-secondary/60 font-label text-label-sm uppercase text-text-secondary">
                      <th className="px-md py-sm">File path</th>
                      <th className="px-md py-sm">Directory</th>
                      <th className="px-md py-sm">Extension</th>
                      <th className="px-md py-sm">Chunks</th>
                      <th className="px-md py-sm">Status</th>
                      <th className="px-md py-sm">Last indexed</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={6} className="px-lg py-2xl">
                        <div className="max-w-lg mx-auto flex flex-col items-center text-center gap-md">
                          <div
                            className={`w-12 h-12 rounded-full border flex items-center justify-center ${
                              activeRepo.status === "FAILED"
                                ? "bg-error-container border-error/30 text-error"
                                : "bg-surface-secondary border-border text-primary"
                            }`}
                          >
                            <Icon
                              name={
                                activeRepo.status === "FAILED"
                                  ? "error"
                                  : isIndexingActive
                                  ? "sync"
                                  : activeRepo.fileCount === 0
                                  ? "folder_open"
                                  : "inventory_2"
                              }
                              className="text-[24px]"
                            />
                          </div>

                          <div className="flex flex-col gap-xs">
                            <span className="font-label text-label-sm uppercase text-text-secondary">
                              {activeRepo.status === "FAILED"
                                ? "INDEXING FAILED"
                                : isIndexingActive
                                ? "INDEXING IN PROGRESS"
                                : activeRepo.fileCount === 0
                                ? "NO INDEXED FILES"
                                : "PER-FILE LISTING UNAVAILABLE"}
                            </span>

                            <h2 className="font-headline text-headline-md text-on-surface">
                              {activeRepo.status === "FAILED"
                                ? "Repository indexing failed"
                                : isIndexingActive
                                ? `Indexing ${activeRepo.name}...`
                                : activeRepo.fileCount === 0
                                ? "No files were indexed for this repository"
                                : `${activeRepo.fileCount} files indexed into vector search`}
                            </h2>

                            <p className="font-body text-body-md text-text-secondary text-pretty">
                              {activeRepo.status === "FAILED" ? (
                                activeRepo.errorMessage ||
                                `Indexing encountered an error on branch ${activeRepo.defaultBranch}.`
                              ) : isIndexingActive ? (
                                `Scanning files and embedding chunks on branch ${activeRepo.defaultBranch}. This view checks for updates automatically.`
                              ) : activeRepo.fileCount === 0 ? (
                                `Indexing completed on ${activeRepo.defaultBranch} with 0 matching files.`
                              ) : (
                                <>
                                  AutoWiki stored{" "}
                                  <span className="font-label text-on-surface tabular-nums">
                                    {activeRepo.chunkCount}
                                  </span>{" "}
                                  searchable chunks across{" "}
                                  <span className="font-label text-on-surface tabular-nums">
                                    {activeRepo.fileCount}
                                  </span>{" "}
                                  files in vector search, but the backend API does not currently expose an endpoint or database table to list individual file paths, extensions, or chunk counts per file.
                                </>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-sm">
                            {activeRepo.status === "FAILED" && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={retryingIndex}
                                onClick={handleRetryIndex}
                              >
                                <Icon name="refresh" className="text-[16px]" />
                                <span>
                                  {retryingIndex ? "Queuing..." : "Retry indexing"}
                                </span>
                              </Button>
                            )}
                            {activeRepo.status === "READY" && activeRepo.fileCount > 0 && (
                              <Button
                                to={`/repos/${activeRepo.id}/ask`}
                                variant="primary"
                                size="sm"
                              >
                                <Icon name="chat_bubble_outline" className="text-[16px]" />
                                <span>Ask Repository</span>
                              </Button>
                            )}
                            <Button
                              to={`/repos/${activeRepo.id}`}
                              variant="secondary"
                              size="sm"
                            >
                              <Icon name="dashboard" className="text-[16px]" />
                              <span>Repository overview</span>
                            </Button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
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
