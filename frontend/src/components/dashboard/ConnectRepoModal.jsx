import { useCallback, useEffect, useMemo, useState } from "react";
import { githubApi, reposApi } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Button, Icon, Modal, SearchInput, StatusBadge } from "../ui";

export function ConnectRepoModal({
  open,
  onClose,
  connectedRepositories = [],
  onIndexed,
}) {
  const { loginWithGitHub } = useAuth();
  const [githubRepos, setGithubRepos] = useState([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [fetchErrorStatus, setFetchErrorStatus] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFullName, setSelectedFullName] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [useManualInput, setUseManualInput] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const loadGitHubRepos = useCallback(async () => {
    setLoadingRepos(true);
    setFetchError(null);
    setFetchErrorStatus(null);
    try {
      const data = await githubApi.listRepos({ page: 1, perPage: 50 });
      setGithubRepos(Array.isArray(data?.repos) ? data.repos : []);
    } catch (err) {
      setFetchError(err?.message || "Failed to load GitHub repositories.");
      setFetchErrorStatus(err?.status ?? null);
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setSearchQuery("");
    setSelectedFullName("");
    setManualInput("");
    setUseManualInput(false);
    setSubmitError(null);
    loadGitHubRepos();
  }, [open, loadGitHubRepos]);

  const connectedByKey = useMemo(() => {
    const map = new Map();
    for (const repo of connectedRepositories) {
      if (repo.githubRepoId) map.set(`id:${repo.githubRepoId}`, repo);
      if (repo.fullName) map.set(`name:${repo.fullName.toLowerCase()}`, repo);
    }
    return map;
  }, [connectedRepositories]);

  const getConnectedRecord = useCallback(
    (ghRepo) =>
      connectedByKey.get(`id:${ghRepo.githubRepoId}`) ||
      connectedByKey.get(`name:${ghRepo.fullName.toLowerCase()}`) ||
      null,
    [connectedByKey]
  );

  const filteredGithubRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return githubRepos;
    return githubRepos.filter((repo) => {
      const haystack = [repo.fullName, repo.description, repo.language]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [githubRepos, searchQuery]);

  const selectedGithubRepo = useMemo(
    () => githubRepos.find((r) => r.fullName === selectedFullName) || null,
    [githubRepos, selectedFullName]
  );

  const manualDuplicate = useMemo(() => {
    const raw = manualInput.trim().toLowerCase().replace(/\.git$/, "");
    if (!raw) return null;
    if (connectedByKey.has(`name:${raw}`)) {
      return connectedByKey.get(`name:${raw}`);
    }
    try {
      const parsed = new URL(manualInput.trim());
      const parts = parsed.pathname
        .replace(/^\/+|\/+$/g, "")
        .replace(/\.git$/, "")
        .split("/");
      if (parts.length >= 2) {
        return connectedByKey.get(`name:${parts[0].toLowerCase()}/${parts[1].toLowerCase()}`) || null;
      }
    } catch {
      // Not a URL; ignore.
    }
    return null;
  }, [manualInput, connectedByKey]);

  const handleSubmit = async (event) => {
    event?.preventDefault();
    if (submitting) return;

    setSubmitError(null);

    let payload;
    if (useManualInput) {
      const trimmed = manualInput.trim();
      if (!trimmed) {
        setSubmitError('Enter a repository URL or "owner/name".');
        return;
      }
      if (manualDuplicate && manualDuplicate.status !== "FAILED") {
        setSubmitError(
          `${manualDuplicate.fullName} is already connected (${manualDuplicate.status.toLowerCase()}).`
        );
        return;
      }
      payload = /^https?:\/\//i.test(trimmed)
        ? { repoUrl: trimmed }
        : { fullName: trimmed };
    } else {
      if (!selectedGithubRepo) {
        setSubmitError("Select a repository to index.");
        return;
      }
      const existing = getConnectedRecord(selectedGithubRepo);
      if (existing && existing.status !== "FAILED") {
        setSubmitError(
          `${selectedGithubRepo.fullName} is already connected (${existing.status.toLowerCase()}).`
        );
        return;
      }
      payload = {
        fullName: selectedGithubRepo.fullName,
        ...(selectedGithubRepo.defaultBranch
          ? { branch: selectedGithubRepo.defaultBranch }
          : {}),
      };
    }

    setSubmitting(true);
    try {
      const result = await reposApi.indexRepo(payload);
      onIndexed?.(result);
      onClose?.();
    } catch (err) {
      setSubmitError(err?.message || "Failed to queue repository indexing.");
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = useManualInput
    ? Boolean(manualInput.trim()) && (!manualDuplicate || manualDuplicate.status === "FAILED")
    : Boolean(selectedGithubRepo);

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      maxWidthClass="max-w-lg"
      title="Connect a GitHub repository"
      subtitle="Read-only access · Asynchronous indexing via Inngest."
      footer={
        <>
          <Button
            variant="secondary"
            size="md"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="connect-repo-form"
            variant="primary"
            size="md"
            disabled={submitting || !canSubmit}
          >
            {submitting ? "Queuing..." : "Index repository"}
          </Button>
        </>
      }
    >
      <form id="connect-repo-form" onSubmit={handleSubmit} className="flex flex-col gap-md">
        <div className="flex items-center justify-between gap-sm">
          <span className="font-label text-label-md text-on-surface">
            {useManualInput ? "Repository URL or owner/name" : "Select from your GitHub repositories"}
          </span>
          <button
            type="button"
            onClick={() => {
              setUseManualInput((prev) => !prev);
              setSubmitError(null);
            }}
            className="font-label text-label-md text-primary hover:underline"
          >
            {useManualInput ? "Browse GitHub list" : "Enter owner/repo manually"}
          </button>
        </div>

        {useManualInput ? (
          <div className="flex flex-col gap-xs">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                setSubmitError(null);
              }}
              placeholder="owner/repository or https://github.com/owner/repository"
              className="w-full bg-background border border-border rounded px-md py-sm font-code text-code-sm text-on-surface placeholder:text-text-secondary focus:border-primary focus:ring-1 focus:ring-primary"
            />
            {manualDuplicate && manualDuplicate.status !== "FAILED" && (
              <p className="font-body text-body-sm text-text-secondary">
                Already connected (status: {manualDuplicate.status}).
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-sm">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Filter your GitHub repositories..."
              ariaLabel="Filter your GitHub repositories"
              surface="background"
            />

            <div className="border border-border rounded-md bg-background max-h-72 overflow-y-auto divide-y divide-border">
              {loadingRepos ? (
                <div className="p-md flex flex-col gap-sm">
                  {[1, 2, 3].map((item) => (
                    <div
                      key={item}
                      className="p-sm rounded bg-surface border border-border animate-pulse flex flex-col gap-xs"
                    >
                      <div className="h-4 w-44 bg-surface-secondary rounded-sm" />
                      <div className="h-3 w-64 bg-surface-secondary rounded-sm" />
                    </div>
                  ))}
                </div>
              ) : fetchError ? (
                <div className="p-lg flex flex-col items-center text-center gap-sm">
                  <Icon name="error" className="text-[20px] text-error" />
                  <p className="font-body text-body-sm text-on-surface">{fetchError}</p>
                  <div className="flex items-center gap-xs">
                    <Button variant="secondary" size="xs" onClick={loadGitHubRepos}>
                      Retry
                    </Button>
                    {fetchErrorStatus === 401 && (
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => loginWithGitHub("/dashboard")}
                      >
                        Reconnect GitHub
                      </Button>
                    )}
                  </div>
                </div>
              ) : filteredGithubRepos.length === 0 ? (
                <div className="p-lg text-center">
                  <p className="font-body text-body-sm text-text-secondary">
                    {githubRepos.length === 0
                      ? "No GitHub repositories found for this account."
                      : `No repositories match "${searchQuery.trim()}".`}
                  </p>
                </div>
              ) : (
                filteredGithubRepos.map((ghRepo) => {
                  const existing = getConnectedRecord(ghRepo);
                  const isConnected = Boolean(existing && existing.status !== "FAILED");
                  const isSelected = selectedFullName === ghRepo.fullName;

                  return (
                    <button
                      key={ghRepo.githubRepoId}
                      type="button"
                      disabled={isConnected}
                      onClick={() => {
                        setSelectedFullName(ghRepo.fullName);
                        setSubmitError(null);
                      }}
                      className={`w-full p-sm text-left flex items-start justify-between gap-sm transition-colors duration-state-change ${
                        isConnected
                          ? "opacity-65 cursor-not-allowed bg-surface-secondary/30"
                          : isSelected
                          ? "bg-surface-secondary"
                          : "bg-surface hover:bg-surface-secondary/50"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-xs flex-wrap">
                          <Icon
                            name="account_tree"
                            className={`text-[15px] shrink-0 ${
                              isSelected ? "text-primary" : "text-text-secondary"
                            }`}
                          />
                          <span className="font-code text-code-sm text-on-surface truncate">
                            {ghRepo.fullName}
                          </span>
                          <span className="px-xs py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-sm text-text-secondary">
                            {ghRepo.isPrivate ? "Private" : "Public"}
                          </span>
                          {ghRepo.language && (
                            <span className="font-label text-label-md text-text-secondary">
                              {ghRepo.language}
                            </span>
                          )}
                        </div>
                        {ghRepo.description && (
                          <p className="font-body text-body-sm text-text-secondary mt-xs line-clamp-2">
                            {ghRepo.description}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 flex items-center gap-xs pt-0.5">
                        {existing ? (
                          <StatusBadge
                            variant={
                              existing.status === "READY"
                                ? "success"
                                : existing.status === "FAILED"
                                ? "error"
                                : existing.status === "INDEXING"
                                ? "indexing"
                                : "neutral"
                            }
                          >
                            {existing.status === "READY"
                              ? "Connected"
                              : existing.status === "FAILED"
                              ? "Failed · Retry"
                              : existing.status === "INDEXING"
                              ? "Indexing"
                              : "Queued"}
                          </StatusBadge>
                        ) : isSelected ? (
                          <Icon name="check_circle" className="text-[18px] text-primary" />
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="flex items-center gap-sm px-md py-sm rounded bg-error-container border border-error/30 text-on-error-container"
          >
            <Icon name="error" className="text-[16px] text-error shrink-0" />
            <span className="font-body text-body-sm">{submitError}</span>
          </div>
        )}
      </form>
    </Modal>
  );
}
