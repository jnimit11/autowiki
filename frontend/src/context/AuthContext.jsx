import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ApiError, authApi } from "../services/api";
import {
  isSafePostAuthRedirect,
  sanitizePostAuthRedirect,
} from "../utils/authRedirect";

const AuthContext = createContext(null);
const POST_AUTH_REDIRECT_KEY = "autowiki_post_auth_redirect";

export function consumePostAuthRedirect() {
  try {
    const target = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    if (target) {
      sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
      return sanitizePostAuthRedirect(target, { fallback: "/dashboard" });
    }
  } catch {
    // Ignore storage access errors.
  }
  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  const [sessionNotice, setSessionNotice] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const refreshSession = useCallback(async () => {
    setStatus("loading");
    setError(null);

    try {
      const data = await authApi.getMe();
      if (data?.user) {
        setUser(data.user);
        setStatus("authenticated");
        return data.user;
      }

      setUser(null);
      setStatus("unauthenticated");
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setStatus("unauthenticated");
        if (err.message === "Session expired or invalid.") {
          setSessionNotice("Your session expired. Please sign in with GitHub again.");
        }
        return null;
      }

      setUser(null);
      setStatus("unauthenticated");
      setError(err?.message || "Unable to verify session with the server.");
      return null;
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const loginWithGitHub = useCallback((redirectTo = "/dashboard") => {
    try {
      if (isSafePostAuthRedirect(redirectTo)) {
        sessionStorage.setItem(
          POST_AUTH_REDIRECT_KEY,
          sanitizePostAuthRedirect(redirectTo, { fallback: "/dashboard" })
        );
      }
    } catch {
      // Ignore storage access errors.
    }
    window.location.assign(authApi.getLoginUrl());
  }, []);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    setError(null);
    try {
      await authApi.logout();
      setUser(null);
      setStatus("unauthenticated");
      setSessionNotice(null);
    } catch (err) {
      setError(err?.message || "Failed to sign out.");
      throw err;
    } finally {
      setIsLoggingOut(false);
    }
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      isLoading: status === "loading",
      isAuthenticated: status === "authenticated" && Boolean(user),
      error,
      sessionNotice,
      isLoggingOut,
      refreshSession,
      loginWithGitHub,
      logout,
      clearSessionNotice,
      setSessionNotice,
    }),
    [
      user,
      status,
      error,
      sessionNotice,
      isLoggingOut,
      refreshSession,
      loginWithGitHub,
      logout,
      clearSessionNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
