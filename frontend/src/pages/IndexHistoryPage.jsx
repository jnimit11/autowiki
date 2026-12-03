import { useState } from "react";
import { useParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRepositoryDetail } from "../hooks/useRepositoryDetail";
import { formatDateTime, formatRelativeTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, StatusBadge, Toast } from "../components/ui";

const STATUS_BADGE_MAP = {
  READY: { variant: "success", label: "Synced" },
  INDEXING: { variant: "indexing", label: "Indexing" },
  PENDING: { variant: "neutral", label: "Queued" },
  FAILED: { variant: "error", label: "Failed" },
};

export function IndexHistoryPage() {
  const { repoId } = useParams();
  const { loginWithGitHub } = useAuth();
  const [syncing, setSyncing] = useState(false);

  const {
    activeRepo,
    selectorRepos,
    loading,
    refreshing,
    error,
    errorStatus,
    isIndexingActive,
    toast,
    showToast,
    dismissToast,
    fetchRepository,
  } = useRepositoryDetail(repoId, "history");

  const handleSyncNow = async () => {
    if (!activeRepo || syncing || isIndexingActive) return;
    setSyncing(true);
    try {
      await reposApi.indexRepo({
        fullName: activeRepo.fullName,
        branch: activeRepo.defaultBranch,
      });
      showToast(`Indexing queued for ${activeRepo.fullName}`, "success");
      await fetchRepository({ silent: true });
    } catch (err) {
      showToast(err?.message || "Failed to queue repository indexing.", "error");
    } finally {
      setSyncing(false);
    }
  };

  const statusMeta = activeRepo
    ? STATUS_BADGE_MAP[activeRepo.status] || STATUS_BADGE_MAP.PENDING
    : null;

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (loading ? "Loading..." : "Index History")}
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
        { label: "Index History" },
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
              onClick={() =>
                fetchRepository({
                  silent: true,
                  successMessage: "Indexing status refreshed",
                })
              }
              title="Refresh latest indexing state"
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
          <div aria-label="Loading index history" className="flex flex-col gap-lg animate-pulse">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <div className="h-8 w-48 bg-surface-secondary rounded-sm" />
                <div className="h-4 w-72 bg-surface-secondary rounded-sm" />
              </div>
              <div className="h-9 w-28 bg-surface-secondary rounded" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
              {[1, 2, 3, 4].map((item) => (
                <Card key={item} variant="plain" className="p-md h-24" />
              ))}
            </div>

            <Card variant="elevated" className="p-xl h-48" />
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
                  : "Unable to load index history"}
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
                    loginWithGitHub(repoId ? `/repos/${repoId}/history` : "/dashboard")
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
                  Index History
                </h1>
                <p className="font-body text-body-md text-text-secondary mt-xs">
                  Latest indexing state and synchronization details for{" "}
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.fullName}
                  </span>
                  .
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={syncing || isIndexingActive}
                onClick={handleSyncNow}
                className="self-start md:self-auto"
              >
                <Icon name="sync" className="text-[16px]" />
                <span>
                  {syncing
                    ? "Queuing..."
                    : isIndexingActive
                    ? "Indexing..."
                    : "Sync now"}
                </span>
              </Button>
            </section>

            {/* Real Latest Snapshot Metrics */}
            <section
              aria-label="Latest indexing metrics"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md"
            >
              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  CURRENT STATUS
                </span>
                <span className="font-headline text-headline-md text-on-surface">
                  {statusMeta.label}
                </span>
                <span className="font-code text-code-sm text-text-secondary">
                  {activeRepo.status}
                </span>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  FILES &amp; CHUNKS
                </span>
                <span className="font-headline text-headline-md text-primary tabular-nums">
                  {activeRepo.fileCount} files
                </span>
                <span className="font-body text-body-sm text-text-secondary tabular-nums">
                  {activeRepo.chunkCount} chunks indexed
                </span>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  TRACKED BRANCH
                </span>
                <span className="font-code text-code-md text-on-surface truncate">
                  {activeRepo.defaultBranch}
                </span>
                <span className="font-body text-body-sm text-text-secondary truncate">
                  {activeRepo.lastCommitSha
                    ? `Commit ${activeRepo.lastCommitSha.slice(0, 7)}`
                    : "No commit SHA recorded"}
                </span>
              </Card>

              <Card variant="plain" className="p-md flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  LAST INDEXED
                </span>
                <span className="font-headline text-headline-md text-on-surface">
                  {activeRepo.lastIndexedAt
                    ? formatRelativeTime(activeRepo.lastIndexedAt)
                    : "Not indexed"}
                </span>
                <span className="font-body text-body-sm text-text-secondary">
                  {activeRepo.lastIndexedAt
                    ? formatDateTime(activeRepo.lastIndexedAt)
                    : `Updated ${formatDateTime(activeRepo.updatedAt) || "—"}`}
                </span>
              </Card>
            </section>

            {/* Disabled Historical Filter Controls (No Run History Backend API) */}
            <Card
              as="section"
              aria-label="History filters unavailable"
              variant="plain"
              className="p-md flex flex-wrap items-center justify-between gap-md"
            >
              <div className="flex flex-wrap items-center gap-sm">
                <select
                  aria-label="Filter by status (unavailable)"
                  disabled
                  value="all"
                  onChange={() => {}}
                  className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-text-secondary opacity-60 cursor-not-allowed"
                >
                  <option value="all">All statuses (unavailable)</option>
                </select>
                <select
                  aria-label="Filter by date range (unavailable)"
                  disabled
                  value="all"
                  onChange={() => {}}
                  className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-text-secondary opacity-60 cursor-not-allowed"
                >
                  <option value="all">All dates (unavailable)</option>
                </select>
              </div>

              <div className="flex items-center gap-xs font-body text-body-sm text-text-secondary">
                <Icon name="info" className="text-[16px] text-primary shrink-0" />
                <span>
                  Historical run logs and filters are unavailable; backend stores latest repository state only.
                </span>
              </div>
            </Card>

            {/* Latest Snapshot Table (Honest single current-state row) */}
            <Card
              as="section"
              aria-label="Latest indexing snapshot"
              variant="elevated"
              className="overflow-hidden"
            >
              <div className="px-md py-sm border-b border-border flex flex-wrap items-center justify-between gap-sm bg-surface-secondary/30">
                <span className="font-label text-label-md text-on-surface">
                  Latest indexing state
                </span>
                <span className="font-body text-body-sm text-text-secondary">
                  Historical run records are not stored by the backend
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-secondary/60 font-label text-label-sm uppercase text-text-secondary">
                      <th className="px-md py-sm">Record</th>
                      <th className="px-md py-sm">Branch</th>
                      <th className="px-md py-sm">Commit SHA</th>
                      <th className="px-md py-sm">Indexed at</th>
                      <th className="px-md py-sm">Files / Chunks</th>
                      <th className="px-md py-sm">Status</th>
                      <th className="px-md py-sm text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-body text-body-sm">
                    <tr
                      className={
                        activeRepo.status === "FAILED"
                          ? "bg-error-container/25"
                          : undefined
                      }
                    >
                      <td className="px-md py-sm font-label text-label-md text-on-surface">
                        Latest snapshot
                      </td>
                      <td className="px-md py-sm font-code text-code-sm text-text-secondary">
                        {activeRepo.defaultBranch}
                      </td>
                      <td
                        title={activeRepo.lastCommitSha || undefined}
                        className="px-md py-sm font-code text-code-sm text-on-surface"
                      >
                        {activeRepo.lastCommitSha
                          ? activeRepo.lastCommitSha.slice(0, 7)
                          : "—"}
                      </td>
                      <td className="px-md py-sm text-text-secondary whitespace-nowrap">
                        {activeRepo.lastIndexedAt
                          ? formatDateTime(activeRepo.lastIndexedAt)
                          : "Not indexed yet"}
                      </td>
                      <td className="px-md py-sm tabular-nums text-on-surface whitespace-nowrap">
                        {activeRepo.fileCount} files · {activeRepo.chunkCount} chunks
                      </td>
                      <td className="px-md py-sm">
                        <StatusBadge variant={statusMeta.variant}>
                          {statusMeta.label}
                        </StatusBadge>
                      </td>
                      <td className="px-md py-sm text-right whitespace-nowrap">
                        <Button
                          variant={activeRepo.status === "FAILED" ? "primary" : "secondary"}
                          size="xs"
                          disabled={syncing || isIndexingActive}
                          onClick={handleSyncNow}
                        >
                          <Icon name="refresh" className="text-[14px]" />
                          <span>
                            {activeRepo.status === "FAILED" ? "Retry" : "Re-index"}
                          </span>
                        </Button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Latest Failure Details or Empty Snapshot Notice */}
            {activeRepo.status === "FAILED" || activeRepo.errorMessage ? (
              <Card
                as="section"
                aria-label="Latest indexing error"
                variant="danger"
                className="p-lg flex flex-col gap-sm"
              >
                <div className="flex items-center justify-between gap-md flex-wrap">
                  <div className="flex items-center gap-xs text-error">
                    <Icon name="error" className="text-[18px]" />
                    <h2 className="font-title text-title-md">Latest indexing error</h2>
                  </div>
                  <span className="font-body text-body-sm text-text-secondary">
                    Updated {formatDateTime(activeRepo.updatedAt) || "—"}
                  </span>
                </div>
                <pre className="bg-surface border border-border rounded p-md font-code text-code-sm text-on-surface overflow-x-auto whitespace-pre-wrap break-words">
                  {activeRepo.errorMessage || "Indexing failed without a stored error message."}
                </pre>
              </Card>
            ) : !activeRepo.lastIndexedAt ? (
              <Card
                as="section"
                aria-label="No completed indexing run"
                variant="plain"
                className="p-lg flex flex-col gap-xs"
              >
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  SYNCHRONIZATION STATUS
                </span>
                <p className="font-body text-body-md text-on-surface">
                  {isIndexingActive
                    ? `Indexing is currently ${activeRepo.status.toLowerCase()} on branch ${activeRepo.defaultBranch}. This page updates automatically.`
                    : "No indexing run has completed for this repository yet. Click Sync now to queue indexing."}
                </p>
              </Card>
            ) : null}

            {/* Disabled Pagination Footer */}
            <div className="flex items-center justify-between gap-md text-body-sm text-text-secondary">
              <span>Showing latest repository snapshot (1 of 1)</span>
              <div className="flex items-center gap-xs">
                <Button variant="secondary" size="xs" disabled>
                  Previous
                </Button>
                <Button variant="secondary" size="xs" disabled>
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <Toast
        message={toast.message}
        variant={toast.variant}
        onDismiss={dismissToast}
      />
    </AppShell>
  );
}
