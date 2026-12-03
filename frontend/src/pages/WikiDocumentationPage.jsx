import { useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, DropdownMenu, Icon, SearchInput, Toast } from "../components/ui";

const WIKI_CATEGORIES = [
  {
    id: "getting-started",
    label: "Getting Started",
    items: ["Quickstart", "Environment setup"],
  },
  {
    id: "architecture",
    label: "Architecture",
    items: ["System overview", "Request lifecycle"],
  },
  {
    id: "authentication",
    label: "Authentication",
    defaultOpen: true,
    items: ["Session management", "Middleware guards", "Token signing"],
  },
  {
    id: "database",
    label: "Database",
    items: ["Schema & models", "Migrations"],
  },
  {
    id: "api-reference",
    label: "API Reference",
    items: ["Sessions endpoints", "Webhooks"],
  },
  {
    id: "components",
    label: "Components",
    items: ["Button", "Navigation"],
  },
  {
    id: "deployment",
    label: "Deployment",
    items: ["Build pipeline"],
  },
];

export function WikiDocumentationPage() {
  const { repoId = "acme-platform" } = useParams();
  const [wikiSearch, setWikiSearch] = useState("");
  const [openCategories, setOpenCategories] = useState({ authentication: true });
  const [activeWikiSubItem, setActiveWikiSubItem] = useState("Session management");
  const [activeTocId, setActiveTocId] = useState("overview");
  const [copiedId, setCopiedId] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  const query = wikiSearch.trim().toLowerCase();

  const toggleCategory = (id) => {
    setOpenCategories((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyCode = (blockId) => {
    setCopiedId(blockId);
    setTimeout(() => setCopiedId(""), 1500);
  };

  const wikiSidebarExtra = (
    <div className="flex flex-col gap-md pt-md border-t border-border">
      <SearchInput
        value={wikiSearch}
        onChange={setWikiSearch}
        placeholder="Search wiki..."
        ariaLabel="Search wiki pages"
        surface="background"
      />
      <nav aria-label="Wiki navigation" className="flex flex-col gap-xs font-body text-body-sm">
        {WIKI_CATEGORIES.filter(
          (cat) => !query || cat.label.toLowerCase().includes(query)
        ).map((cat) => {
          const isOpen = Boolean(openCategories[cat.id]);
          return (
            <div key={cat.id}>
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                aria-expanded={isOpen}
                className={`w-full flex items-center justify-between px-sm py-xs rounded font-label text-label-md text-left ${
                  cat.id === "authentication"
                    ? "bg-surface-secondary text-on-surface"
                    : "text-text-secondary hover:bg-surface-secondary/60 hover:text-on-surface"
                }`}
              >
                <span className={cat.id === "authentication" ? "text-primary" : ""}>
                  {cat.label}
                </span>
                <Icon
                  name={isOpen ? "expand_more" : "chevron_right"}
                  className={`text-[16px] ${cat.id === "authentication" ? "text-primary" : ""}`}
                />
              </button>
              {isOpen && (
                <ul
                  className={`pl-md flex flex-col gap-xs mt-xs border-l ml-sm ${
                    cat.id === "authentication" ? "border-primary/40" : "border-border"
                  }`}
                >
                  {cat.items.map((item) => (
                    <li key={item}>
                      <a
                        href="#overview"
                        onClick={() => setActiveWikiSubItem(item)}
                        className={`block px-sm py-xs rounded ${
                          activeWikiSubItem === item
                            ? "bg-surface-secondary/70 text-on-surface font-label text-label-md"
                            : "text-text-secondary hover:text-on-surface"
                        }`}
                      >
                        {item}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      sidebarExtra={wikiSidebarExtra}
      breadcrumbs={[
        { label: repoId, to: `/repos/${repoId}`, mono: true },
        { label: "Wiki", to: `/repos/${repoId}/wiki` },
        { label: "Authentication" },
      ]}
      headerActions={
        <>
          <Button to={`/repos/${repoId}/files`} variant="secondary" size="xs">
            <Icon name="code" className="text-[15px] text-text-secondary" />
            <span>Open source file</span>
          </Button>
          <DropdownMenu
            menuWidthClass="w-48"
            items={[
              { value: "markdown", label: "Export Markdown", shortcut: "⌘M" },
              { value: "pdf", label: "Export PDF", shortcut: "⌘P" },
            ]}
            onSelect={(item) => {
              setToastMsg(`Preparing ${item.label}...`);
              setTimeout(() => setToastMsg(""), 2400);
            }}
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
      <div className="max-w-6xl w-full mx-auto px-md md:px-xl py-xl flex flex-col xl:flex-row gap-2xl items-start">
        <article id="top" className="flex-1 min-w-0 max-w-3xl flex flex-col gap-xl">
          <header className="pb-lg border-b border-border flex flex-col gap-sm">
            <div className="flex flex-wrap items-center gap-sm font-label text-label-sm uppercase text-text-secondary">
              <span className="inline-flex items-center gap-xs text-primary">
                <Icon name="auto_awesome" className="text-[15px]" />
                AI-GENERATED WIKI
              </span>
              <span aria-hidden="true">·</span>
              <span>LAST GENERATED 2 HOURS AGO</span>
            </div>

            <h1 className="font-display text-display-md-mobile md:text-display-md text-on-surface">
              Authentication
            </h1>

            <p className="font-body text-body-lg text-text-secondary text-pretty">
              Understand how authentication and session management work throughout the application.
            </p>
          </header>

          <section id="overview" className="flex flex-col gap-md scroll-mt-lg">
            <h2 className="font-headline text-headline-md text-on-surface">Overview</h2>
            <p className="font-body text-body-md text-on-surface leading-relaxed text-pretty">
              <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                {repoId}
              </span>{" "}
              uses stateless, HMAC-signed HTTP-only cookies backed by an encrypted session store. Every request is verified before reaching route handlers in{" "}
              <a
                href="#related-files"
                className="text-primary underline decoration-border underline-offset-4 hover:decoration-primary"
              >
                API Reference
              </a>
              .
            </p>

            <aside className="bg-surface-secondary border border-border rounded-md p-md flex items-start gap-md">
              <Icon name="info" className="text-[20px] text-primary mt-0.5 shrink-0" />
              <div className="flex flex-col gap-xs">
                <p className="font-label text-label-md text-on-surface">
                  Edge-compatible verification
                </p>
                <p className="font-body text-body-sm text-text-secondary">
                  Session signatures use Web Crypto APIs so{" "}
                  <span className="font-code text-code-sm text-on-surface">
                    requireSession()
                  </span>{" "}
                  runs cleanly across edge runtimes.
                </p>
              </div>
            </aside>
          </section>

          <section id="auth-flow" className="flex flex-col gap-md scroll-mt-lg">
            <h2 className="font-headline text-headline-md text-on-surface">
              Authentication flow
            </h2>
            <p className="font-body text-body-md text-on-surface text-pretty">
              When a user signs in, the API issues a signed token, stores its fingerprint in the session table, and attaches an HTTP-only cookie to the response.
            </p>

            <Card variant="plain" className="overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-secondary/60 font-label text-label-sm uppercase text-text-secondary">
                    <th className="px-md py-sm">File</th>
                    <th className="px-md py-sm">Responsibility</th>
                    <th className="px-md py-sm text-right">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-body text-body-sm">
                  <tr>
                    <td className="px-md py-sm font-code text-code-sm text-on-surface">
                      src/lib/auth.ts
                    </td>
                    <td className="px-md py-sm text-text-secondary">
                      Session creation &amp; HMAC token signing
                    </td>
                    <td className="px-md py-sm text-right">
                      <a href="#session-creation" className="font-label text-label-md text-primary hover:underline">
                        View
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-md py-sm font-code text-code-sm text-on-surface">
                      src/lib/middleware.ts
                    </td>
                    <td className="px-md py-sm text-text-secondary">
                      Request verification &amp; route guards
                    </td>
                    <td className="px-md py-sm text-right">
                      <a href="#session-validation" className="font-label text-label-md text-primary hover:underline">
                        View
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-md py-sm font-code text-code-sm text-on-surface">
                      src/lib/session.ts
                    </td>
                    <td className="px-md py-sm text-text-secondary">
                      Encrypted session persistence &amp; revocation
                    </td>
                    <td className="px-md py-sm text-right">
                      <a href="#related-files" className="font-label text-label-md text-primary hover:underline">
                        View
                      </a>
                    </td>
                  </tr>
                </tbody>
              </table>
            </Card>
          </section>

          <section id="session-creation" className="flex flex-col gap-md scroll-mt-lg">
            <div className="flex items-center justify-between gap-md">
              <h2 className="font-headline text-headline-md text-on-surface">
                Session creation
              </h2>
              <span className="font-code text-code-sm text-text-secondary">
                src/lib/auth.ts:18
              </span>
            </div>

            <div className="flex items-center gap-xs font-code text-code-md text-on-surface">
              <span className="text-primary">&gt;_</span>
              <span>createSession(userID: string): Promise&lt;SessionToken&gt;</span>
            </div>

            <p className="font-body text-body-md text-on-surface text-pretty">
              Generates a cryptographically random session identifier, binds it to the user record with a 7-day expiration window, and returns a signed token ready for cookie serialization.
            </p>

            <Card variant="plain" className="overflow-hidden">
              <div className="px-md py-xs border-b border-border bg-surface-secondary/50 flex items-center justify-between">
                <span className="font-code text-code-sm text-text-secondary">
                  src/lib/auth.ts
                </span>
                <Button variant="secondary" size="xs" onClick={() => handleCopyCode("creation")}>
                  <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                  <span>{copiedId === "creation" ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              <pre className="p-md font-code text-code-sm text-on-surface overflow-x-auto bg-surface-secondary/30">
{`export async function createSession(userID: string) {
  const session = await db.sessions.insert({
    userId: userID,
    expiresAt: Date.now() + SEVEN_DAYS_MS,
  })
  return signToken(session.id)
}`}
              </pre>
            </Card>
          </section>

          <section id="session-validation" className="flex flex-col gap-md scroll-mt-lg">
            <div className="flex items-center justify-between gap-md">
              <h2 className="font-headline text-headline-md text-on-surface">
                Session validation
              </h2>
              <span className="font-code text-code-sm text-text-secondary">
                src/lib/middleware.ts:12
              </span>
            </div>

            <div className="flex items-center gap-xs font-code text-code-md text-on-surface">
              <span className="text-primary">&gt;_</span>
              <span>requireSession(request: Request): Promise&lt;SessionContext&gt;</span>
            </div>

            <p className="font-body text-body-md text-on-surface text-pretty">
              Reads the incoming{" "}
              <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                aw_session
              </span>{" "}
              cookie, verifies its signature in constant time, and rejects expired or revoked tokens with an HTTP 401 response.
            </p>

            <Card variant="plain" className="overflow-hidden">
              <div className="px-md py-xs border-b border-border bg-surface-secondary/50 flex items-center justify-between">
                <span className="font-code text-code-sm text-text-secondary">
                  src/lib/middleware.ts
                </span>
                <Button variant="secondary" size="xs" onClick={() => handleCopyCode("validation")}>
                  <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                  <span>{copiedId === "validation" ? "Copied" : "Copy"}</span>
                </Button>
              </div>
              <pre className="p-md font-code text-code-sm text-on-surface overflow-x-auto bg-surface-secondary/30">
{`export async function requireSession(request: Request) {
  const cookie = request.headers.get("cookie")
  const verified = await verifyToken(cookie)
  if (!verified) throw new UnauthorizedError()
  return verified
}`}
              </pre>
            </Card>
          </section>

          <section id="related-files" className="flex flex-col gap-md pt-md border-t border-border scroll-mt-lg">
            <h2 className="font-headline text-headline-md text-on-surface">
              Related files
            </h2>
            <div className="flex flex-wrap gap-sm">
              {["src/lib/auth.ts", "src/lib/middleware.ts", "src/routes/api.ts"].map((file) => (
                <a
                  key={file}
                  href="#session-creation"
                  className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-surface border border-border hover:border-primary font-code text-code-sm text-on-surface transition-colors"
                >
                  <Icon name="description" className="text-[15px] text-primary" />
                  {file}
                </a>
              ))}
            </div>

            <nav aria-label="Wiki pagination" className="grid grid-cols-1 sm:grid-cols-2 gap-md pt-md">
              <a
                href="#overview"
                className="bg-surface border border-border rounded-md p-md hover:border-sage transition-colors flex flex-col gap-xs"
              >
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  PREVIOUS
                </span>
                <span className="font-title text-title-md text-on-surface inline-flex items-center gap-xs">
                  <Icon name="arrow_back" className="text-[16px]" />
                  Architecture
                </span>
              </a>
              <a
                href="#overview"
                className="bg-surface border border-border rounded-md p-md hover:border-sage transition-colors flex flex-col items-end text-right gap-xs"
              >
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  NEXT
                </span>
                <span className="font-title text-title-md text-on-surface inline-flex items-center gap-xs">
                  Database
                  <Icon name="arrow_forward" className="text-[16px]" />
                </span>
              </a>
            </nav>
          </section>
        </article>

        {/* Right Table of Contents */}
        <aside className="hidden xl:block w-56 shrink-0 sticky top-lg">
          <div className="flex flex-col gap-sm border-l border-border pl-md">
            <span className="font-label text-label-sm uppercase text-text-secondary">
              ON THIS PAGE
            </span>
            <nav aria-label="Table of contents" className="flex flex-col gap-xs font-body text-body-sm">
              {[
                { id: "overview", label: "Overview" },
                { id: "auth-flow", label: "Authentication flow" },
                { id: "session-creation", label: "Session creation" },
                { id: "session-validation", label: "Session validation" },
                { id: "related-files", label: "Related files" },
              ].map((toc) => (
                <a
                  key={toc.id}
                  href={`#${toc.id}`}
                  onClick={() => setActiveTocId(toc.id)}
                  className={`py-xs transition-colors ${
                    activeTocId === toc.id
                      ? "text-primary font-label text-label-md"
                      : "text-text-secondary hover:text-on-surface"
                  }`}
                >
                  {toc.label}
                </a>
              ))}
            </nav>
          </div>
        </aside>
      </div>

      <Toast message={toastMsg} onDismiss={() => setToastMsg("")} />
    </AppShell>
  );
}
