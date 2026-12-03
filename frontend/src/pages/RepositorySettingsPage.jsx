import { useState } from "react";
import { useParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRepositoryDetail } from "../hooks/useRepositoryDetail";
import { formatDateTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, StatusBadge, Toast } from "../components/ui";

const STATUS_BADGE_MAP = {
  READY: { variant: "success", label: "Synced" },
  INDEXING: { variant: "indexing", label: "Indexing" },
  PENDING: { variant: "neutral", label: "Queued" },
  FAILED: { variant: "error", label: "Failed" },
};

export function RepositorySettingsPage() {
  const { repoId } = useParams();
  const { loginWithGitHub } = useAuth();
  const [rebuilding, setRebuilding] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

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
  } = useRepositoryDetail(repoId, "settings");

  const handleRebuildIndex = async () => {
    if (!activeRepo || rebuilding || isIndexingActive) return;
    setRebuilding(true);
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
      setRebuilding(false);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText("/api/webhooks/github");
      setCopiedWebhook(true);
      showToast("Webhook path copied to clipboard", "success");
      setTimeout(() => setCopiedWebhook(false), 1500);
    } catch {
      showToast("Unable to access clipboard in this browser.", "error");
    }
  };

  const statusMeta = activeRepo
    ? STATUS_BADGE_MAP[activeRepo.status] || STATUS_BADGE_MAP.PENDING
    : null;

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (loading ? "Loading..." : "Repository Settings")}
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
        { label: "Repository Settings" },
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
                  successMessage: "Repository details refreshed",
                })
              }
              title="Refresh repository details"
            >
              <Icon name="refresh" className="text-[15px]" />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          </>
        ) : null
      }
    >
      <div className="max-w-4xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-lg">
        {loading ? (
          <div aria-label="Loading repository settings" className="flex flex-col gap-lg animate-pulse">
            <div className="pb-md border-b border-border flex flex-col md:flex-row md:items-end justify-between gap-md">
              <div className="flex flex-col gap-xs">
                <div className="h-8 w-56 bg-surface-secondary rounded-sm" />
                <div className="h-4 w-72 bg-surface-secondary rounded-sm" />
              </div>
              <div className="h-9 w-28 bg-surface-secondary rounded" />
            </div>
            <Card variant="elevated" className="p-lg h-48" />
            <Card variant="plain" className="p-lg h-32" />
            <Card variant="plain" className="p-lg h-32" />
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
                  : "Unable to load repository settings"}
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
                    loginWithGitHub(repoId ? `/repos/${repoId}/settings` : "/dashboard")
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
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-md border-b border-border">
              <div>
                <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                  Repository Settings
                </h1>
                <p className="font-body text-body-md text-text-secondary mt-xs">
                  Connected repository metadata and supported indexing controls for{" "}
                  <span className="font-code text-code-sm text-on-surface">
                    {activeRepo.fullName}
                  </span>
                  .
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled
                title="Saving repository settings is not supported by the backend API."
                className="self-start md:self-auto"
              >
                Save changes (Unavailable)
              </Button>
            </section>

            {/* Identity & Read-only Branch Configuration */}
            <Card
              as="section"
              aria-labelledby="branch-heading"
              variant="elevated"
              className="p-lg flex flex-col gap-md"
            >
              <div className="pb-sm border-b border-border flex items-center justify-between gap-md flex-wrap">
                <div>
                  <h2 id="branch-heading" className="font-title text-title-md text-on-surface">
                    Repository &amp; branch
                  </h2>
                  <p className="font-body text-body-sm text-text-secondary">
                    Connected GitHub repository identity and latest indexed state.
                  </p>
                </div>
                <div className="flex items-center gap-xs shrink-0">
                  {typeof activeRepo.isPrivate === "boolean" && (
                    <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary">
                      {activeRepo.isPrivate ? "Private" : "Public"}
                    </span>
                  )}
                  <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary">
                    Read-only
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-md text-on-surface">
                    GitHub repository
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={activeRepo.fullName}
                    className="bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-text-secondary cursor-default"
                  />
                </label>

                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-md text-on-surface">
                    Tracked branch (read-only)
                  </span>
                  <select
                    disabled
                    value={activeRepo.defaultBranch}
                    onChange={() => {}}
                    title="Changing the tracked branch is not supported by the backend API."
                    className="bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-text-secondary opacity-75 cursor-not-allowed"
                  >
                    <option value={activeRepo.defaultBranch}>
                      {activeRepo.defaultBranch}
                    </option>
                  </select>
                  <span className="font-body text-body-sm text-text-secondary">
                    Branch updates are not supported via API.
                  </span>
                </label>
              </div>

              {/* Latest Indexing Metadata Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-sm pt-sm border-t border-border font-body text-body-sm">
                <div>
                  <span className="font-label text-label-sm uppercase text-text-secondary block">
                    INDEXING STATUS
                  </span>
                  <span className="font-label text-label-md text-on-surface">
                    {statusMeta.label} ({activeRepo.status})
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm uppercase text-text-secondary block">
                    INDEXED INVENTORY
                  </span>
                  <span className="text-on-surface tabular-nums">
                    {activeRepo.fileCount} files · {activeRepo.chunkCount} chunks
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm uppercase text-text-secondary block">
                    LAST COMMIT / SYNC
                  </span>
                  <span
                    title={activeRepo.lastCommitSha || undefined}
                    className="font-code text-code-sm text-on-surface block truncate"
                  >
                    {activeRepo.lastCommitSha
                      ? activeRepo.lastCommitSha.slice(0, 7)
                      : "—"}
                    {activeRepo.lastIndexedAt
                      ? ` · ${formatDateTime(activeRepo.lastIndexedAt)}`
                      : ""}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-sm border-t border-border gap-md">
                <div>
                  <p className="font-label text-label-md text-on-surface">
                    Automatic re-index schedule / toggle
                  </p>
                  <p className="font-body text-body-sm text-text-secondary">
                    Per-repository sync scheduling and toggles are not supported by the backend API.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked="false"
                  aria-disabled="true"
                  disabled
                  title="Per-repository auto-sync settings are not supported by the backend API."
                  className="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent bg-border opacity-60 cursor-not-allowed"
                >
                  <span className="pointer-events-none inline-block h-5 w-5 rounded-full bg-surface shadow-sm translate-x-0" />
                </button>
              </div>
            </Card>

            {/* Indexing Scope (Unsupported) */}
            <Card
              as="section"
              aria-labelledby="scope-heading"
              variant="plain"
              className="p-lg flex flex-col gap-md"
            >
              <div className="pb-sm border-b border-border flex items-center justify-between gap-md">
                <div>
                  <h2 id="scope-heading" className="font-title text-title-md text-on-surface">
                    Indexing scope &amp; exclusions
                  </h2>
                  <p className="font-body text-body-sm text-text-secondary">
                    Custom exclusion rules are not configurable per repository; the backend scanner applies fixed ignore rules.
                  </p>
                </div>
                <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary shrink-0">
                  Unavailable
                </span>
              </div>

              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-md text-text-secondary">
                  Ignored glob patterns (unsupported)
                </span>
                <textarea
                  rows={2}
                  disabled
                  value=""
                  onChange={() => {}}
                  placeholder="Custom exclusion rules are not supported by the backend API."
                  className="bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-text-secondary opacity-70 cursor-not-allowed resize-none"
                />
              </label>
            </Card>

            {/* GitHub Webhook */}
            <Card
              as="section"
              aria-labelledby="webhook-heading"
              variant="plain"
              className="p-lg flex flex-col gap-md"
            >
              <div className="pb-sm border-b border-border flex items-center justify-between gap-md flex-wrap">
                <div>
                  <h2 id="webhook-heading" className="font-title text-title-md text-on-surface">
                    GitHub webhook
                  </h2>
                  <p className="font-body text-body-sm text-text-secondary">
                    Backend push webhook endpoint for branch{" "}
                    <span className="font-code text-code-sm text-on-surface">
                      {activeRepo.defaultBranch}
                    </span>{" "}
                    (requires{" "}
                    <span className="font-code text-code-sm">GITHUB_WEBHOOK_SECRET</span> on the server).
                  </p>
                </div>
                <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary shrink-0">
                  Server-configured
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-sm">
                <input
                  type="text"
                  readOnly
                  value="/api/webhooks/github"
                  aria-label="Webhook path"
                  className="flex-1 bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-on-surface"
                />
                <Button
                  variant="secondary"
                  size="md"
                  onClick={handleCopyWebhook}
                  className="shrink-0"
                >
                  <Icon name="content_copy" className="text-[15px] text-text-secondary" />
                  <span>{copiedWebhook ? "Copied" : "Copy path"}</span>
                </Button>
              </div>
            </Card>

            {/* Danger Zone & Supported Re-index Action */}
            <Card
              as="section"
              aria-labelledby="danger-heading"
              variant="danger"
              className="p-lg flex flex-col gap-md"
            >
              <div className="pb-sm border-b border-border">
                <h2 id="danger-heading" className="font-title text-title-md text-on-surface">
                  Index maintenance &amp; danger zone
                </h2>
                <p className="font-body text-body-sm text-text-secondary">
                  Queue a full repository re-index, or review unsupported destructive actions.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
                <div>
                  <p className="font-label text-label-md text-on-surface">Rebuild full index</p>
                  <p className="font-body text-body-sm text-text-secondary">
                    Queues asynchronous re-scanning, chunking ({activeRepo.fileCount} files currently), and wiki regeneration on{" "}
                    <span className="font-code text-code-sm text-on-surface">
                      {activeRepo.defaultBranch}
                    </span>
                    .
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={rebuilding || isIndexingActive}
                  onClick={handleRebuildIndex}
                  className="shrink-0"
                >
                  <Icon name="refresh" className="text-[15px]" />
                  <span>
                    {rebuilding
                      ? "Queuing..."
                      : isIndexingActive
                      ? "Indexing..."
                      : "Rebuild index"}
                  </span>
                </Button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md pt-md border-t border-border">
                <div>
                  <p className="font-label text-label-md text-on-surface">
                    Disconnect repository &amp; delete namespace
                  </p>
                  <p className="font-body text-body-sm text-text-secondary">
                    Disconnecting a repository or deleting its Pinecone namespace is not supported by the current backend API.
                  </p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled
                  title="Disconnecting repositories is not supported by the backend API."
                  className="shrink-0"
                >
                  Disconnect (Unavailable)
                </Button>
              </div>
            </Card>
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
