const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

/**
 * Shared HTTP client configured for Express cookie-based sessions.
 * Vite proxies `/api/*` to `http://localhost:3000` in development.
 */
export async function apiRequest(path, options = {}) {
  const { headers, body, ...rest } = options;

  const isJsonBody =
    body !== undefined &&
    body !== null &&
    typeof body === "object" &&
    !(body instanceof FormData);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: "include",
    headers: {
      ...(isJsonBody ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: isJsonBody ? JSON.stringify(body) : body,
    ...rest,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const message =
      (data && typeof data === "object" && data.error) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const authApi = {
  getLoginUrl() {
    return `${API_BASE_URL}/auth/github`;
  },
  getMe() {
    return apiRequest("/auth/me");
  },
  logout() {
    return apiRequest("/auth/logout", { method: "POST" });
  },
};

export const githubApi = {
  listRepos({ page = 1, perPage = 30 } = {}) {
    return apiRequest(`/github/repos?page=${page}&perPage=${perPage}`);
  },
};

export const reposApi = {
  list() {
    return apiRequest("/repos");
  },
  getById(id) {
    return apiRequest(`/repos/${encodeURIComponent(id)}`);
  },
  indexRepo(payload) {
    return apiRequest("/repos/index", {
      method: "POST",
      body: payload,
    });
  },
  listChats(repoId) {
    return apiRequest(`/repos/${encodeURIComponent(repoId)}/chats`);
  },
  getChat(repoId, chatId) {
    return apiRequest(
      `/repos/${encodeURIComponent(repoId)}/chats/${encodeURIComponent(chatId)}`
    );
  },
  deleteChat(repoId, chatId) {
    return apiRequest(
      `/repos/${encodeURIComponent(repoId)}/chats/${encodeURIComponent(chatId)}`,
      { method: "DELETE" }
    );
  },
  sendChatMessage(repoId, { question, chatId } = {}) {
    return apiRequest(`/repos/${encodeURIComponent(repoId)}/chat`, {
      method: "POST",
      body: { question, ...(chatId ? { chatId } : {}) },
    });
  },
};
