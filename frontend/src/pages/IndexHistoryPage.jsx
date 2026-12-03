import { useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, StatusBadge } from "../components/ui";

const INDEX_RUNS = [
  {
    id: "849",
    branch: "staging",
    started: "4m ago",
    duration: "00:18",
    filesProcessed: "94 / 142",
    status: "indexing",
    statusLabel: "Running",
    log: "[20:14:02] Cloning acme-labs/acme-platform (staging)...\n[20:14:06] Parsing AST and extracting symbols (94 / 142 files)...\n[20:14:20] Generating documentation summaries for src/lib/...",
  },
  {
    id: "848",
    branch: "main",
    started: "2h ago",
    duration: "00:42",
    filesProcessed: "142 / 142",
    status: "success",
    statusLabel: "Completed",
    log: "[18:10:01] Cloning acme-labs/acme-platform (main)...\n[18:10:18] Indexed 142 files across 8 directories (486 symbols)\n[18:10:43] Documentation synced and search index updated.",
  },
  {
    id: "847",
    branch: "feat/sso",
    started: "6h ago",
    duration: "00:11",
    filesProcessed: "31 / 142",
    status: "error",
    statusLabel: "Failed",
    log: '[20:04:12] Cloning acme-labs/acme-platform (feat/sso)...\n[20:04:15] Parsed 31 TypeScript modules (218 symbols extracted)\n[20:04:23] ERROR: GitHub API rate limit exceeded while fetching commit diff for src/lib/sso.ts\n[20:04:23] Indexing halted. Click "Retry run" to resume from checkpoint.',
  },
  {
    id: "846",
    branch: "main",
    started: "1d ago",
    duration: "00:39",
    filesProcessed: "139 / 139",
    status: "success",
    statusLabel: "Completed",
    log: "[Yesterday] Indexed 139 files across 8 directories.\n[Yesterday] All wiki pages verified up to date.",
  },
];

export function IndexHistoryPage() {
  const { repoId = "acme-platform" } = useParams();
  const [selectedRunId, setSelectedRunId] = useState("847");
  const [queuedRetries, setQueuedRetries] = useState({});

  const activeRun =
    INDEX_RUNS.find((run) => run.id === selectedRunId) || INDEX_RUNS[2];
  const isRetried = Boolean(queuedRetries[activeRun.id]);

  const handleRetry = (id) => {
    setSelectedRunId(id);
    setQueuedRetries((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        { label: repoId, to: `/repos/${repoId}`, mono: true },
        { label: "Index History" },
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
              Index History
            </h1>
            <p className="font-body text-body-md text-text-secondary mt-xs">
              Track indexing activity and repository synchronization.
            </p>
          </div>
          <Button variant="primary" size="md" className="self-start md:self-auto">
            <Icon name="sync" className="text-[16px]" />
            <span>Sync now</span>
          </Button>
        </section>

        {/* Summary Metrics */}
        <section aria-label="Indexing metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              TOTAL INDEXING RUNS
            </span>
            <span className="font-headline text-headline-md text-on-surface tabular-nums">
              48
            </span>
          </Card>
          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              SUCCESSFUL RUNS
            </span>
            <span className="font-headline text-headline-md text-primary tabular-nums">
              45
            </span>
          </Card>
          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              FAILED RUNS
            </span>
            <span className="font-headline text-headline-md text-error tabular-nums">
              2
            </span>
          </Card>
          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              LAST SUCCESSFUL SYNC
            </span>
            <span className="font-headline text-headline-md text-on-surface">
              2h ago
            </span>
          </Card>
        </section>

        {/* Runs Table */}
        <Card as="section" aria-label="Indexing runs" variant="elevated" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-secondary/60 font-label text-label-sm uppercase text-text-secondary">
                  <th className="px-md py-sm">Run ID</th>
                  <th className="px-md py-sm">Branch</th>
                  <th className="px-md py-sm">Started time</th>
                  <th className="px-md py-sm">Duration</th>
                  <th className="px-md py-sm">Files processed</th>
                  <th className="px-md py-sm">Status</th>
                  <th className="px-md py-sm text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-body text-body-sm">
                {INDEX_RUNS.map((run) => (
                  <tr
                    key={run.id}
                    className={
                      run.status === "error"
                        ? "bg-error-container/30 hover:bg-error-container/50 transition-colors"
                        : "hover:bg-surface-secondary/40 transition-colors"
                    }
                  >
                    <td className="px-md py-sm font-code text-code-sm text-on-surface">
                      #run_{run.id}
                    </td>
                    <td className="px-md py-sm font-code text-code-sm text-text-secondary">
                      {run.branch}
                    </td>
                    <td className="px-md py-sm text-text-secondary whitespace-nowrap">
                      {run.started}
                    </td>
                    <td className="px-md py-sm font-code text-code-sm text-text-secondary tabular-nums">
                      {run.duration}
                    </td>
                    <td className="px-md py-sm tabular-nums text-on-surface">
                      {run.filesProcessed}
                    </td>
                    <td className="px-md py-sm">
                      <StatusBadge
                        variant={queuedRetries[run.id] ? "neutral" : run.status}
                        showDot={!queuedRetries[run.id]}
                      >
                        {queuedRetries[run.id] ? "Queued for retry" : run.statusLabel}
                      </StatusBadge>
                    </td>
                    <td className="px-md py-sm text-right whitespace-nowrap">
                      {run.status === "error" && (
                        <Button
                          variant="primary"
                          size="xs"
                          onClick={() => handleRetry(run.id)}
                          className="mr-xs"
                        >
                          <Icon name="refresh" className="text-[14px]" />
                          <span>Retry</span>
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setSelectedRunId(run.id)}
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Detailed Indexing Run View */}
        <Card as="section" aria-label="Indexing run details" variant="plain" className="p-lg flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md pb-md border-b border-border">
            <div>
              <span className="font-label text-label-sm uppercase text-text-secondary">
                RUN DETAILS
              </span>
              <h2 className="font-headline text-headline-md text-on-surface">
                Run #run_{activeRun.id} — {activeRun.branch}
              </h2>
            </div>
            <div className="flex items-center gap-sm">
              <StatusBadge
                variant={isRetried ? "neutral" : activeRun.status}
                showDot={!isRetried}
              >
                {isRetried ? "Queued for retry" : activeRun.statusLabel}
              </StatusBadge>
              <Button variant="primary" size="xs" onClick={() => handleRetry(activeRun.id)}>
                <Icon name="refresh" className="text-[15px]" />
                <span>Retry run</span>
              </Button>
            </div>
          </div>

          <pre className="bg-surface-secondary/50 border border-border rounded p-md font-code text-code-sm text-on-surface overflow-x-auto">
            {activeRun.log}
          </pre>
        </Card>
      </div>
    </AppShell>
  );
}
