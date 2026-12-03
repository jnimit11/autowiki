import { useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, DropdownMenu, Icon, SearchInput, StatusBadge, Toast } from "../components/ui";

const WORKSPACE_DOCS = {
  auth: {
    category: "AUTHENTICATION",
    path: "src/lib/auth.ts",
    title: "Sessions that just work.",
    desc: "Handles the full lifecycle of user sessions, from creation through secure validation across server routes and edge middleware.",
    fn: "createSession(userID)",
    fnExp: "Creates a new session for the specified user, signs the payload with HMAC-SHA256, and returns a short-lived session token.",
    code: 'const session = await createSession(\n  user.id\n)\n// returns { token, expiresAt, userId }',
    callers: "Invoked by src/routes/api.ts during sign-in and verified on every request by src/lib/middleware.ts.",
  },
  middleware: {
    category: "SECURITY",
    path: "src/lib/middleware.ts",
    title: "Every request, verified.",
    desc: "Intercepts incoming requests to validate session cookies and attach authenticated user context before handlers execute.",
    fn: "requireSession(request)",
    fnExp: "Parses the signed cookie header, checks expiration, and returns the verified session object or throws UnauthorizedError.",
    code: 'export async function requireSession(req: Request) {\n  return verifyToken(req.headers.get("cookie"))\n}',
    callers: "Applied to all protected endpoints under src/routes/api.ts.",
  },
  session: {
    category: "STORAGE",
    path: "src/lib/session.ts",
    title: "Deterministic session persistence.",
    desc: "Provides an encrypted key-value adapter for storing active session metadata and revocation lists.",
    fn: "revokeSession(sessionId)",
    fnExp: "Marks the given session identifier as revoked and clears associated edge cache entries.",
    code: "await revokeSession(currentSession.id)",
    callers: "Called by sign-out handlers in src/routes/api.ts.",
  },
  button: {
    category: "UI PRIMITIVES",
    path: "src/components/Button.tsx",
    title: "Consistent actions everywhere.",
    desc: "Accessible button primitive supporting primary, secondary, and ghost variants with unified focus rings.",
    fn: '<Button variant="primary" />',
    fnExp: "Renders a keyboard-navigable button element mapped to AutoWiki design tokens.",
    code: '<Button variant="primary" size="md">\n  Connect GitHub\n</Button>',
    callers: "Used across Navigation.tsx and repository action toolbars.",
  },
  navigation: {
    category: "LAYOUT",
    path: "src/components/Navigation.tsx",
    title: "Calm top-level orientation.",
    desc: "Responsive header bar linking product sections, repository switchers, and primary actions.",
    fn: "<Navigation items={links} />",
    fnExp: "Renders brand mark, centered links, and mobile drawer trigger.",
    code: '<Navigation brand="autowiki." />',
    callers: "Mounted in the root application layout.",
  },
  api: {
    category: "ROUTING",
    path: "src/routes/api.ts",
    title: "Typed API endpoints.",
    desc: "Centralized route definitions for authentication, repository sync webhooks, and wiki exports.",
    fn: "registerRoutes(app)",
    fnExp: "Binds validated request handlers with session middleware.",
    code: 'app.post("/api/sessions", handleCreateSession)',
    callers: "Initialized at server startup.",
  },
  package: {
    category: "CONFIGURATION",
    path: "package.json",
    title: "Workspace manifest & scripts.",
    desc: "Defines runtime dependencies, TypeScript build targets, and test commands for acme-platform.",
    fn: "npm run build",
    fnExp: "Compiles TypeScript sources and verifies production bundles.",
    code: '{\n  "name": "acme-platform",\n  "private": true\n}',
    callers: "Read by CI workflows and local package managers.",
  },
};

const FILE_FOLDERS = [
  {
    name: "components",
    files: [
      { key: "button", name: "Button.tsx", tag: "component" },
      { key: "navigation", name: "Navigation.tsx", tag: "component" },
    ],
  },
  {
    name: "lib",
    files: [
      { key: "auth", name: "auth.ts", tag: "createSession" },
      { key: "middleware", name: "middleware.ts", tag: "function" },
      { key: "session", name: "session.ts", tag: "store" },
    ],
  },
  {
    name: "routes",
    files: [{ key: "api", name: "api.ts", tag: "router" }],
  },
];

