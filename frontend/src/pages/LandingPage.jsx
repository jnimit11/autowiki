import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { consumePostAuthRedirect, useAuth } from "../context/AuthContext";
import { sanitizePostAuthRedirect } from "../utils/authRedirect";
import { MarketingNavbar } from "../components/layout/MarketingNavbar";
import { MarketingFooter } from "../components/layout/MarketingFooter";
import { Button, Card, Icon, SearchInput, StatusBadge } from "../components/ui";

const PREVIEW_DOCS = {
  auth: {
    eyebrow: "AUTHENTICATION · src/lib/auth.ts",
    title: "Sessions that just work.",
    summary:
      "Handles the full lifecycle of user sessions, from creation through secure validation.",
    signature: "createSession(userId)",
    fnDesc:
      "Creates a new session for the specified user and returns a signed session token.",
    code: "const session = await createSession(\n  user.id\n)",
  },
  middleware: {
    eyebrow: "SECURITY · src/lib/middleware.ts",
    title: "Every request, verified.",
    summary:
      "Validates incoming session cookies and enforces route-level permissions before handlers run.",
    signature: "requireSession(request)",
    fnDesc:
      "Parses the signed cookie header and attaches the authenticated user context.",
    code: 'export async function requireSession(req: Request) {\n  return verifyToken(req.headers.get("cookie"))\n}',
  },
  button: {
    eyebrow: "UI PRIMITIVES · src/components/Button.tsx",
    title: "Consistent actions everywhere.",
    summary:
      "Accessible button component supporting primary, secondary, and ghost variants.",
    signature: '<Button variant="primary" />',
    fnDesc:
      "Renders a keyboard-focusable action with standardized padding and state transitions.",
    code: '<Button variant="primary" size="md">\n  Connect GitHub\n</Button>',
  },
  navigation: {
    eyebrow: "LAYOUT · src/components/Navigation.tsx",
    title: "Calm top-level orientation.",
    summary:
      "Responsive header bar linking product sections and primary onboarding actions.",
    signature: "<Navigation items={links} />",
    fnDesc: "Displays brand mark, centered section links, and mobile menu drawer.",
    code: '<Navigation\n  brand="autowiki."\n  ctaLabel="Open workspace"\n/>',
  },
  package: {
    eyebrow: "CONFIGURATION · package.json",
    title: "Project dependencies & scripts.",
    summary:
      "Defines the workspace runtime, TypeScript configuration, and build pipeline.",
    signature: "npm run build",
    fnDesc:
      "Compiles application bundles and runs static type checks across packages.",
    code: '{\n  "name": "acme-platform",\n  "private": true\n}',
  },
};

const PREVIEW_FILES = [
  { key: "button", name: "Button.tsx", tag: "component", icon: "description", folder: "components" },
  { key: "navigation", name: "Navigation.tsx", tag: "component", icon: "description", folder: "components" },
  { key: "auth", name: "auth.ts", tag: "createSession", icon: "description", folder: "lib" },
  { key: "middleware", name: "middleware.ts", tag: "function", icon: "description", folder: "lib" },
  { key: "package", name: "package.json", tag: "config", icon: "settings", folder: "root" },
];

