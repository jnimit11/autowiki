import { Fragment, useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, SearchInput, StatusBadge } from "../components/ui";

const INDEXED_FILES_LIST = [
  {
    id: "auth",
    path: "src/lib/auth.ts",
    directory: "src/lib",
    type: "ts",
    symbolsCount: 12,
    lastIndexed: "2h ago",
    summary:
      "Handles the full lifecycle of user sessions, from creation through HMAC-SHA256 signing and validation.",
    symbols: ["createSession(userId)", "verifyToken(cookie)", "signToken(sessionId)"],
  },
  {
    id: "middleware",
    path: "src/lib/middleware.ts",
    directory: "src/lib",
    type: "ts",
    symbolsCount: 5,
    lastIndexed: "2h ago",
    summary:
      "Edge request guard validating session cookies before protected route handlers execute.",
    symbols: ["requireSession(request)"],
  },
  {
    id: "button",
    path: "src/components/Button.tsx",
    directory: "src/components",
    type: "tsx",
    symbolsCount: 4,
    lastIndexed: "3h ago",
    summary: "Reusable button component with primary, secondary, and ghost variants.",
    symbols: ["Button", "ButtonProps"],
  },
  {
    id: "api",
    path: "src/routes/api.ts",
    directory: "src/routes",
    type: "ts",
    symbolsCount: 9,
    lastIndexed: "5h ago",
    summary:
      "Registers REST endpoints for session creation, repository sync, and markdown exports.",
    symbols: ["registerRoutes(app)"],
  },
  {
    id: "pkg",
    path: "package.json",
    directory: "root",
    displayDir: "/",
    type: "json",
    symbolsCount: 0,
    lastIndexed: "1d ago",
    summary:
      "Package manifest defining TypeScript runtime dependencies and build scripts.",
    symbols: [],
  },
];

export function IndexedFilesPage() {
  const { repoId = "acme-platform" } = useParams();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dirFilter, setDirFilter] = useState("all");
  const [expandedRows, setExpandedRows] = useState({ auth: true });

  const query = search.trim().toLowerCase();

  const filteredFiles = INDEXED_FILES_LIST.filter((file) => {
    const haystack = `${file.path} ${file.symbols.join(" ")}`.toLowerCase();
    const matchQuery = !query || haystack.includes(query);
    const matchType = typeFilter === "all" || file.type === typeFilter;
    const matchDir = dirFilter === "all" || file.directory === dirFilter;
    return matchQuery && matchType && matchDir;
  });

  const toggleRow = (id) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        { label: repoId, to: `/repos/${repoId}`, mono: true },
        { label: "Indexed Files" },
      ]}
      headerActions={
        <>
          <span className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
            <Icon name="account_tree" className="text-[15px] text-primary" />
            main
          </span>
          <StatusBadge variant="success">Synced</StatusBadge>
        </>
      }
    >
      <div className="max-w-6xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-lg">
        {/* Page Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-md">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Indexed Files
            </h1>
            <p className="font-body text-body-md text-text-secondary mt-xs">
              Explore everything AutoWiki has understood about this repository.
            </p>
          </div>
          <span className="font-body text-body-sm text-text-secondary tabular-nums">
            142 files · 486 symbols extracted
          </span>
        </section>

        {/* Search & Filters */}
        <Card
          as="section"
          aria-label="File filters"
          variant="plain"
          className="p-md flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-md"
        >
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search files, functions and classes..."
            ariaLabel="Search files, functions, and classes"
            surface="background"
            className="flex-1"
          />

          <div className="flex flex-wrap items-center gap-sm">
            <select
              aria-label="Filter by file type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
            >
              <option value="all">All types</option>
              <option value="ts">.ts</option>
              <option value="tsx">.tsx</option>
              <option value="json">.json</option>
            </select>

            <select
              aria-label="Filter by directory"
              value={dirFilter}
              onChange={(e) => setDirFilter(e.target.value)}
              className="bg-background border border-border rounded px-md py-xs font-label text-label-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
            >
              <option value="all">All directories</option>
              <option value="src/lib">src/lib</option>
              <option value="src/components">src/components</option>
              <option value="src/routes">src/routes</option>
              <option value="root">root</option>
            </select>
          </div>
        </Card>

        {/* Table */}
        <Card as="section" aria-label="Indexed files list" variant="elevated" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-secondary/60 font-label text-label-sm uppercase text-text-secondary">
                  <th className="px-md py-sm">File path</th>
                  <th className="px-md py-sm">Directory</th>
                  <th className="px-md py-sm">Type</th>
                  <th className="px-md py-sm">Symbols</th>
                  <th className="px-md py-sm">Status</th>
                  <th className="px-md py-sm">Last indexed</th>
                  <th className="px-md py-sm text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-body text-body-sm">
                {filteredFiles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-md py-lg text-center text-text-secondary">
                      No indexed files match the current filter.
                    </td>
                  </tr>
                ) : (
                filteredFiles.map((file) => {
                  const isExpanded = Boolean(expandedRows[file.id]);
                  return (
                    <Fragment key={file.id}>
                      <tr className="hover:bg-surface-secondary/40 transition-colors">
                        <td className="px-md py-sm font-code text-code-sm text-on-surface whitespace-nowrap">
                          {file.path}
                        </td>
                        <td className="px-md py-sm font-code text-code-sm text-text-secondary whitespace-nowrap">
                          {file.displayDir || file.directory}
                        </td>
                        <td className="px-md py-sm font-code text-code-sm text-text-secondary">
                          .{file.type}
                        </td>
                        <td className="px-md py-sm tabular-nums text-on-surface">
                          {file.symbolsCount} symbols
                        </td>
                        <td className="px-md py-sm">
                          <StatusBadge variant="success">Indexed</StatusBadge>
                        </td>
                        <td className="px-md py-sm text-text-secondary whitespace-nowrap">
                          {file.lastIndexed}
                        </td>
                        <td className="px-md py-sm text-right">
                          <Button
                            variant="secondary"
                            size="xs"
                            aria-expanded={isExpanded}
                            onClick={() => toggleRow(file.id)}
                          >
                            <span>{isExpanded ? "Hide" : "Inspect"}</span>
                            <Icon
                              name={isExpanded ? "expand_less" : "expand_more"}
                              className="text-[15px]"
                            />
                          </Button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-surface-secondary/30">
                          <td colSpan={7} className="px-md py-md">
                            <div className="flex flex-col gap-sm">
                              <p className="font-body text-body-sm text-on-surface">
                                <strong className="font-title">Summary:</strong> {file.summary}
                              </p>
                              {file.symbols.length > 0 && (
                                <div className="flex flex-wrap items-center gap-xs">
                                  <span className="font-label text-label-sm uppercase text-text-secondary mr-xs">
                                    SYMBOLS
                                  </span>
                                  {file.symbols.map((sym, idx) => (
                                    <span
                                      key={sym}
                                      className={`px-sm py-0.5 rounded-sm bg-surface border border-border font-code text-code-sm ${
                                        idx === 0 ? "text-primary" : "text-on-surface"
                                      }`}
                                    >
                                      {sym}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