export function RepositoryWorkspacePage() {
  const { repoId = "acme-platform" } = useParams();
  const [branch, setBranch] = useState("main");
  const [fileSearch, setFileSearch] = useState("");
  const [selectedDocKey, setSelectedDocKey] = useState("auth");
  const [expandedFolders, setExpandedFolders] = useState({
    src: true,
    components: true,
    lib: true,
    routes: true,
  });
  const [copied, setCopied] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  const activeDoc = WORKSPACE_DOCS[selectedDocKey] || WORKSPACE_DOCS.auth;
  const query = fileSearch.trim().toLowerCase();

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 2400);
  };

  const toggleFolder = (name) => {
    setExpandedFolders((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const handleCopyDoc = () => {
    setCopied(true);
    showToast("Documentation copied as Markdown");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      branch={branch}
      breadcrumbs={[
        { label: "Repositories", to: "/dashboard" },
        { label: repoId, to: `/repos/${repoId}`, mono: true },
        { label: "Overview" },
      ]}
      headerActions={
        <>
          <DropdownMenu
            menuWidthClass="w-40"
            selectedValue={branch}
            items={[
              { value: "main", label: "main", mono: true },
              { value: "staging", label: "staging", mono: true },
              { value: "dev", label: "dev", mono: true },
            ]}
            onSelect={(item) => {
              setBranch(item.value);
              showToast(`Switched branch to ${item.value}`);
            }}
            trigger={({ open }) => (
              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={open}
                className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded hover:bg-surface-secondary font-code text-code-sm text-on-surface transition-colors duration-state-change"
              >
                <Icon name="account_tree" className="text-[15px] text-primary" />
                <span>{branch}</span>
                <Icon name="expand_more" className="text-[15px] text-text-secondary" />
              </button>
            )}
          />

          <span className="hidden sm:inline font-body text-body-sm text-text-secondary">
            Synced 2h ago
          </span>

          <StatusBadge variant="success">Synced</StatusBadge>

          <DropdownMenu
            menuWidthClass="w-48"
            items={[
              { value: "markdown", label: "Export Markdown", shortcut: "⌘M" },
              { value: "pdf", label: "Export PDF", shortcut: "⌘P" },
            ]}
            onSelect={(item) => showToast(`Preparing ${item.label}...`)}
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
      }
    >
      <div className="max-w-6xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-lg">
        {/* Repository Overview Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-md">
          <div>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              {repoId}
            </h1>
            <p className="font-body text-body-md text-text-secondary mt-xs">
              Your repository, understood.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-md font-body text-body-sm text-text-secondary">
            <span className="inline-flex items-center gap-xs">
              <Icon name="corporate_fare" className="text-[16px] text-primary" />
              <span className="font-code text-code-sm text-on-surface">acme-labs</span>
            </span>
            <span aria-hidden="true" className="text-border">·</span>
            <span className="inline-flex items-center gap-xs">
              <Icon name="account_tree" className="text-[16px]" />
              <span className="font-code text-code-sm text-on-surface">{branch}</span>
            </span>
            <span aria-hidden="true" className="text-border">·</span>
            <span>Updated 2 hours ago</span>
          </div>
        </section>

        {/* Indexing Status Panel */}
        <Card as="section" variant="elevated" className="p-md flex flex-col gap-sm">
          <div className="flex items-start justify-between gap-md">
            <div className="flex items-center gap-sm">
              <div className="w-8 h-8 rounded bg-surface-secondary border border-border flex items-center justify-center text-primary shrink-0">
                <Icon name="auto_awesome" className="text-[18px]" />
              </div>
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Repository indexed
                </h2>
                <p className="font-body text-body-sm text-text-secondary">
                  142 files understood across 8 directories.
                </p>
              </div>
            </div>
            <span className="font-label text-label-md text-on-surface tabular-nums">
              100%
            </span>
          </div>
          <div className="w-full h-1.5 bg-surface-secondary rounded-full overflow-hidden">
            <div className="h-full bg-primary rounded-full w-full" />
          </div>
          <div className="flex items-center justify-between font-body text-body-sm text-text-secondary pt-xs">
            <span className="inline-flex items-center gap-xs">
              <Icon name="check_circle" className="text-[15px] text-success" />
              Up to date with <span className="font-code text-code-sm text-on-surface">{branch}</span>
            </span>
            <span>Updated 2 hours ago</span>
          </div>
        </Card>

        {/* File Explorer & AI Documentation Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-md items-start">
          <Card as="aside" variant="plain" className="lg:col-span-5 p-md flex flex-col gap-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-xs">
                <Icon name="folder" className="text-[16px] text-on-surface" />
                <h2 className="font-label text-label-lg text-on-surface">File explorer</h2>
              </div>
              <span className="font-label text-label-md text-text-secondary tabular-nums">
                142 files
              </span>
            </div>

            <SearchInput
              value={fileSearch}
              onChange={setFileSearch}
              placeholder="Search files & symbols"
              shortcut="⌘ K"
              surface="background"
            />

            <div className="lg:max-h-[460px] overflow-y-auto pr-xs">
              <ul className="flex flex-col gap-xs font-body text-body-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => toggleFolder("src")}
                    aria-expanded={expandedFolders.src}
                    className="w-full flex items-center gap-xs px-xs py-xs text-on-surface hover:bg-surface-secondary/50 rounded-sm text-left"
                  >
                    <Icon
                      name={expandedFolders.src ? "keyboard_arrow_down" : "chevron_right"}
                      className="text-[15px] text-text-secondary"
                    />
                    <Icon name="folder_open" className="text-[15px] text-sage" />
                    <span className="font-label text-label-md">src</span>
                  </button>

                  {expandedFolders.src && (
                    <ul className="pl-md flex flex-col gap-xs mt-xs">
                      {FILE_FOLDERS.map((folder) => {
                        const visibleFiles = folder.files.filter(
                          (file) => !query || file.name.toLowerCase().includes(query)
                        );
                        if (query && visibleFiles.length === 0) {
                          return null;
                        }
                        return (
                          <li key={folder.name}>
                            <button
                              type="button"
                              onClick={() => toggleFolder(folder.name)}
                              aria-expanded={expandedFolders[folder.name]}
                              className="w-full flex items-center gap-xs px-xs py-xs text-text-secondary hover:bg-surface-secondary/50 rounded-sm text-left"
                            >
                              <Icon
                                name={
                                  expandedFolders[folder.name]
                                    ? "keyboard_arrow_down"
                                    : "chevron_right"
                                }
                                className="text-[15px]"
                              />
                              <Icon name="folder" className="text-[15px] text-sage" />
                              <span>{folder.name}</span>
                            </button>

                            {expandedFolders[folder.name] && (
                              <ul className="pl-md flex flex-col gap-xs mt-xs">
                                {visibleFiles.map((file) => {
                                  const isActive = selectedDocKey === file.key;
                                  return (
                                    <li key={file.key}>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedDocKey(file.key)}
                                        className={`w-full flex items-center justify-between px-sm py-xs rounded-sm text-left transition-colors duration-state-change ${
                                          isActive
                                            ? "bg-surface-secondary text-on-surface"
                                            : "text-text-secondary hover:bg-surface-secondary/60"
                                        }`}
                                      >
                                        <span className="inline-flex items-center gap-xs">
                                          <Icon
                                            name="description"
                                            className={`text-[15px] ${isActive ? "text-primary" : ""}`}
                                          />
                                          <span>{file.name}</span>
                                        </span>
                                        <span className="font-code text-code-sm text-text-secondary">
                                          {file.tag}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>

                {(!query || "package.json".includes(query)) && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setSelectedDocKey("package")}
                      className={`w-full flex items-center justify-between px-sm py-xs rounded-sm text-left transition-colors duration-state-change ${
                        selectedDocKey === "package"
                          ? "bg-surface-secondary text-on-surface"
                          : "text-text-secondary hover:bg-surface-secondary/60"
                      }`}
                    >
                      <span className="inline-flex items-center gap-xs">
                        <Icon name="settings" className="text-[15px]" />
                        <span>package.json</span>
                      </span>
                      <span className="font-code text-code-sm text-text-secondary">config</span>
                    </button>
                  </li>
                )}
              </ul>
            </div>
          </Card>

          <Card as="article" variant="plain" className="lg:col-span-7 p-md md:p-lg flex flex-col gap-md">
            <div className="flex items-center justify-between pb-sm border-b border-border">
              <div className="flex items-center gap-xs">
                <Icon name="auto_awesome" className="text-[16px] text-primary" />
                <span className="font-label text-label-lg text-on-surface">
                  AI documentation
                </span>
              </div>
              <Button variant="secondary" size="xs" onClick={handleCopyDoc}>
                <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </div>

            <div className="lg:max-h-[400px] overflow-y-auto pr-xs flex flex-col gap-md">
              <div className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-center gap-xs">
                  <span className="font-label text-label-sm uppercase text-primary">
                    {activeDoc.category}
                  </span>
                  <span aria-hidden="true" className="text-text-secondary">·</span>
                  <span className="font-code text-code-sm text-text-secondary">
                    {activeDoc.path}
                  </span>
                </div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  {activeDoc.title}
                </h2>
                <p className="font-body text-body-md text-text-secondary">{activeDoc.desc}</p>
              </div>

              <div className="flex flex-col gap-xs pt-xs border-t border-border">
                <div className="font-code text-code-md text-on-surface flex items-center gap-xs">
                  <span className="text-primary">&gt;_</span>
                  <span>{activeDoc.fn}</span>
                </div>
                <p className="font-body text-body-sm text-text-secondary">{activeDoc.fnExp}</p>
                <pre className="bg-surface-secondary border border-border rounded p-md font-code text-code-sm text-on-surface overflow-x-auto">
                  {activeDoc.code}
                </pre>
              </div>

              <div className="flex flex-col gap-xs pt-xs border-t border-border">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  DEPENDENCIES &amp; CALLERS
                </span>
                <p className="font-body text-body-sm text-text-secondary">{activeDoc.callers}</p>
              </div>
            </div>

            <footer className="flex items-center justify-between pt-sm border-t border-border font-body text-body-sm text-text-secondary">
              <span className="inline-flex items-center gap-xs">
                <Icon name="auto_awesome" className="text-[14px] text-sage" />
                Generated from your code
              </span>
              <span>Updated on latest commit</span>
            </footer>
          </Card>
        </section>

        {/* Intelligence Summary Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-md">
          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              REPOSITORY SUMMARY
            </span>
            <p className="font-title text-title-md text-on-surface">TypeScript · Next.js</p>
            <p className="font-body text-body-sm text-text-secondary">
              78% TypeScript · 18% TSX · 4% Config
            </p>
          </Card>

          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              DOCUMENTATION COVERAGE
            </span>
            <p className="font-title text-title-md text-on-surface tabular-nums">
              96% documented
            </p>
            <p className="font-body text-body-sm text-text-secondary tabular-nums">
              136 of 142 files have AI summaries
            </p>
          </Card>

          <Card variant="plain" className="p-md flex flex-col gap-xs">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              RECENTLY UPDATED FILES
            </span>
            <div className="flex flex-wrap gap-xs pt-xs">
              {[
                { key: "auth", label: "auth.ts" },
                { key: "middleware", label: "middleware.ts" },
                { key: "button", label: "Button.tsx" },
              ].map((chip) => {
                const isSelected = selectedDocKey === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setSelectedDocKey(chip.key)}
                    className={`px-sm py-0.5 rounded-sm bg-surface-secondary border hover:border-primary font-code text-code-sm transition-colors ${
                      isSelected
                        ? "border-primary text-primary"
                        : "border-border text-on-surface"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </Card>
        </section>
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg("")} />
    </AppShell>
  );
}