export function LandingPage() {
  const {
    isAuthenticated,
    isLoading,
    loginWithGitHub,
    error: authApiError,
    sessionNotice,
    clearSessionNotice,
    refreshSession,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [oauthError, setOauthError] = useState(null);

  const [activeNavSection, setActiveNavSection] = useState("getting-started");
  const [selectedDocKey, setSelectedDocKey] = useState("auth");
  const [fileQuery, setFileQuery] = useState("");
  const [copied, setCopied] = useState(false);

  const activeDoc = PREVIEW_DOCS[selectedDocKey] || PREVIEW_DOCS.auth;
  const normalizedQuery = fileQuery.trim().toLowerCase();

  useEffect(() => {
    const callbackError = searchParams.get("authError");
    if (callbackError) {
      setOauthError(callbackError);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("authError");
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (isAuthenticated) {
      const target = consumePostAuthRedirect();
      if (target) {
        navigate(target, { replace: true });
      }
    }
  }, [isAuthenticated, navigate]);

  const intendedDestination = sanitizePostAuthRedirect(location.state?.from, {
    fallback: "/dashboard",
  });

  const handleConnectGitHub = () => {
    if (isAuthenticated) {
      navigate(intendedDestination);
      return;
    }
    loginWithGitHub(intendedDestination);
  };

  const bannerMessage =
    oauthError ||
    authApiError ||
    sessionNotice ||
    (location.state?.authRequired && !isLoading && !isAuthenticated
      ? "Sign in with GitHub to access your repositories and workspace."
      : null);

  const isErrorBanner = Boolean(oauthError || authApiError);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const previewNavItems = [
    { id: "getting-started", label: "Getting started", icon: "bolt", docKey: "auth" },
    { id: "api-reference", label: "API reference", icon: "code", docKey: "middleware" },
    { id: "authentication", label: "Authentication", icon: "lock", docKey: "auth" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background font-body antialiased">
      <MarketingNavbar onAuthAction={handleConnectGitHub} />

      <main id="top" className="flex-1">
        {bannerMessage && (
          <div className="max-w-3xl mx-auto px-md md:px-2xl pt-lg">
            <div
              role="alert"
              className={`flex items-center justify-between gap-md px-md py-sm rounded-md border ${
                isErrorBanner
                  ? "bg-error-container border-error/30 text-on-error-container"
                  : "bg-surface border-border text-on-surface shadow-card"
              }`}
            >
              <div className="flex items-center gap-sm min-w-0">
                <Icon
                  name={isErrorBanner ? "error" : "info"}
                  className={`text-[18px] shrink-0 ${
                    isErrorBanner ? "text-error" : "text-primary"
                  }`}
                />
                <span className="font-body text-body-sm">{bannerMessage}</span>
              </div>
              <div className="flex items-center gap-xs shrink-0">
                {authApiError && (
                  <Button variant="secondary" size="xs" onClick={refreshSession}>
                    Retry
                  </Button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss notice"
                  onClick={() => {
                    setOauthError(null);
                    clearSessionNotice();
                    if (location.state?.authRequired) {
                      navigate(location.pathname, { replace: true, state: null });
                    }
                  }}
                  className="text-text-secondary hover:text-on-surface p-xs rounded"
                >
                  <Icon name="close" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-md md:px-2xl pt-2xl md:pt-3xl pb-2xl text-center">
          <div className="max-w-3xl mx-auto flex flex-col items-center gap-lg">
            <span className="font-label text-label-sm uppercase text-text-secondary inline-flex items-center gap-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-sage" aria-hidden="true" />
              YOUR CODEBASE, FINALLY EXPLAINED
            </span>

            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
              Every repo has a story.
              <br />
              <span className="text-sage">Get the whole picture.</span>
            </h1>

            <p className="font-body text-body-md md:text-body-lg text-text-secondary max-w-xl text-pretty">
              AutoWiki turns your GitHub repository into a living, searchable wiki.
              Understand the code, find what matters, and share the context your team needs.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-md pt-xs">
              <Button variant="primary" size="lg" onClick={handleConnectGitHub} className="gap-sm">
                <Icon name="account_tree" className="text-[18px]" />
                <span>{isAuthenticated ? "Open dashboard" : "Connect GitHub"}</span>
                <Icon name="arrow_forward" className="text-[18px]" />
              </Button>

              <Button href="#product" variant="tertiary" size="md">
                <span>Explore the product</span>
                <Icon name="arrow_forward" className="text-[18px]" />
              </Button>
            </div>

            <ul className="flex flex-wrap items-center justify-center gap-md pt-xs font-body text-body-sm text-text-secondary">
              <li className="inline-flex items-center gap-xs">
                <Icon name="check_circle" className="text-[15px] text-success" />
                Read-only access
              </li>
              <li aria-hidden="true" className="text-border">·</li>
              <li>Setup in seconds</li>
              <li aria-hidden="true" className="text-border">·</li>
              <li>Always in sync</li>
            </ul>
          </div>
        </section>

        {/* Product Preview Mockup */}
        <section id="product" className="max-w-7xl mx-auto px-md md:px-2xl pb-2xl">
          <div className="max-w-6xl mx-auto bg-surface border border-border rounded-lg shadow-[0_16px_40px_-12px_rgba(32,39,34,0.08)] overflow-hidden">
            {/* Browser Window Chrome */}
            <div className="px-md py-sm border-b border-border bg-surface flex items-center justify-between gap-md">
              <div className="flex items-center gap-md">
                <div className="flex items-center gap-xs" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-border" />
                  <span className="w-2.5 h-2.5 rounded-full bg-border" />
                  <span className="w-2.5 h-2.5 rounded-full bg-border" />
                </div>
                <span className="font-code text-code-sm text-text-secondary">
                  autowiki / acme-platform
                </span>
              </div>
              <div className="flex items-center gap-sm">
                <StatusBadge variant="success">Synced</StatusBadge>
                <span className="w-7 h-7 rounded-full bg-surface-secondary border border-border flex items-center justify-center font-label text-label-md text-primary">
                  A
                </span>
              </div>
            </div>

            {/* App Workspace Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Sidebar Preview */}
              <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-border p-md flex flex-col justify-between gap-lg bg-surface">
                <div className="flex flex-col gap-lg">
                  <div className="flex items-center justify-between p-sm rounded bg-background border border-border">
                    <div className="flex items-center gap-sm min-w-0">
                      <span className="w-7 h-7 rounded bg-surface border border-border flex items-center justify-center text-on-surface shrink-0">
                        <Icon name="account_tree" className="text-[16px]" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-label text-label-md text-on-surface truncate">
                          acme-platform
                        </p>
                        <p className="font-code text-code-sm text-text-secondary">
                          main · 2h ago
                        </p>
                      </div>
                    </div>
                    <Icon name="expand_more" className="text-[16px] text-text-secondary shrink-0" />
                  </div>

                  <div className="flex flex-col gap-xs">
                    <span className="px-sm font-label text-label-sm uppercase text-text-secondary">
                      YOUR WIKI
                    </span>
                    <nav aria-label="Documentation sections" className="flex flex-col gap-xs">
                      {previewNavItems.map((item) => {
                        const isActive = activeNavSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveNavSection(item.id);
                              setSelectedDocKey(item.docKey);
                            }}
                            className={`flex items-center gap-sm w-full px-sm py-xs rounded font-label text-label-md text-left transition-colors duration-state-change ${
                              isActive
                                ? "bg-surface-secondary text-on-surface"
                                : "text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface"
                            }`}
                          >
                            <Icon
                              name={item.icon}
                              className={`text-[16px] ${isActive ? "text-primary" : ""}`}
                            />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </nav>
                  </div>
                </div>

                <div className="pt-md border-t border-border flex items-start gap-sm">
                  <Icon name="check_circle" className="text-[18px] text-success mt-0.5 shrink-0" />
                  <div>
                    <p className="font-label text-label-md text-on-surface">All caught up</p>
                    <p className="font-body text-body-sm text-text-secondary">
                      Index updated 2h ago
                    </p>
                  </div>
                </div>
              </aside>

              {/* Main Workspace Pane */}
              <div className="lg:col-span-9 p-md md:p-lg bg-background/50 flex flex-col gap-md">
                <div className="flex items-center justify-between gap-md">
                  <div className="flex items-center gap-xs font-code text-code-sm text-text-secondary">
                    <span>acme-platform</span>
                    <span aria-hidden="true">&gt;</span>
                    <span className="text-on-surface">Overview</span>
                  </div>
                  <Button variant="secondary" size="xs">
                    <Icon name="download" className="text-[15px] text-text-secondary" />
                    <span>Export</span>
                    <Icon name="expand_more" className="text-[15px] text-text-secondary" />
                  </Button>
                </div>

                {/* Indexing Progress Card */}
                <Card variant="plain" className="p-md flex flex-col gap-sm">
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
                          142 files understood across 8 directories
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
                  <div className="flex items-center justify-between text-body-sm text-text-secondary pt-xs">
                    <span className="inline-flex items-center gap-xs">
                      <Icon name="check_circle" className="text-[15px] text-success" />
                      Up to date with <span className="font-code text-code-sm text-on-surface">main</span>
                    </span>
                    <span>Updated 2 hours ago</span>
                  </div>
                </Card>

                {/* File Explorer & AI Doc Preview */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-md">
                  <div className="md:col-span-5 bg-surface border border-border rounded-md p-md flex flex-col gap-md">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-xs">
                        <Icon name="folder" className="text-[16px] text-on-surface" />
                        <h3 className="font-label text-label-lg text-on-surface">
                          File explorer
                        </h3>
                      </div>
                      <span className="font-label text-label-md text-text-secondary tabular-nums">
                        142 files
                      </span>
                    </div>

                    <SearchInput
                      value={fileQuery}
                      onChange={setFileQuery}
                      placeholder="Search files & symbols"
                      shortcut="⌘ K"
                    />

                    <ul className="flex flex-col gap-xs font-body text-body-sm">
                      <li className="flex items-center gap-xs px-xs py-xs text-on-surface">
                        <Icon name="keyboard_arrow_down" className="text-[15px] text-text-secondary" />
                        <Icon name="folder_open" className="text-[15px] text-sage" />
                        <span>src</span>
                      </li>
                      {["components", "lib"].map((folder) => {
                        const folderFiles = PREVIEW_FILES.filter(
                          (f) =>
                            f.folder === folder &&
                            (!normalizedQuery ||
                              f.name.toLowerCase().includes(normalizedQuery))
                        );
                        if (normalizedQuery && folderFiles.length === 0) {
                          return null;
                        }
                        return (
                          <li key={folder} className="pl-md flex flex-col gap-xs">
                            <div className="flex items-center gap-xs px-xs py-xs text-text-secondary">
                              <Icon name="keyboard_arrow_down" className="text-[15px]" />
                              <Icon name="folder" className="text-[15px] text-sage" />
                              <span>{folder}</span>
                            </div>
                            <ul className="pl-md flex flex-col gap-xs">
                              {folderFiles.map((file) => {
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
                                          name={file.icon}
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
                          </li>
                        );
                      })}
                      {PREVIEW_FILES.filter(
                        (f) =>
                          f.folder === "root" &&
                          (!normalizedQuery ||
                            f.name.toLowerCase().includes(normalizedQuery))
                      ).map((file) => {
                        const isActive = selectedDocKey === file.key;
                        return (
                          <li key={file.key} className="pl-md">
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
                                <Icon name={file.icon} className="text-[15px]" />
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
                  </div>

                  {/* AI Documentation Card */}
                  <article className="md:col-span-7 bg-surface border border-border rounded-md p-md md:p-lg flex flex-col justify-between gap-md">
                    <div className="flex flex-col gap-md">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-xs">
                          <Icon name="auto_awesome" className="text-[16px] text-primary" />
                          <span className="font-label text-label-lg text-on-surface">
                            AI documentation
                          </span>
                        </div>
                        <Button variant="secondary" size="xs" onClick={handleCopy}>
                          <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                          <span>{copied ? "Copied" : "Copy"}</span>
                        </Button>
                      </div>

                      <div className="border-t border-border pt-md flex flex-col gap-xs">
                        <span className="font-label text-label-sm uppercase text-text-secondary">
                          {activeDoc.eyebrow}
                        </span>
                        <h3 className="font-headline text-headline-md text-on-surface">
                          {activeDoc.title}
                        </h3>
                        <p className="font-body text-body-sm text-text-secondary">
                          {activeDoc.summary}
                        </p>
                      </div>

                      <div className="flex flex-col gap-xs pt-xs">
                        <div className="font-code text-code-md text-on-surface flex items-center gap-xs">
                          <span className="text-primary">&gt;_</span>
                          <span>{activeDoc.signature}</span>
                        </div>
                        <p className="font-body text-body-sm text-text-secondary">
                          {activeDoc.fnDesc}
                        </p>
                        <pre className="bg-surface-secondary border border-border rounded p-md font-code text-code-sm text-on-surface overflow-x-auto">
                          {activeDoc.code}
                        </pre>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-sm border-t border-border text-text-secondary font-body text-body-sm">
                      <span className="inline-flex items-center gap-xs">
                        <Icon name="auto_awesome" className="text-[14px] text-sage" />
                        Generated from your code
                      </span>
                      <span>Updated on latest commit</span>
                    </div>
                  </article>
                </div>

                <div className="flex items-center justify-between text-body-sm text-text-secondary pt-xs">
                  <span className="inline-flex items-center gap-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                    Indexing is automatic
                  </span>
                  <span>Markdown · PDF export</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section Divider */}
        <div className="max-w-7xl mx-auto px-md md:px-2xl py-lg flex items-center justify-center gap-md">
          <span className="w-8 h-px bg-border" aria-hidden="true" />
          <span className="font-label text-label-sm uppercase text-text-secondary">
            YOUR REPOSITORY, AT A GLANCE
          </span>
          <span className="w-8 h-px bg-border" aria-hidden="true" />
        </div>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-md md:px-2xl py-2xl border-t border-border">
          <div id="features" className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-start">
            <div className="lg:col-span-3">
              <h2 className="font-display text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance">
                From first clone to
                <br />
                <span className="text-sage">full understanding.</span>
              </h2>
            </div>

            <div className="lg:col-span-9 grid grid-cols-1 md:grid-cols-3 gap-xl">
              <div className="flex flex-col gap-xs">
                <span className="font-code text-code-sm text-text-secondary">01</span>
                <h3 className="font-title text-title-md text-on-surface">
                  Every file, accounted for.
                </h3>
                <p className="font-body text-body-sm text-text-secondary text-pretty">
                  See indexing progress and know exactly what AutoWiki understands.
                </p>
              </div>

              <div className="flex flex-col gap-xs">
                <span className="font-code text-code-sm text-text-secondary">02</span>
                <h3 className="font-title text-title-md text-on-surface">
                  Answers, not scavenger hunts.
                </h3>
                <p className="font-body text-body-sm text-text-secondary text-pretty">
                  Search files, functions, and classes in plain language.
                </p>
              </div>

              <div className="flex flex-col gap-xs">
                <span className="font-code text-code-sm text-text-secondary">03</span>
                <h3 className="font-title text-title-md text-on-surface">
                  Docs that go where you go.
                </h3>
                <p className="font-body text-body-sm text-text-secondary text-pretty">
                  Copy generated documentation or export the complete wiki.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section id="early-access" className="max-w-7xl mx-auto px-md md:px-2xl pb-3xl">
          <Card
            variant="filled"
            className="p-lg md:p-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-lg"
          >
            <div className="flex items-start md:items-center gap-md">
              <div className="w-11 h-11 rounded bg-surface border border-border flex items-center justify-center text-primary shrink-0">
                <Icon name="menu_book" className="text-[20px]" />
              </div>
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Make your next repo feel familiar.
                </h2>
                <p className="font-body text-body-sm text-text-secondary mt-xs">
                  Connect GitHub and let your code introduce itself.
                </p>
              </div>
            </div>

            <Button variant="primary" size="lg" onClick={handleConnectGitHub} className="gap-sm shrink-0">
              <span>{isAuthenticated ? "Open dashboard" : "Get early access"}</span>
              <Icon name="arrow_forward" className="text-[18px]" />
            </Button>
          </Card>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
