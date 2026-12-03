import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { reposApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { formatDateTime, formatRelativeTime } from "../utils/date";
import { AppShell } from "../components/layout/AppShell";
import {
  Button,
  Card,
  Icon,
  MarkdownRenderer,
  StatusBadge,
  Toast,
} from "../components/ui";

const SUGGESTED_QUESTIONS = [
  "Give me an overview of this repository's architecture",
  "How are authentication and routes implemented?",
  "Where are environment variables and setup configured?",
];

export function AskRepositoryPage() {
  const { repoId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { loginWithGitHub } = useAuth();

  const chatParam = searchParams.get("chat") || "";

  // Repository context state
  const [repository, setRepository] = useState(null);
  const [workspaceRepos, setWorkspaceRepos] = useState([]);
  const [repoLoading, setRepoLoading] = useState(true);
  const [repoError, setRepoError] = useState(null);
  const [repoErrorStatus, setRepoErrorStatus] = useState(null);

  // Conversation list state
  const [chats, setChats] = useState([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chatsError, setChatsError] = useState(null);
  const [deletingChatId, setDeletingChatId] = useState(null);

  // Active conversation messages state
  const [loadedChatId, setLoadedChatId] = useState("");
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatLoadError, setChatLoadError] = useState(null);

  // Composer & active sending state
  const [questionInput, setQuestionInput] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [submitError, setSubmitError] = useState(null);

  // Sources focus & clipboard feedback
  const [focusedMessageId, setFocusedMessageId] = useState("");
  const [highlightedSourcePath, setHighlightedSourcePath] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState("");
  const [toast, setToast] = useState({ message: "", variant: "success" });

  const threadEndRef = useRef(null);
  const inputRef = useRef(null);

  const showToast = useCallback((message, variant = "success") => {
    setToast({ message, variant });
  }, []);

  useEffect(() => {
    if (!toast.message) return undefined;
    const timer = setTimeout(() => setToast({ message: "", variant: "success" }), 3000);
    return () => clearTimeout(timer);
  }, [toast.message]);

  // Non-blocking fetch of user's repositories for AppShell switcher.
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

  const loadChats = useCallback(
    async ({ silent = false } = {}) => {
      if (!repoId) return;
      if (!silent) {
        setChatsLoading(true);
        setChatsError(null);
      }
      try {
        const data = await reposApi.listChats(repoId);
        setChats(Array.isArray(data?.chats) ? data.chats : []);
        setChatsError(null);
      } catch (err) {
        if (!silent) {
          setChatsError(err?.message || "Failed to load conversation history.");
        }
      } finally {
        if (!silent) {
          setChatsLoading(false);
        }
      }
    },
    [repoId]
  );

  const loadRepository = useCallback(async () => {
    if (!repoId) {
      setRepoLoading(true);
      setRepoError(null);
      setRepoErrorStatus(null);
      try {
        const listData = await reposApi.list();
        const firstRepo = Array.isArray(listData?.repositories)
          ? listData.repositories[0]
          : null;
        if (firstRepo?.id) {
          navigate(`/repos/${firstRepo.id}/ask`, { replace: true });
          return;
        }
        setRepository(null);
        setRepoError("No connected repositories found. Connect one from your dashboard.");
        setRepoErrorStatus(404);
      } catch (err) {
        setRepoError(err?.message || "Failed to load repositories.");
        setRepoErrorStatus(err?.status ?? null);
      } finally {
        setRepoLoading(false);
      }
      return;
    }

    setRepoLoading(true);
    setRepoError(null);
    setRepoErrorStatus(null);
    try {
      const data = await reposApi.getById(repoId);
      const fetched = data?.repository || null;
      if (!fetched) {
        setRepository(null);
        setRepoError("Repository not found.");
        setRepoErrorStatus(404);
      } else {
        setRepository(fetched);
      }
    } catch (err) {
      setRepository(null);
      setRepoError(err?.message || "Failed to load repository.");
      setRepoErrorStatus(err?.status ?? null);
    } finally {
      setRepoLoading(false);
    }
  }, [repoId, navigate]);

  // Reset all repository-scoped chat state immediately when `repoId` changes.
  useEffect(() => {
    let cancelled = false;
    setRepository(null);
    setRepoError(null);
    setRepoErrorStatus(null);
    setRepoLoading(true);

    setChats([]);
    setChatsError(null);
    setLoadedChatId("");
    setMessages([]);
    setChatLoadError(null);
    setPendingQuestion("");
    setSubmitError(null);
    setFocusedMessageId("");
    setHighlightedSourcePath("");

    const run = async () => {
      if (!repoId) {
        try {
          const listData = await reposApi.list();
          if (cancelled) return;
          const firstRepo = Array.isArray(listData?.repositories)
            ? listData.repositories[0]
            : null;
          if (firstRepo?.id) {
            navigate(`/repos/${firstRepo.id}/ask`, { replace: true });
            return;
          }
          setRepoError("No connected repositories found. Connect one from your dashboard.");
          setRepoErrorStatus(404);
        } catch (err) {
          if (cancelled) return;
          setRepoError(err?.message || "Failed to load repositories.");
          setRepoErrorStatus(err?.status ?? null);
        } finally {
          if (!cancelled) setRepoLoading(false);
        }
        return;
      }

      try {
        const [repoData, chatsData] = await Promise.allSettled([
          reposApi.getById(repoId),
          reposApi.listChats(repoId),
        ]);

        if (cancelled) return;

        if (repoData.status === "fulfilled") {
          const fetched = repoData.value?.repository || null;
          if (!fetched) {
            setRepository(null);
            setRepoError("Repository not found.");
            setRepoErrorStatus(404);
          } else {
            setRepository(fetched);
          }
        } else {
          setRepository(null);
          setRepoError(repoData.reason?.message || "Failed to load repository.");
          setRepoErrorStatus(repoData.reason?.status ?? null);
        }

        if (chatsData.status === "fulfilled") {
          setChats(
            Array.isArray(chatsData.value?.chats) ? chatsData.value.chats : []
          );
        } else if (repoData.status === "fulfilled") {
          setChatsError(
            chatsData.reason?.message || "Failed to load conversation history."
          );
        }
      } finally {
        if (!cancelled) {
          setRepoLoading(false);
          setChatsLoading(false);
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [repoId, navigate]);

  const activeRepo =
    repository && (!repoId || repository.id === repoId) ? repository : null;

  // Poll repository status while PENDING or INDEXING so chat unlocks automatically once READY.
  useEffect(() => {
    if (
      !repoId ||
      !activeRepo ||
      (activeRepo.status !== "PENDING" && activeRepo.status !== "INDEXING")
    ) {
      return undefined;
    }
    const interval = setInterval(() => {
      reposApi
        .getById(repoId)
        .then((data) => {
          if (data?.repository?.id === repoId) {
            setRepository(data.repository);
          }
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(interval);
  }, [repoId, activeRepo]);

  const activeRepoId = activeRepo?.id || "";

  // Load selected conversation messages when `?chat=<chatId>` changes.
  useEffect(() => {
    if (!repoId || !activeRepoId) return undefined;

    if (!chatParam) {
      setLoadedChatId("");
      setMessages([]);
      setChatLoadError(null);
      setChatLoading(false);
      setFocusedMessageId("");
      setHighlightedSourcePath("");
      return undefined;
    }

    // Skip redundant refetch if this chat is already loaded locally (e.g. just created via POST).
    if (loadedChatId === chatParam && messages.length > 0) {
      return undefined;
    }

    let cancelled = false;
    setChatLoading(true);
    setChatLoadError(null);

    reposApi
      .getChat(repoId, chatParam)
      .then((data) => {
        if (cancelled) return;
        const chat = data?.chat;
        if (!chat) {
          setLoadedChatId("");
          setMessages([]);
          setSearchParams({}, { replace: true });
          showToast("Conversation not found", "error");
          return;
        }
        const loadedMessages = Array.isArray(chat.messages) ? chat.messages : [];
        setLoadedChatId(chat.id);
        setMessages(loadedMessages);
        const lastAssistant = [...loadedMessages]
          .reverse()
          .find((m) => m.role === "ASSISTANT");
        setFocusedMessageId(lastAssistant?.id || "");
        setHighlightedSourcePath("");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 404) {
          setLoadedChatId("");
          setMessages([]);
          setSearchParams({}, { replace: true });
          showToast("That conversation no longer exists", "error");
        } else {
          setChatLoadError(err?.message || "Failed to load conversation.");
        }
      })
      .finally(() => {
        if (!cancelled) setChatLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId, activeRepoId, chatParam, loadedChatId, messages.length, setSearchParams, showToast]);

  // Keep thread scrolled near bottom on new messages or active response indicator.
  useEffect(() => {
    if (messages.length > 0 || pendingQuestion) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, pendingQuestion]);

  const isRepoReady =
    activeRepo?.status === "READY" && Boolean(activeRepo?.pineconeNamespace);

  const handleNewConversation = () => {
    if (sending) return;
    setLoadedChatId("");
    setMessages([]);
    setChatLoadError(null);
    setPendingQuestion("");
    setSubmitError(null);
    setFocusedMessageId("");
    setHighlightedSourcePath("");
    if (chatParam) {
      setSearchParams({});
    }
    inputRef.current?.focus();
  };

  const handleSelectChat = (chatId) => {
    if (sending || !chatId) return;
    setSubmitError(null);
    setPendingQuestion("");
    setChatLoadError(null);
    setHighlightedSourcePath("");
    if (chatId === chatParam && chatLoadError) {
      // Trigger retry load for currently selected chat if previous load errored.
      setLoadedChatId("");
    }
    setSearchParams({ chat: chatId });
  };

  const handleDeleteChat = async (event, chat) => {
    event.stopPropagation();
    if (!repoId || deletingChatId || sending) return;

    setDeletingChatId(chat.id);
    try {
      await reposApi.deleteChat(repoId, chat.id);
      setChats((prev) => prev.filter((item) => item.id !== chat.id));
      if (chatParam === chat.id || loadedChatId === chat.id) {
        setLoadedChatId("");
        setMessages([]);
        setFocusedMessageId("");
        setHighlightedSourcePath("");
        setSearchParams({}, { replace: true });
      }
      showToast("Conversation deleted", "success");
    } catch (err) {
      showToast(err?.message || "Failed to delete conversation.", "error");
    } finally {
      setDeletingChatId(null);
    }
  };

  const handleCopyAnswer = async (msg) => {
    try {
      await navigator.clipboard.writeText(msg.content || "");
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId(""), 1500);
    } catch {
      showToast("Unable to access clipboard in this browser.", "error");
    }
  };

  const handleSubmit = async (event) => {
    event?.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed || sending || !repoId || !isRepoReady) return;

    const currentChatId = chatParam || loadedChatId || undefined;
    setSending(true);
    setSubmitError(null);
    setPendingQuestion(trimmed);
    setQuestionInput("");

    try {
      const response = await reposApi.sendChatMessage(repoId, {
        question: trimmed,
        ...(currentChatId ? { chatId: currentChatId } : {}),
      });

      const returnedChatId = response?.chatId || currentChatId || "";
      const userMsg = response?.userMessage || {
        id: `user-${Date.now()}`,
        role: "USER",
        content: trimmed,
        sources: [],
        createdAt: new Date().toISOString(),
      };
      const assistantMsg = response?.assistantMessage || {
        id: `assistant-${Date.now()}`,
        role: "ASSISTANT",
        content: response?.answer || "",
        sources: Array.isArray(response?.sources) ? response.sources : [],
        createdAt: new Date().toISOString(),
      };

      setPendingQuestion("");
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setLoadedChatId(returnedChatId);
      setFocusedMessageId(assistantMsg.id);
      setHighlightedSourcePath("");

      if (returnedChatId && returnedChatId !== chatParam) {
        setSearchParams({ chat: returnedChatId }, { replace: !chatParam });
      }

      loadChats({ silent: true });
    } catch (err) {
      setPendingQuestion("");
      setQuestionInput(trimmed);
      setSubmitError(
        err?.message || "Failed to send message. Please review and try again."
      );
    } finally {
      setSending(false);
    }
  };

  // Determine sources shown in the Right Panel from the focused or latest assistant message.
  const sourceFocusMessage = useMemo(() => {
    const assistantMessages = messages.filter((m) => m.role === "ASSISTANT");
    if (assistantMessages.length === 0) return null;
    if (focusedMessageId) {
      const match = assistantMessages.find((m) => m.id === focusedMessageId);
      if (match) return match;
    }
    return assistantMessages[assistantMessages.length - 1];
  }, [messages, focusedMessageId]);

  const activeSources = useMemo(() => {
    if (!Array.isArray(sourceFocusMessage?.sources)) return [];
    return sourceFocusMessage.sources.filter(Boolean);
  }, [sourceFocusMessage]);

  const selectorRepos =
    workspaceRepos.length > 0
      ? workspaceRepos
      : activeRepo
      ? [activeRepo]
      : [];

  const historySidebar = (
    <div className="flex flex-col gap-sm pt-md border-t border-border">
      <Button
        variant="primary"
        size="sm"
        disabled={sending || !activeRepo}
        onClick={handleNewConversation}
        className="w-full"
      >
        <Icon name="add" className="text-[16px]" />
        <span>New conversation</span>
      </Button>

      <div className="flex flex-col gap-xs pt-xs">
        <div className="flex items-center justify-between px-xs">
          <span className="font-label text-label-sm uppercase text-text-secondary">
            CONVERSATION HISTORY
          </span>
          {activeRepo && (
            <button
              type="button"
              onClick={() => loadChats()}
              disabled={chatsLoading}
              aria-label="Refresh conversation history"
              title="Refresh conversation history"
              className="text-text-secondary hover:text-on-surface transition-colors disabled:opacity-50"
            >
              <Icon name="refresh" className="text-[15px]" />
            </button>
          )}
        </div>

        {chatsLoading ? (
          <div className="flex flex-col gap-xs animate-pulse px-xs">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-9 bg-surface-secondary rounded" />
            ))}
          </div>
        ) : chatsError ? (
          <div className="px-sm py-xs rounded bg-error-container border border-error/30 flex flex-col gap-xs">
            <p className="font-body text-body-sm text-on-error-container">
              {chatsError}
            </p>
            <button
              type="button"
              onClick={() => loadChats()}
              className="self-start font-label text-label-sm text-primary hover:underline"
            >
              Retry
            </button>
          </div>
        ) : chats.length === 0 ? (
          <p className="px-xs py-xs font-body text-body-sm text-text-secondary">
            No saved conversations yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-xs font-body text-body-sm">
            {chats.map((conv) => {
              const isActive = (chatParam || loadedChatId) === conv.id;
              const isDeleting = deletingChatId === conv.id;
              const relative = formatRelativeTime(conv.updatedAt);

              return (
                <li key={conv.id} className="group flex items-center gap-xs">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleSelectChat(conv.id)}
                    title={conv.title}
                    className={`flex-1 min-w-0 text-left px-sm py-xs rounded transition-colors ${
                      isActive
                        ? "bg-surface-secondary/70 border border-border text-on-surface"
                        : "text-text-secondary hover:bg-surface-secondary/50 hover:text-on-surface"
                    }`}
                  >
                    <p className="truncate font-label text-label-md">{conv.title}</p>
                    <p className="font-body text-body-sm text-text-secondary truncate">
                      {relative || "—"}
                      {typeof conv._count?.messages === "number"
                        ? ` · ${conv._count.messages} msg${
                            conv._count.messages === 1 ? "" : "s"
                          }`
                        : ""}
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting || sending}
                    onClick={(e) => handleDeleteChat(e, conv)}
                    aria-label={`Delete ${conv.title}`}
                    title="Delete conversation"
                    className="p-xs rounded text-text-secondary hover:text-error hover:bg-error-container/50 opacity-70 group-hover:opacity-100 focus:opacity-100 transition-colors shrink-0 disabled:opacity-40"
                  >
                    <Icon
                      name={isDeleting ? "hourglass_empty" : "delete_outline"}
                      className="text-[16px]"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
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
        <span className="font-label text-label-md text-text-secondary tabular-nums">
          {activeSources.length} {activeSources.length === 1 ? "file" : "files"}
        </span>
      </div>

      {activeSources.length === 0 ? (
        <div className="p-md rounded-md bg-background border border-border flex flex-col gap-xs">
          <p className="font-body text-body-sm text-text-secondary">
            {messages.length === 0
              ? "File references retrieved for answers will appear here."
              : "No file references were returned for this response."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-sm">
          <p className="font-body text-body-sm text-text-secondary">
            Repository file paths retrieved by vector search for the selected answer:
          </p>
          <ul className="flex flex-col gap-xs">
            {activeSources.map((sourcePath) => {
              const isHighlighted = highlightedSourcePath === sourcePath;
              return (
                <li key={sourcePath}>
                  <button
                    type="button"
                    onClick={() => setHighlightedSourcePath(sourcePath)}
                    className={`w-full text-left bg-background border rounded-md p-sm flex items-start gap-xs transition-colors ${
                      isHighlighted
                        ? "border-primary bg-surface-secondary/50"
                        : "border-border hover:border-sage"
                    }`}
                  >
                    <Icon
                      name="description"
                      className="text-[15px] text-primary mt-0.5 shrink-0"
                    />
                    <span className="font-code text-code-sm text-on-surface break-all">
                      {sourcePath}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </aside>
  );

  return (
    <AppShell
      mode="workspace"
      repoId={repoId || ""}
      repoName={activeRepo?.name || (repoLoading ? "Loading..." : "Ask Repository")}
      repoOwner={activeRepo?.owner || ""}
      branch={activeRepo?.defaultBranch || ""}
      workspaceRepos={selectorRepos}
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

          {activeRepo && (
            <div className="flex flex-wrap items-center gap-sm">
              <Link
                to={`/repos/${activeRepo.id}`}
                className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded hover:border-sage font-label text-label-md text-on-surface transition-colors"
              >
                <Icon name="folder_copy" className="text-[15px] text-primary" />
                <span>{activeRepo.fullName}</span>
              </Link>
              <div className="inline-flex items-center gap-xs px-sm py-xs bg-background border border-border rounded font-code text-code-sm text-on-surface">
                <Icon name="account_tree" className="text-[15px] text-text-secondary" />
                <span>{activeRepo.defaultBranch}</span>
              </div>
              <StatusBadge
                variant={
                  isRepoReady
                    ? "success"
                    : activeRepo.status === "FAILED"
                    ? "error"
                    : activeRepo.status === "INDEXING"
                    ? "indexing"
                    : "neutral"
                }
              >
                {isRepoReady
                  ? "Ready"
                  : activeRepo.status === "INDEXING"
                  ? "Indexing"
                  : activeRepo.status === "FAILED"
                  ? "Failed"
                  : "Queued"}
              </StatusBadge>
            </div>
          )}
        </header>

        {/* Body */}
        {repoLoading ? (
          <div className="flex-1 max-w-4xl w-full mx-auto px-md md:px-xl py-lg flex flex-col gap-md animate-pulse">
            <div className="h-12 w-72 bg-surface-secondary rounded-md self-end" />
            <Card variant="elevated" className="p-lg h-48" />
          </div>
        ) : repoError || !activeRepo ? (
          <div className="flex-1 max-w-4xl w-full mx-auto px-md md:px-xl py-xl">
            <Card
              variant="elevated"
              className="p-2xl flex flex-col items-center text-center gap-md"
            >
              <div className="w-12 h-12 rounded-full bg-error-container border border-error/30 flex items-center justify-center text-error">
                <Icon
                  name={repoErrorStatus === 404 ? "folder_off" : "error"}
                  className="text-[24px]"
                />
              </div>
              <div className="max-w-md flex flex-col gap-xs">
                <h2 className="font-headline text-headline-md text-on-surface">
                  {repoErrorStatus === 404
                    ? "Repository not found"
                    : repoErrorStatus === 401
                    ? "Session expired"
                    : "Unable to load Ask Repository"}
                </h2>
                <p className="font-body text-body-md text-text-secondary">
                  {repoError || "This repository could not be found."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-sm">
                {repoErrorStatus === 401 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      loginWithGitHub(repoId ? `/repos/${repoId}/ask` : "/dashboard")
                    }
                  >
                    <Icon name="login" className="text-[16px]" />
                    <span>Sign in with GitHub</span>
                  </Button>
                ) : (
                  repoId && (
                    <Button variant="secondary" size="sm" onClick={loadRepository}>
                      <Icon name="refresh" className="text-[16px]" />
                      <span>Retry</span>
                    </Button>
                  )
                )}
                <Button
                  variant={repoErrorStatus === 401 ? "secondary" : "primary"}
                  size="sm"
                  to="/dashboard"
                >
                  <Icon name="arrow_back" className="text-[16px]" />
                  <span>Back to dashboard</span>
                </Button>
              </div>
            </Card>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto px-md md:px-xl py-lg gap-lg">
            <div className="flex flex-col gap-lg">
              {!isRepoReady && (
                <div
                  role="status"
                  className="bg-surface border border-border rounded-md p-md flex flex-wrap items-center justify-between gap-md"
                >
                  <div className="flex items-start gap-sm min-w-0">
                    <Icon
                      name={activeRepo.status === "FAILED" ? "error" : "schedule"}
                      className={`text-[20px] mt-0.5 shrink-0 ${
                        activeRepo.status === "FAILED" ? "text-error" : "text-primary"
                      }`}
                    />
                    <div>
                      <p className="font-label text-label-md text-on-surface">
                        Repository is not ready for Q&amp;A (status: {activeRepo.status})
                      </p>
                      <p className="font-body text-body-sm text-text-secondary">
                        {activeRepo.status === "FAILED"
                          ? activeRepo.errorMessage ||
                            "Indexing failed. Retry indexing from the repository overview."
                          : "Chat unlocks automatically once indexing and embedding complete."}
                      </p>
                    </div>
                  </div>
                  <Button to={`/repos/${activeRepo.id}`} variant="secondary" size="xs">
                    <span>Repository overview</span>
                    <Icon name="arrow_forward" className="text-[14px]" />
                  </Button>
                </div>
              )}

              {chatLoading ? (
                <div
                  aria-label="Loading conversation"
                  className="flex flex-col gap-md animate-pulse"
                >
                  <div className="h-10 w-64 bg-surface-secondary rounded-md self-end" />
                  <Card variant="elevated" className="p-lg h-40" />
                </div>
              ) : chatLoadError ? (
                <Card
                  variant="elevated"
                  className="p-lg flex flex-col items-center text-center gap-sm"
                >
                  <Icon name="error" className="text-[22px] text-error" />
                  <p className="font-body text-body-md text-on-surface">
                    {chatLoadError}
                  </p>
                  <div className="flex items-center gap-xs">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => handleSelectChat(chatParam)}
                    >
                      Retry
                    </Button>
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={handleNewConversation}
                    >
                      New conversation
                    </Button>
                  </div>
                </Card>
              ) : messages.length === 0 && !pendingQuestion ? (
                <Card
                  variant="plain"
                  className="p-xl flex flex-col items-center text-center gap-md"
                >
                  <div className="w-10 h-10 rounded-full bg-surface-secondary border border-border flex items-center justify-center text-primary">
                    <Icon name="auto_awesome" className="text-[20px]" />
                  </div>
                  <div className="max-w-md flex flex-col gap-xs">
                    <h2 className="font-headline text-headline-md text-on-surface">
                      Ask about {activeRepo.name}
                    </h2>
                    <p className="font-body text-body-md text-text-secondary text-pretty">
                      Ask architecture, routing, authentication, or implementation questions grounded in indexed code from{" "}
                      <span className="font-code text-code-sm text-on-surface">
                        {activeRepo.fullName}
                      </span>
                      .
                    </p>
                  </div>
                </Card>
              ) : (
                messages.map((msg) => {
                  if (msg.role === "USER") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="bg-surface border border-border rounded-md px-md py-sm max-w-xl shadow-[0_2px_8px_rgba(32,39,34,0.03)]">
                          <p className="font-body text-body-md text-on-surface whitespace-pre-wrap break-words">
                            {msg.content}
                          </p>
                        </div>
                      </div>
                    );
                  }

                  const msgSources = Array.isArray(msg.sources)
                    ? msg.sources.filter(Boolean)
                    : [];
                  const isFocused = sourceFocusMessage?.id === msg.id;

                  return (
                    <Card
                      key={msg.id}
                      as="article"
                      variant="elevated"
                      className="p-lg flex flex-col gap-md"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-sm pb-sm border-b border-border">
                        <div className="flex items-center gap-xs flex-wrap">
                          <span className="w-6 h-6 rounded-sm bg-primary text-on-primary flex items-center justify-center shrink-0">
                            <Icon name="auto_awesome" className="text-[14px]" />
                          </span>
                          <span className="font-label text-label-md text-on-surface">
                            AutoWiki
                          </span>
                          <span className="font-body text-body-sm text-text-secondary">
                            {msgSources.length > 0
                              ? `· Grounded in ${msgSources.length} ${
                                  msgSources.length === 1 ? "file" : "files"
                                }`
                              : "· No file citations returned"}
                          </span>
                          {msg.createdAt && (
                            <span
                              title={formatDateTime(msg.createdAt) || undefined}
                              className="hidden sm:inline font-body text-body-sm text-text-secondary"
                            >
                              · {formatRelativeTime(msg.createdAt)}
                            </span>
                          )}
                        </div>

                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleCopyAnswer(msg)}
                          className="whitespace-nowrap shrink-0"
                        >
                          <Icon
                            name="content_copy"
                            className="text-[14px] text-text-secondary"
                          />
                          <span>
                            {copiedMsgId === msg.id ? "Copied" : "Copy answer"}
                          </span>
                        </Button>
                      </div>

                      <MarkdownRenderer content={msg.content} />

                      {msgSources.length > 0 && (
                        <div className="pt-sm border-t border-border flex flex-col gap-xs">
                          <span className="font-label text-label-sm uppercase text-text-secondary">
                            CITED SOURCES
                          </span>
                          <div className="flex flex-wrap items-center gap-xs">
                            {msgSources.map((sourcePath) => {
                              const isHighlighted =
                                isFocused && highlightedSourcePath === sourcePath;
                              return (
                                <button
                                  key={sourcePath}
                                  type="button"
                                  onClick={() => {
                                    setFocusedMessageId(msg.id);
                                    setHighlightedSourcePath(sourcePath);
                                  }}
                                  className={`inline-flex items-center gap-xs px-sm py-xs rounded-full bg-surface-secondary border font-code text-code-sm text-primary transition-colors ${
                                    isHighlighted
                                      ? "border-primary"
                                      : "border-border hover:border-primary"
                                  }`}
                                >
                                  <Icon name="description" className="text-[14px]" />
                                  <span>{sourcePath}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })
              )}

              {/* Optimistic user question + synchronous waiting indicator */}
              {pendingQuestion && (
                <>
                  <div className="flex justify-end">
                    <div className="bg-surface border border-border rounded-md px-md py-sm max-w-xl shadow-[0_2px_8px_rgba(32,39,34,0.03)]">
                      <p className="font-body text-body-md text-on-surface whitespace-pre-wrap break-words">
                        {pendingQuestion}
                      </p>
                    </div>
                  </div>
                  <Card
                    as="article"
                    variant="elevated"
                    aria-label="Generating answer"
                    className="p-lg flex flex-col gap-md"
                  >
                    <div className="flex items-center gap-xs pb-sm border-b border-border">
                      <span className="w-6 h-6 rounded-sm bg-primary text-on-primary flex items-center justify-center shrink-0">
                        <Icon name="auto_awesome" className="text-[14px]" />
                      </span>
                      <span className="font-label text-label-md text-on-surface">
                        AutoWiki
                      </span>
                      <span className="font-body text-body-sm text-text-secondary">
                        · Searching repository &amp; drafting answer...
                      </span>
                    </div>
                    <div className="flex flex-col gap-xs animate-pulse">
                      <div className="h-4 w-5/6 bg-surface-secondary rounded-sm" />
                      <div className="h-4 w-full bg-surface-secondary rounded-sm" />
                      <div className="h-4 w-2/3 bg-surface-secondary rounded-sm" />
                    </div>
                  </Card>
                </>
              )}

              <div ref={threadEndRef} />
            </div>

            {/* Suggested Questions & Composer */}
            <section aria-label="Message composer" className="flex flex-col gap-sm pt-sm">
              {submitError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-sm px-md py-sm rounded bg-error-container border border-error/30 text-on-error-container"
                >
                  <div className="flex items-center gap-sm min-w-0">
                    <Icon name="error" className="text-[16px] text-error shrink-0" />
                    <span className="font-body text-body-sm">{submitError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmitError(null)}
                    aria-label="Dismiss error"
                    className="text-text-secondary hover:text-on-surface shrink-0"
                  >
                    <Icon name="close" className="text-[16px]" />
                  </button>
                </div>
              )}

              {messages.length === 0 && (
                <div className="flex flex-wrap items-center gap-xs">
                  <span className="font-label text-label-sm uppercase text-text-secondary mr-xs">
                    SUGGESTED
                  </span>
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={sending || !isRepoReady}
                      onClick={() => {
                        setQuestionInput(q);
                        inputRef.current?.focus();
                      }}
                      className="px-sm py-xs rounded-full bg-surface border border-border hover:border-sage font-body text-body-sm text-on-surface transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                className="bg-surface border border-border rounded-md p-md shadow-[0_4px_16px_-4px_rgba(32,39,34,0.05)] focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-colors duration-state-change"
              >
                <label htmlFor="ask-input" className="sr-only">
                  Ask anything about your codebase
                </label>
                <textarea
                  ref={inputRef}
                  id="ask-input"
                  rows={3}
                  disabled={sending || !isRepoReady}
                  value={questionInput}
                  onChange={(e) => {
                    setQuestionInput(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      handleSubmit(e);
                    }
                  }}
                  placeholder={
                    isRepoReady
                      ? "Ask anything about your codebase..."
                      : `Waiting for ${activeRepo.name} indexing to finish...`
                  }
                  className="w-full bg-transparent border-none p-0 resize-none font-body text-body-md text-on-surface placeholder:text-text-secondary focus:ring-0 disabled:opacity-60"
                />

                <div className="flex flex-wrap items-center justify-between gap-sm pt-sm mt-sm border-t border-border">
                  <div className="flex items-center gap-xs font-body text-body-sm text-text-secondary">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isRepoReady
                          ? "bg-success"
                          : activeRepo.status === "FAILED"
                          ? "bg-error"
                          : "bg-sage animate-pulse"
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      Context:{" "}
                      <span className="font-code text-code-sm text-on-surface">
                        {activeRepo.fullName}
                      </span>{" "}
                      ({activeRepo.defaultBranch} · {activeRepo.fileCount} files)
                    </span>
                  </div>

                  <div className="flex items-center gap-sm">
                    <span className="hidden sm:inline font-code text-code-sm text-text-secondary">
                      ⌘ ↵ to send
                    </span>
                    <Button
                      type="submit"
                      variant="primary"
                      size="xs"
                      disabled={sending || !isRepoReady || !questionInput.trim()}
                    >
                      <span>{sending ? "Sending..." : "Send"}</span>
                      <Icon name="arrow_upward" className="text-[16px]" />
                    </Button>
                  </div>
                </div>
              </form>
            </section>
          </div>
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
