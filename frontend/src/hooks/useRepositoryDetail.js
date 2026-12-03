import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { reposApi } from "../services/api";

/**
 * Loads and polls repository details (`GET /api/repos/:id`) plus the user's
 * repository list for workspace navigation, with stale-data protection on route changes.
 */
export function useRepositoryDetail(repoId, sectionPath = "") {
  const navigate = useNavigate();

  const [repository, setRepository] = useState(null);
  const [workspaceRepos, setWorkspaceRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [errorStatus, setErrorStatus] = useState(null);
  const [toast, setToast] = useState({ message: "", variant: "success" });

  const showToast = useCallback((message, variant = "success") => {
    setToast({ message, variant });
  }, []);

  const dismissToast = useCallback(() => {
    setToast({ message: "", variant: "success" });
  }, []);

  useEffect(() => {
    if (!toast.message) return undefined;
    const timer = setTimeout(() => {
      setToast({ message: "", variant: "success" });
    }, 3000);
    return () => clearTimeout(timer);
  }, [toast.message]);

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

  const aliasSuffix = sectionPath ? `/${sectionPath}` : "";

  const fetchRepository = useCallback(
    async ({ silent = false, successMessage = "" } = {}) => {
      if (!repoId) {
        setLoading(true);
        setError(null);
        setErrorStatus(null);
        try {
          const listData = await reposApi.list();
          const firstRepo = Array.isArray(listData?.repositories)
            ? listData.repositories[0]
            : null;
          if (firstRepo?.id) {
            navigate(`/repos/${firstRepo.id}${aliasSuffix}`, { replace: true });
            return;
          }
          setRepository(null);
          setError("No connected repositories found. Connect one from your dashboard.");
          setErrorStatus(404);
        } catch (err) {
          setError(err?.message || "Failed to load repositories.");
          setErrorStatus(err?.status ?? null);
        } finally {
          setLoading(false);
        }
        return;
      }

      if (!silent) {
        setLoading(true);
        setError(null);
        setErrorStatus(null);
      } else {
        setRefreshing(true);
      }

      try {
        const data = await reposApi.getById(repoId);
        const fetched = data?.repository || null;
        if (!fetched) {
          setRepository(null);
          setError("Repository not found.");
          setErrorStatus(404);
        } else {
          setRepository(fetched);
          setError(null);
          setErrorStatus(null);
          if (successMessage) {
            showToast(successMessage, "success");
          }
        }
      } catch (err) {
        if (!silent) {
          setRepository(null);
          setError(err?.message || "Failed to load repository details.");
          setErrorStatus(err?.status ?? null);
        } else {
          showToast(err?.message || "Failed to refresh repository status.", "error");
        }
      } finally {
        if (!silent) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }
    },
    [repoId, aliasSuffix, navigate, showToast]
  );

  // Immediately reset stale repository data whenever `repoId` changes.
  useEffect(() => {
    let cancelled = false;
    setRepository(null);
    setError(null);
    setErrorStatus(null);
    setLoading(true);

    const run = async () => {
      if (!repoId) {
        try {
          const listData = await reposApi.list();
          if (cancelled) return;
          const firstRepo = Array.isArray(listData?.repositories)
            ? listData.repositories[0]
            : null;
          if (firstRepo?.id) {
            navigate(`/repos/${firstRepo.id}${aliasSuffix}`, { replace: true });
            return;
          }
          setError("No connected repositories found. Connect one from your dashboard.");
          setErrorStatus(404);
        } catch (err) {
          if (cancelled) return;
          setError(err?.message || "Failed to load repositories.");
          setErrorStatus(err?.status ?? null);
        } finally {
          if (!cancelled) setLoading(false);
        }
        return;
      }

      try {
        const data = await reposApi.getById(repoId);
        if (cancelled) return;
        const fetched = data?.repository || null;
        if (!fetched) {
          setRepository(null);
          setError("Repository not found.");
          setErrorStatus(404);
        } else {
          setRepository(fetched);
        }
      } catch (err) {
        if (cancelled) return;
        setRepository(null);
        setError(err?.message || "Failed to load repository details.");
        setErrorStatus(err?.status ?? null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [repoId, aliasSuffix, navigate]);

  const activeRepo =
    repository && (!repoId || repository.id === repoId) ? repository : null;

  const isIndexingActive =
    activeRepo?.status === "PENDING" || activeRepo?.status === "INDEXING";

  useEffect(() => {
    if (!isIndexingActive || !repoId) return undefined;
    const interval = setInterval(() => {
      fetchRepository({ silent: true });
    }, 4000);
    return () => clearInterval(interval);
  }, [isIndexingActive, repoId, fetchRepository]);

  const selectorRepos =
    workspaceRepos.length > 0
      ? workspaceRepos
      : activeRepo
      ? [activeRepo]
      : [];

  return {
    activeRepo,
    selectorRepos,
    loading,
    refreshing,
    error,
    errorStatus,
    isIndexingActive,
    toast,
    showToast,
    dismissToast,
    fetchRepository,
  };
}
