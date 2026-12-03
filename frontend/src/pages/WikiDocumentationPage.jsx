import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { formatDateTime, formatRelativeTime } from "../utils/date";
import { extractMarkdownHeadings } from "../utils/markdownToc";
import { AppShell } from "../components/layout/AppShell";
import {
  Button,
  Card,
  DropdownMenu,
  Icon,
  MarkdownRenderer,
  SearchInput,
  StatusBadge,
  Toast,
} from "../components/ui";

const STATUS_BADGE_MAP = {
  READY: { variant: "success", label: "Synced" },
  INDEXING: { variant: "indexing", label: "Indexing" },
  PENDING: { variant: "neutral", label: "Queued" },
  FAILED: { variant: "error", label: "Failed" },
};

export function WikiDocumentationPage() {
  const { repoId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { loginWithGitHub } = useAuth();

  const [repository, setRepository] = useState(null);
  const [workspaceRepos, setWorkspaceRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);

  const [wikiSearch, setWikiSearch] = useState("");
  const [activeTocId, setActiveTocId] = useState("");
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
            navigate(`/repos/${firstRepo.id}/wiki`, { replace: true });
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
            showToast("Wiki documentation refreshed", "success");
          }
        }
      } catch (err) {
        if (!silent) {
          setRepository(null);
          setError(err?.message || "Failed to load repository wiki.");
          setErrorStatus(err?.status ?? null);
        } else {
          showToast(err?.message || "Failed to refresh wiki.", "error");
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

  // Immediately clear previous repository data when route `repoId` changes.
  useEffect(() => {
    let cancelled = false;
    setRepository(null);
    setError(null);
    setErrorStatus(null);
    setWikiSearch("");
    setActiveTocId("");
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
            navigate(`/repos/${firstRepo.id}/wiki`, { replace: true });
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
        setError(err?.message || "Failed to load repository wiki.");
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

  const wikiPages = useMemo(() => {
    if (!Array.isArray(activeRepo?.wikiPages)) return [];
    return [...activeRepo.wikiPages].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );
  }, [activeRepo]);

  const requestedSlug = searchParams.get("page") || "";

  const activePageIndex = useMemo(() => {
    if (wikiPages.length === 0) return -1;
    const matchIndex = wikiPages.findIndex((page) => page.slug === requestedSlug);
    return matchIndex >= 0 ? matchIndex : 0;
  }, [wikiPages, requestedSlug]);

  const activePage = activePageIndex >= 0 ? wikiPages[activePageIndex] : null;
  const prevPage = activePageIndex > 0 ? wikiPages[activePageIndex - 1] : null;
  const nextPage =
    activePageIndex >= 0 && activePageIndex < wikiPages.length - 1
      ? wikiPages[activePageIndex + 1]
      : null;

  const filteredPages = useMemo(() => {
    const q = wikiSearch.trim().toLowerCase();
    if (!q) return wikiPages;
    return wikiPages.filter((page) =>
      [page.title, page.slug, page.summary]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [wikiPages, wikiSearch]);

  const tocHeadings = useMemo(
    () => extractMarkdownHeadings(activePage?.content || ""),
    [activePage?.content]
  );

  const minTocLevel = useMemo(() => {
    if (tocHeadings.length === 0) return 1;
    return Math.min(...tocHeadings.map((h) => h.level));
  }, [tocHeadings]);

  useEffect(() => {
    setActiveTocId(tocHeadings[0]?.id || "");
  }, [activePage?.id, tocHeadings]);

  const selectPage = useCallback(
    (slug) => {
      if (!slug) return;
      setSearchParams({ page: slug });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [setSearchParams]
  );

  const handleTocClick = useCallback((event, id) => {
    event.preventDefault();
    setActiveTocId(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const handleExportSelect = async (item) => {
    if (!activePage) return;
    if (item.value === "copy-markdown") {
      try {
        await navigator.clipboard.writeText(activePage.content || "");
        showToast("Copied page Markdown to clipboard", "success");
      } catch {
        showToast("Unable to access clipboard in this browser", "error");
      }
      return;
    }
    if (item.value === "download-markdown") {
      const blob = new Blob([activePage.content || ""], {
        type: "text/markdown;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${activePage.slug || "wiki-page"}.md`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${activePage.slug}.md`, "success");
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

  const wikiSidebarExtra = (
    <div className="flex flex-col gap-md pt-md border-t border-border">
      <SearchInput
        value={wikiSearch}
        onChange={setWikiSearch}
        placeholder="Search wiki..."
        ariaLabel="Search wiki pages"
        surface="background"
      />

      {loading ? (
        <div className="flex flex-col gap-xs animate-pulse">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-8 bg-surface-secondary rounded" />
          ))}
        </div>
      ) : wikiPages.length === 0 ? (
        <p className="px-xs font-body text-body-sm text-text-secondary">
          No wiki pages available yet.
        </p>
      ) : filteredPages.length === 0 ? (
        <p className="px-xs font-body text-body-sm text-text-secondary">
          No pages match "{wikiSearch.trim()}".
        </p>
      ) : (
        <nav aria-label="Wiki navigation" className="flex flex-col gap-xs font-body text-body-sm">
          {filteredPages.map((page) => {
            const isActive = activePage?.id === page.id;
            const cleanTitle =
              activeRepo?.fullName && page.title.startsWith(`${activeRepo.fullName} — `)
                ? page.title.slice(activeRepo.fullName.length + 3)
                : page.title;

            return (
              <div key={page.id}>
                <button
                  type="button"
                  onClick={() => selectPage(page.slug)}
                  aria-current={isActive ? "page" : undefined}
                  aria-expanded={isActive && tocHeadings.length > 0}
                  className={`w-full flex items-center justify-between gap-xs px-sm py-xs rounded font-label text-label-md text-left transition-colors duration-state-change ${
                    isActive
                      ? "bg-surface-secondary text-on-surface"
                      : "text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface"
                  }`}
                >
                  <span className={`truncate ${isActive ? "text-primary" : ""}`}>
                    {cleanTitle}
                  </span>
                  <Icon
                    name={isActive ? "expand_more" : "chevron_right"}
                    className={`text-[16px] shrink-0 ${isActive ? "text-primary" : ""}`}
                  />
                </button>

                {isActive && tocHeadings.length > 0 && (
                  <ul className="pl-md flex flex-col gap-xs mt-xs border-l border-primary/40 ml-sm">
                    {tocHeadings.slice(0, 8).map((heading) => (
                      <li key={heading.id}>
                        <a
                          href={`#${heading.id}`}
                          onClick={(e) => handleTocClick(e, heading.id)}
                          className={`block px-sm py-xs rounded truncate ${
                            activeTocId === heading.id
                              ? "bg-surface-secondary/70 text-on-surface font-label text-label-md"
                              : "text-text-secondary hover:text-on-surface"
                          }`}
                        >
                          {heading.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
      )}
    </div>
  );

  const pageTimestamp = activePage?.updatedAt || activeRepo?.lastIndexedAt;
  const pageRelativeTime = formatRelativeTime(pageTimestamp);

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (loading ? "Loading..." : "Wiki")}
      repoOwner={activeRepo?.owner || ""}
      branch={activeRepo?.defaultBranch || ""}
      workspaceRepos={selectorRepos}
      sidebarExtra={wikiSidebarExtra}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        ...(activeRepo
          ? [{ label: activeRepo.fullName, to: `/repos/${activeRepo.id}`, mono: true }]
          : repoId
          ? [{ label: repoId, mono: true }]
          : []),
        { label: "Wiki", to: activeRepo ? `/repos/${activeRepo.id}/wiki` : undefined },
        ...(activePage
          ? [
              {
                label:
                  activeRepo?.fullName &&
                  activePage.title.startsWith(`${activeRepo.fullName} — `)
                    ? activePage.title.slice(activeRepo.fullName.length + 3)
                    : activePage.title,
              },
            ]
          : []),
      ]}
      headerActions={
        activeRepo ? (
          <>
            {statusMeta && (
              <StatusBadge variant={statusMeta.variant}>{statusMeta.label}</StatusBadge>
            )}

            <Button to={`/repos/${activeRepo.id}/files`} variant="secondary" size="xs">
              <Icon name="code" className="text-[15px] text-text-secondary" />
              <span>Indexed files</span>
            </Button>

            <Button
              variant="secondary"
              size="xs"
              disabled={refreshing}
              onClick={() => fetchRepository({ silent: true, showSuccessToast: true })}
              title="Refresh wiki pages"
            >
              <Icon name="refresh" className="text-[15px]" />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>

            <DropdownMenu
              menuWidthClass="w-56"
              items={[
                {
                  value: "copy-markdown",
                  label: "Copy Markdown",
                  disabled: !activePage,
                },
                {
                  value: "download-markdown",
                  label: "Download .md",
                  disabled: !activePage,
                },
                {
                  value: "export-pdf",
                  label: "Export PDF",
                  shortcut: "Unavailable",
                  disabled: true,
                  title: "PDF export endpoint is not supported by the backend.",
                },
                {
                  value: "regenerate-wiki",
                  label: "Regenerate page",
                  shortcut: "Unsupported",
                  disabled: true,
                  title:
                    "Standalone wiki generation/editing is not supported; re-index the repository from the workspace overview.",
                },
              ]}
              onSelect={handleExportSelect}
              trigger={({ open }) => (
                <button
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={open}
                  className="inline-flex items-center gap-xs px-md py-xs bg-surface text-on-surface border border-border rounded hover:bg-surface-secondary font-label text-label-md transition-colors duration-state-change"
                >
                  <Icon name="download" className="text-[15px] text-text-secondary" />
                  <span>Export</span>
                  <Icon name="expand_more" className="text-[15px] text-text-secondary" />
                </button>
              )}
            />
          </>
        ) : null
      }
    >
      <div className="max-w-6xl w-full mx-auto px-md md:px-xl py-xl flex flex-col xl:flex-row gap-2xl items-start">
        {loading ? (
          <div
            aria-label="Loading wiki documentation"
            className="flex-1 min-w-0 max-w-3xl w-full flex flex-col gap-lg animate-pulse"
          >
            <div className="pb-lg border-b border-border flex flex-col gap-sm">
              <div className="h-3.5 w-48 bg-surface-secondary rounded-sm" />
              <div className="h-9 w-80 bg-surface-secondary rounded-sm" />
              <div className="h-4 w-full max-w-lg bg-surface-secondary rounded-sm" />
            </div>
            <div className="h-5 w-44 bg-surface-secondary rounded-sm" />
            <div className="h-4 w-full bg-surface-secondary rounded-sm" />
            <div className="h-4 w-5/6 bg-surface-secondary rounded-sm" />
            <div className="h-36 w-full bg-surface-secondary rounded-md" />
          </div>
        ) : error || !activeRepo ? (
          <Card
            variant="elevated"
            className="flex-1 min-w-0 w-full p-2xl flex flex-col items-center text-center gap-md"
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
                  : "Unable to load wiki"}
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
                    loginWithGitHub(repoId ? `/repos/${repoId}/wiki` : "/dashboard")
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
        ) : wikiPages.length === 0 || !activePage ? (
          <Card
            variant="elevated"
            className="flex-1 min-w-0 w-full p-2xl flex flex-col items-center text-center gap-md"
          >
            <div className="w-12 h-12 rounded-full bg-surface-secondary border border-border flex items-center justify-center text-primary">
              <Icon
                name={
                  isIndexingActive
                    ? "sync"
                    : activeRepo.status === "FAILED"
                    ? "error"
                    : "auto_stories"
                }
                className={`text-[24px] ${
                  activeRepo.status === "FAILED" ? "text-error" : ""
                }`}
              />
            </div>
            <div className="max-w-md flex flex-col gap-xs">
              <span className="font-label text-label-sm uppercase text-text-secondary">
                {activeRepo.fullName}
              </span>
              <h1 className="font-headline text-headline-md text-on-surface">
                {isIndexingActive
                  ? "Generating wiki documentation..."
                  : activeRepo.status === "FAILED"
                  ? "Wiki generation did not complete"
                  : "No wiki pages generated yet"}
              </h1>
              <p className="font-body text-body-md text-text-secondary text-pretty">
                {isIndexingActive
                  ? "This repository is currently being scanned and documented in the background. Pages will appear here automatically once indexing completes."
                  : activeRepo.status === "FAILED"
                  ? activeRepo.errorMessage ||
                    "Repository indexing failed before wiki pages could be saved."
                  : "Wiki pages are generated automatically during repository indexing. Standalone page creation and manual regeneration are not supported by the backend API."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-sm">
              <Button
                variant="secondary"
                size="sm"
                disabled={refreshing}
                onClick={() => fetchRepository({ silent: true, showSuccessToast: true })}
              >
                <Icon name="refresh" className="text-[16px]" />
                <span>{refreshing ? "Checking..." : "Refresh status"}</span>
              </Button>
              <Button variant="primary" size="sm" to={`/repos/${activeRepo.id}`}>
                <Icon name="dashboard" className="text-[16px]" />
                <span>Back to repository overview</span>
              </Button>
            </div>
          </Card>
        ) : (
          <>
            <article id="top" className="flex-1 min-w-0 w-full max-w-3xl flex flex-col gap-xl">
              <header className="pb-lg border-b border-border flex flex-col gap-sm min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <div className="flex flex-wrap items-center gap-sm min-w-0 font-label text-label-sm uppercase text-text-secondary">
                    <span className="inline-flex items-center gap-xs text-primary">
                      <Icon name="auto_awesome" className="text-[15px]" />
                      AI-GENERATED WIKI
                    </span>
                    {pageRelativeTime && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span title={formatDateTime(pageTimestamp) || undefined}>
                          UPDATED {pageRelativeTime.toUpperCase()}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-code lowercase text-on-surface">
                      {activePage.slug}
                    </span>
                  </div>

                  {/* Unsupported standalone management controls clearly disabled */}
                  <div className="flex flex-wrap items-center gap-xs shrink-0 max-w-full">
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled
                      title="Editing wiki pages is not supported by the backend API."
                    >
                      <Icon name="edit" className="text-[14px]" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled
                      title="Standalone page regeneration is not supported; re-index the repository to refresh wiki pages."
                    >
                      <Icon name="auto_fix_high" className="text-[14px]" />
                      <span>Regenerate</span>
                    </Button>
                  </div>
                </div>

                <h1 className="font-display text-display-md-mobile md:text-display-md text-on-surface break-words">
                  {activePage.title}
                </h1>

                {activePage.summary && (
                  <p className="font-body text-body-lg text-text-secondary text-pretty">
                    {activePage.summary}
                  </p>
                )}
              </header>

              {/* Mobile / Tablet Quick Page Switcher */}
              {wikiPages.length > 1 && (
                <div className="lg:hidden flex flex-wrap gap-xs">
                  {wikiPages.map((page) => {
                    const isSelected = page.id === activePage.id;
                    const shortLabel =
                      activeRepo?.fullName &&
                      page.title.startsWith(`${activeRepo.fullName} — `)
                        ? page.title.slice(activeRepo.fullName.length + 3)
                        : page.title;
                    return (
                      <button
                        key={page.id}
                        type="button"
                        onClick={() => selectPage(page.slug)}
                        className={`px-sm py-xs rounded border font-label text-label-md transition-colors ${
                          isSelected
                            ? "bg-surface-secondary border-primary text-on-surface"
                            : "bg-surface border-border text-text-secondary hover:text-on-surface"
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Rendered Markdown Content */}
              <MarkdownRenderer content={activePage.content} />

              {/* Read-only API capability note + Previous / Next pagination */}
              <section className="flex flex-col gap-md pt-md border-t border-border">
                <div className="flex flex-wrap items-center justify-between gap-sm font-body text-body-sm text-text-secondary">
                  <span>
                    Read-only documentation generated from{" "}
                    <span className="font-code text-code-sm text-on-surface">
                      {activeRepo.fullName}
                    </span>{" "}
                    ({activeRepo.defaultBranch}).
                  </span>
                  <span>Page {(activePage.order ?? activePageIndex) + 1} of {wikiPages.length}</span>
                </div>

                {(prevPage || nextPage) && (
                  <nav
                    aria-label="Wiki pagination"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-md pt-sm"
                  >
                    {prevPage ? (
                      <button
                        type="button"
                        onClick={() => selectPage(prevPage.slug)}
                        className="min-w-0 w-full bg-surface border border-border rounded-md p-md hover:border-sage transition-colors flex flex-col items-start text-left gap-xs"
                      >
                        <span className="font-label text-label-sm uppercase text-text-secondary">
                          PREVIOUS
                        </span>
                        <span className="max-w-full font-title text-title-md text-on-surface inline-flex items-center gap-xs">
                          <Icon name="arrow_back" className="text-[16px] shrink-0" />
                          <span className="truncate">{prevPage.title}</span>
                        </span>
                      </button>
                    ) : (
                      <div />
                    )}

                    {nextPage && (
                      <button
                        type="button"
                        onClick={() => selectPage(nextPage.slug)}
                        className="min-w-0 w-full bg-surface border border-border rounded-md p-md hover:border-sage transition-colors flex flex-col items-end text-right gap-xs"
                      >
                        <span className="font-label text-label-sm uppercase text-text-secondary">
                          NEXT
                        </span>
                        <span className="max-w-full font-title text-title-md text-on-surface inline-flex items-center gap-xs">
                          <span className="truncate">{nextPage.title}</span>
                          <Icon name="arrow_forward" className="text-[16px] shrink-0" />
                        </span>
                      </button>
                    )}
                  </nav>
                )}
              </section>
            </article>

            {/* Right Table of Contents */}
            <aside className="hidden xl:block w-56 shrink-0 sticky top-lg">
              <div className="flex flex-col gap-sm border-l border-border pl-md">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  ON THIS PAGE
                </span>
                {tocHeadings.length === 0 ? (
                  <p className="font-body text-body-sm text-text-secondary">
                    No section headings in this page.
                  </p>
                ) : (
                  <nav
                    aria-label="Table of contents"
                    className="flex flex-col gap-xs font-body text-body-sm"
                  >
                    {tocHeadings.map((toc) => {
                      const indent = Math.max(0, toc.level - minTocLevel);
                      const paddingClass =
                        indent === 0 ? "" : indent === 1 ? "pl-sm" : "pl-md";

                      return (
                        <a
                          key={toc.id}
                          href={`#${toc.id}`}
                          onClick={(e) => handleTocClick(e, toc.id)}
                          className={`py-xs transition-colors truncate ${paddingClass} ${
                            activeTocId === toc.id
                              ? "text-primary font-label text-label-md"
                              : "text-text-secondary hover:text-on-surface"
                          }`}
                          title={toc.text}
                        >
                          {toc.text}
                        </a>
                      );
                    })}
                  </nav>
                )}
              </div>
            </aside>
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
