import { useState } from "react";
import { useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { Button, Card, Icon } from "../components/ui";

const SAMPLE_CONVERSATIONS = [
  { id: "conv-1", title: "How does authentication work?" },
  { id: "conv-2", title: "Database migration strategy" },
  { id: "conv-3", title: "Button component tokens" },
];

const CONTEXTUAL_SOURCES = [
  {
    id: "src-lib-auth",
    path: "src/lib/auth.ts",
    lines: "L18–42",
    description: "Session creation and HMAC-SHA256 token signing helpers.",
    snippet: "createSession(userID)\nverifyToken(cookie)",
  },
  {
    id: "src-middleware",
    path: "src/middleware.ts",
    lines: "L10–29",
    description: "Validates cookies on incoming requests and rejects unauthenticated traffic.",
    snippet: "requireSession(req)",
  },
  {
    id: "src-routes-auth",
    path: "src/routes/auth.ts",
    lines: "L14–36",
    description: "Login and logout HTTP endpoints binding session cookies.",
    snippet: "POST /api/auth/login",
  },
];

const SUGGESTED_QUESTIONS = [
  "How are rate limits enforced?",
  "Where is the database schema defined?",
  "Explain the build pipeline",
];

export function AskRepositoryPage() {
  const { repoId = "acme-platform" } = useParams();
  const [activeConvId, setActiveConvId] = useState("conv-1");
  const [openSourceId, setOpenSourceId] = useState("src-lib-auth");
  const [questionInput, setQuestionInput] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [userMessages, setUserMessages] = useState([]);

  const handleCopy = (key) => {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1500);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed) return;
    setUserMessages((prev) => [...prev, { id: `msg-${Date.now()}`, content: trimmed }]);
    setQuestionInput("");
  };

  const historySidebar = (
    <div className="flex flex-col gap-sm pt-md border-t border-border">
      <Button
        variant="primary"
        size="sm"
        onClick={() => setUserMessages([])}
        className="w-full"
      >
        <Icon name="add" className="text-[16px]" />
        <span>New conversation</span>
      </Button>

      <div className="flex flex-col gap-xs pt-xs">
        <span className="px-xs font-label text-label-sm uppercase text-text-secondary">
          CONVERSATION HISTORY
        </span>
        <ul className="flex flex-col gap-xs font-body text-body-sm">
          {SAMPLE_CONVERSATIONS.map((conv) => {
            const isActive = activeConvId === conv.id;
            return (
              <li key={conv.id}>
                <button
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  className={`w-full text-left px-sm py-xs rounded truncate transition-colors ${
                    isActive
                      ? "bg-surface-secondary/70 border border-border text-on-surface"
                      : "text-text-secondary hover:bg-surface-secondary/50 hover:text-on-surface"
                  }`}
                >
                  {conv.title}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );

  const sourcesRightPanel = (
    <aside
      aria-label="Cited sources"
      className="hidden xl:flex xl:w-80 xl:shrink-0 xl:flex-col bg-surface border-l border-border p-md gap-md"
    >
      <div className="flex items-center justify-between pb-sm border-b border-border">
        <span className="font-label text-label-sm uppercase text-text-secondary">
          CONTEXTUAL SOURCES
        </span>
        <span className="font-label text-label-md text-text-secondary">
          {CONTEXTUAL_SOURCES.length} files
        </span>
      </div>

      <div className="flex flex-col gap-sm">
        {CONTEXTUAL_SOURCES.map((source) => {
          const isOpen = openSourceId === source.id;
          return (
            <details
              key={source.id}
              id={source.id}
              open={isOpen}
              className="bg-background border border-border rounded-md p-sm group"
            >
              <summary
                onClick={(e) => {
                  e.preventDefault();
                  setOpenSourceId(isOpen ? null : source.id);
                }}
                className="flex items-center justify-between cursor-pointer list-none font-code text-code-sm text-on-surface"
              >
                <span className="inline-flex items-center gap-xs">
                  <Icon name="description" className="text-[15px] text-primary" />
                  {source.path}
                </span>
                <span className="text-text-secondary">{source.lines}</span>
              </summary>
              <div className="pt-sm mt-sm border-t border-border flex flex-col gap-xs">
                <p className="font-body text-body-sm text-text-secondary">
                  {source.description}
                </p>
                <pre className="p-sm rounded bg-surface border border-border font-code text-code-sm text-on-surface overflow-x-auto">
                  {source.snippet}
                </pre>
              </div>
            </details>
          );
        })}
      </div>
    </aside>
  );

  return (
    <AppShell
      mode="workspace"
      repoId={repoId}
      sidebarExtra={historySidebar}
      rightPanel={sourcesRightPanel}
    >
      <div className="flex-1 min-w-0 flex flex-col min-h-full">
        {/* Chat Header */}
        <header className="w-full bg-surface border-b border-border px-md md:px-xl py-md flex flex-wrap items-center justify-between gap-md">
          <div>
            <h1 className="font-headline text-headline-md text-on-surface">
              Ask Repository
            </h1>
            <p className="font-body text-body-sm text-text-secondary">
              Understand your codebase through natural language.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            <div className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-label text-label-md text-on-surface">
              <Icon name="folder_copy" className="text-[15px] text-primary" />
              <span>{repoId}</span>
            </div>
            <div className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
              <Icon name="account_tree" className="text-[15px] text-text-secondary" />
              <span>main</span>
            </div>
          </div>
        </header>

        {/* Thread + Composer */}
        <div className="flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto px-md md:px-xl py-lg gap-lg">
          <div className="flex flex-col gap-lg">
            {/* Initial Question */}
            <div className="flex justify-end">
              <div className="bg-surface border border-border rounded-md px-md py-sm max-w-xl shadow-[0_2px_8px_rgba(32,39,34,0.03)]">
                <p className="font-body text-body-md text-on-surface">
                  How does authentication work in this project?
                </p>
              </div>
            </div>

            {/* AI Response Card */}
            <Card as="article" variant="elevated" className="p-lg flex flex-col gap-md">
              <div className="flex flex-wrap items-center justify-between gap-sm pb-sm border-b border-border">
                <div className="flex items-center gap-xs">
                  <span className="w-6 h-6 rounded-sm bg-primary text-on-primary flex items-center justify-center shrink-0">
                    <Icon name="auto_awesome" className="text-[14px]" />
                  </span>
                  <span className="font-label text-label-md text-on-surface">AutoWiki</span>
                  <span className="font-body text-body-sm text-text-secondary">
                    · Grounded in 3 files
                  </span>
                </div>
                <div className="flex items-center gap-xs shrink-0">
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => handleCopy("answer")}
                    className="whitespace-nowrap"
                  >
                    <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                    <span>{copiedKey === "answer" ? "Copied" : "Copy answer"}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    className="text-text-secondary hover:text-on-surface whitespace-nowrap"
                  >
                    <Icon name="refresh" className="text-[14px]" />
                    <span>Regenerate</span>
                  </Button>
                </div>
              </div>

              <div className="flex flex-col gap-md font-body text-body-md text-on-surface">
                <p className="text-pretty">
                  Authentication is handled through the session management layer using signed HTTP-only cookies and edge-compatible token verification:
                </p>

                <ol className="flex flex-col gap-sm pl-md list-decimal text-body-md">
                  <li>
                    <strong className="font-title text-on-surface">User authentication:</strong>{" "}
                    Credentials are validated at{" "}
                    <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                      POST /api/auth/login
                    </span>{" "}
                    inside{" "}
                    <button
                      type="button"
                      onClick={() => setOpenSourceId("src-routes-auth")}
                      className="font-code text-code-sm text-primary underline underline-offset-2"
                    >
                      src/routes/auth.ts
                    </button>
                    .
                  </li>
                  <li>
                    <strong className="font-title text-on-surface">Session creation:</strong>{" "}
                    Upon login,{" "}
                    <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                      createSession(userId)
                    </span>{" "}
                    issues a 7-day record and signs the token in{" "}
                    <button
                      type="button"
                      onClick={() => setOpenSourceId("src-lib-auth")}
                      className="font-code text-code-sm text-primary underline underline-offset-2"
                    >
                      src/lib/auth.ts
                    </button>
                    .
                  </li>
                  <li>
                    <strong className="font-title text-on-surface">Token validation:</strong>{" "}
                    <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                      verifyToken()
                    </span>{" "}
                    checks the HMAC-SHA256 signature and expiration timestamp in constant time.
                  </li>
                  <li>
                    <strong className="font-title text-on-surface">Middleware authorization:</strong>{" "}
                    Protected routes pass through{" "}
                    <span className="font-code text-code-sm bg-surface-secondary px-xs rounded-sm">
                      requireSession()
                    </span>{" "}
                    in{" "}
                    <button
                      type="button"
                      onClick={() => setOpenSourceId("src-middleware")}
                      className="font-code text-code-sm text-primary underline underline-offset-2"
                    >
                      src/middleware.ts
                    </button>{" "}
                    before handlers run.
                  </li>
                </ol>

                <div className="bg-surface-secondary/40 border border-border rounded-md overflow-hidden">
                  <div className="px-md py-xs border-b border-border bg-surface-secondary/70 flex items-center justify-between">
                    <span className="font-code text-code-sm text-text-secondary">
                      src/middleware.ts
                    </span>
                    <Button variant="secondary" size="xs" onClick={() => handleCopy("snippet")}>
                      <Icon name="content_copy" className="text-[14px] text-text-secondary" />
                      <span>{copiedKey === "snippet" ? "Copied" : "Copy"}</span>
                    </Button>
                  </div>
                  <pre className="p-md font-code text-code-sm text-on-surface overflow-x-auto">
{`export async function requireSession(req: Request) {
  const token = parseCookie(req.headers.get("cookie"))
  const session = await verifyToken(token)
  if (!session) throw new UnauthorizedError()
  return session
}`}
                  </pre>
                </div>
              </div>

              <div className="pt-sm border-t border-border flex flex-col gap-xs">
                <span className="font-label text-label-sm uppercase text-text-secondary">
                  CITED SOURCES
                </span>
                <div className="flex flex-wrap items-center gap-xs">
                  {CONTEXTUAL_SOURCES.map((source) => (
                    <button
                      key={source.id}
                      type="button"
                      onClick={() => setOpenSourceId(source.id)}
                      className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-surface-secondary border border-border hover:border-primary font-code text-code-sm text-primary transition-colors"
                    >
                      <Icon name="description" className="text-[14px]" />
                      {source.path}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {/* User-typed messages during local UI interaction */}
            {userMessages.map((msg) => (
              <div key={msg.id} className="flex justify-end">
                <div className="bg-surface border border-border rounded-md px-md py-sm max-w-xl shadow-[0_2px_8px_rgba(32,39,34,0.03)]">
                  <p className="font-body text-body-md text-on-surface">{msg.content}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Suggested Questions & Composer */}
          <section aria-label="Message composer" className="flex flex-col gap-sm pt-sm">
            <div className="flex flex-wrap items-center gap-xs">
              <span className="font-label text-label-sm uppercase text-text-secondary mr-xs">
                SUGGESTED
              </span>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuestionInput(q)}
                  className="px-sm py-xs rounded-full bg-surface border border-border hover:border-sage font-body text-body-sm text-on-surface transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleSubmit}
              className="bg-surface border border-border rounded-md p-md shadow-[0_4px_16px_-4px_rgba(32,39,34,0.05)] focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-colors duration-state-change"
            >
              <label htmlFor="ask-input" className="sr-only">
                Ask anything about your codebase
              </label>
              <textarea
                id="ask-input"
                rows={3}
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    handleSubmit(e);
                  }
                }}
                placeholder="Ask anything about your codebase..."
                className="w-full bg-transparent border-none p-0 resize-none font-body text-body-md text-on-surface placeholder:text-text-secondary focus:ring-0"
              />

              <div className="flex flex-wrap items-center justify-between gap-sm pt-sm mt-sm border-t border-border">
                <div className="flex items-center gap-xs font-body text-body-sm text-text-secondary">
                  <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                  <span>
                    Context: <span className="font-code text-code-sm text-on-surface">{repoId}</span> (main · 142 files)
                  </span>
                </div>

                <div className="flex items-center gap-sm">
                  <span className="hidden sm:inline font-code text-code-sm text-text-secondary">
                    ⌘ ↵ to send
                  </span>
                  <Button type="submit" variant="primary" size="xs">
                    <span>Send</span>
                    <Icon name="arrow_upward" className="text-[16px]" />
                  </Button>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
