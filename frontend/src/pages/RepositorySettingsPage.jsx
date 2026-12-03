import { useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon, Modal, StatusBadge, Toast } from "../components/ui";

export function RepositorySettingsPage() {
  const { repoId = "acme-platform" } = useParams();
  const [branch, setBranch] = useState("main");
  const [autoSync, setAutoSync] = useState(true);
  const [ignorePatterns, setIgnorePatterns] = useState(
    "node_modules/**, dist/**, .next/**, *.lock"
  );
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [savedLabel, setSavedLabel] = useState("Save changes");
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 2400);
  };

  const handleSave = () => {
    setSavedLabel("Saved");
    showToast("Repository settings saved");
    setTimeout(() => setSavedLabel("Save changes"), 1500);
  };

  const handleCopyWebhook = () => {
    setCopiedWebhook(true);
    showToast("Webhook URL copied to clipboard");
    setTimeout(() => setCopiedWebhook(false), 1500);
  };

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      branch={branch}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        { label: repoId, to: `/repos/${repoId}`, mono: true },
        { label: "Repository Settings" },
      ]}
      headerActions={
        <>
          <span className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
            <Icon name="account_tree" className="text-[15px] text-primary" />
            {branch}
          </span>
          <StatusBadge variant="success">Synced</StatusBadge>
        </>
      }
    >
      <div className="max-w-4xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-lg">
        {/* Page Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-md pb-md border-b border-border">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Repository Settings
            </h1>
            <p className="font-body text-body-md text-text-secondary mt-xs">
              Configure branch tracking, webhook synchronization, and indexing scope for{" "}
              <span className="font-code text-code-sm text-on-surface">{repoId}</span>.
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={handleSave}
            className="self-start md:self-auto"
          >
            {savedLabel}
          </Button>
        </section>

        {/* Identity & Branch Tracking */}
        <Card as="section" aria-labelledby="branch-heading" variant="elevated" className="p-lg flex flex-col gap-md">
          <div className="pb-sm border-b border-border flex items-center justify-between gap-md">
            <div>
              <h2 id="branch-heading" className="font-title text-title-md text-on-surface">
                Branch &amp; synchronization
              </h2>
              <p className="font-body text-body-sm text-text-secondary">
                Choose which branch AutoWiki indexes and keep documentation synced automatically.
              </p>
            </div>
            <span className="px-sm py-0.5 rounded-full bg-surface-secondary border border-border font-label text-label-md text-text-secondary shrink-0">
              Read-only access
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-md">
            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">
                GitHub repository
              </span>
              <input
                type="text"
                readOnly
                value={`acme-labs/${repoId}`}
                className="bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-text-secondary cursor-default"
              />
            </label>

            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">
                Tracked branch
              </span>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="bg-surface border border-border rounded px-md py-sm font-code text-code-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="main">main</option>
                <option value="staging">staging</option>
                <option value="dev">dev</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between pt-sm border-t border-border gap-md">
            <div>
              <p className="font-label text-label-md text-on-surface">
                Automatic sync on push
              </p>
              <p className="font-body text-body-sm text-text-secondary">
                Re-index changed files whenever commits land on the tracked branch.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoSync}
              aria-label="Automatic sync on push"
              onClick={() => setAutoSync((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-state-change ${
                autoSync ? "bg-primary" : "bg-border"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-surface shadow-sm transition-transform duration-state-change ${
                  autoSync ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </Card>

        {/* Indexing Scope */}
        <Card as="section" aria-labelledby="scope-heading" variant="plain" className="p-lg flex flex-col gap-md">
          <div className="pb-sm border-b border-border">
            <h2 id="scope-heading" className="font-title text-title-md text-on-surface">
              Indexing scope &amp; exclusions
            </h2>
            <p className="font-body text-body-sm text-text-secondary">
              Exclude generated build artifacts or lockfiles from AI documentation and search.
            </p>
          </div>

          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-md text-on-surface">
              Ignored glob patterns
            </span>
            <textarea
              rows={2}
              value={ignorePatterns}
              onChange={(e) => setIgnorePatterns(e.target.value)}
              className="bg-background border border-border rounded px-md py-sm font-code text-code-sm text-on-surface focus:border-primary focus:ring-1 focus:ring-primary resize-none"
            />
          </label>
        </Card>

        {/* GitHub Webhook */}
        <Card as="section" aria-labelledby="webhook-heading" variant="plain" className="p-lg flex flex-col gap-md">
          <div className="pb-sm border-b border-border flex items-center justify-between gap-md">
            <div>
              <h2 id="webhook-heading" className="font-title text-title-md text-on-surface">
                GitHub webhook
              </h2>
              <p className="font-body text-body-sm text-text-secondary">
                Point your GitHub repository push webhook to your AutoWiki webhook endpoint.
              </p>
            </div>
            <StatusBadge variant="success">Active</StatusBadge>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-sm">
            <input
              type="text"
              readOnly
              value="/api/webhooks/github"
              aria-label="Webhook URL"
              className="flex-1 bg-surface-secondary/60 border border-border rounded px-md py-sm font-code text-code-sm text-on-surface"
            />
            <Button
              variant="secondary"
              size="md"
              onClick={handleCopyWebhook}
              className="shrink-0"
            >
              <Icon name="content_copy" className="text-[15px] text-text-secondary" />
              <span>{copiedWebhook ? "Copied" : "Copy URL"}</span>
            </Button>
          </div>
        </Card>

        {/* Danger Zone */}
        <Card as="section" aria-labelledby="danger-heading" variant="danger" className="p-lg flex flex-col gap-md">
          <div className="pb-sm border-b border-border">
            <h2 id="danger-heading" className="font-title text-title-md text-on-surface">
              Danger zone
            </h2>
            <p className="font-body text-body-sm text-text-secondary">
              Force a full rebuild of the index or disconnect this repository from AutoWiki.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
            <div>
              <p className="font-label text-label-md text-on-surface">Rebuild full index</p>
              <p className="font-body text-body-sm text-text-secondary">
                Clears cached symbol summaries and re-indexes all 142 files.
              </p>
            </div>
            <Button variant="secondary" size="sm" className="shrink-0">
              Rebuild index
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md pt-md border-t border-border">
            <div>
              <p className="font-label text-label-md text-on-surface">
                Disconnect repository
              </p>
              <p className="font-body text-body-sm text-text-secondary">
                Removes generated wiki pages and chat history. Your GitHub code is untouched.
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDisconnectOpen(true)}
              className="shrink-0"
            >
              Disconnect repository
            </Button>
          </div>
        </Card>
      </div>

      {/* Disconnect Confirmation Modal */}
      <Modal
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        variant="alert"
        maxWidthClass="max-w-sm"
        title={`Disconnect ${repoId}?`}
        footer={
          <>
            <Button variant="secondary" size="md" onClick={() => setDisconnectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructiveSolid"
              size="md"
              onClick={() => {
                setDisconnectOpen(false);
                showToast(`Disconnected ${repoId}`);
              }}
            >
              Disconnect
            </Button>
          </>
        }
      >
        <p className="font-body text-body-md text-text-secondary">
          Generated wiki pages and conversation history for this repository will be permanently removed.
        </p>
      </Modal>

      <Toast message={toastMsg} variant="success" onDismiss={() => setToastMsg("")} />
    </AppShell>
  );
}
