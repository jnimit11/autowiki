import helmet from "helmet";

const BODY_LIMIT_RE = /^\d+(?:\.\d+)?(?:b|kb|mb|gb)?$/i;
export const DEFAULT_JSON_BODY_LIMIT = "100kb";
export const DEFAULT_WEBHOOK_BODY_LIMIT = "1mb";

/**
 * Prevents running Express in production with INNGEST_DEV enabled
 * or without both INNGEST_SIGNING_KEY and INNGEST_EVENT_KEY configured.
 */
export function assertProductionInngestConfig(env = process.env) {
  const isProduction = String(env?.NODE_ENV || "").trim() === "production";
  if (!isProduction) {
    return;
  }

  const inngestDev = String(env?.INNGEST_DEV || "").trim().toLowerCase();
  if (inngestDev && inngestDev !== "0" && inngestDev !== "false") {
    throw new Error(
      "Unsafe configuration: INNGEST_DEV cannot be enabled when NODE_ENV=production."
    );
  }

  const signingKey = String(env?.INNGEST_SIGNING_KEY || "").trim();
  if (!signingKey) {
    throw new Error(
      "Missing required configuration: INNGEST_SIGNING_KEY must be set when NODE_ENV=production."
    );
  }

  const eventKey = String(env?.INNGEST_EVENT_KEY || "").trim();
  if (!eventKey) {
    throw new Error(
      "Missing required configuration: INNGEST_EVENT_KEY must be set when NODE_ENV=production."
    );
  }
}

/**
 * Resolves Express `trust proxy` safely: defaults to 1 proxy hop in production
 * (Render / reverse proxies) and false locally unless explicitly configured.
 */
export function resolveTrustProxySetting(env = process.env) {
  const isProduction = String(env?.NODE_ENV || "").trim() === "production";
  const raw = env?.TRUST_PROXY;

  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return isProduction ? 1 : false;
  }

  const trimmed = String(raw).trim();
  const lower = trimmed.toLowerCase();
  if (lower === "false" || lower === "0") {
    return false;
  }
  if (lower === "true") {
    return 1;
  }
  if (/^\d+$/.test(trimmed)) {
    const hops = Number.parseInt(trimmed, 10);
    return hops > 0 ? hops : false;
  }
  return trimmed;
}

/**
 * Global Express error handler that logs full details server-side while
 * returning sanitized messages for unexpected 5xx server failures.
 */
export function createErrorHandler({ logger = console } = {}) {
  return (err, req, res, next) => {
    logger?.error?.(err);

    if (res.headersSent) {
      return next(err);
    }

    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON payload." });
    }

    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Request payload too large." });
    }

    const status = Number(err?.status ?? err?.statusCode);
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      const safeMessage =
        err?.expose !== false && typeof err?.message === "string" && err.message.trim()
          ? err.message
          : "Bad Request";
      return res.status(status).json({ error: safeMessage });
    }

    return res.status(500).json({
      error: "Internal Server Error",
    });
  };
}

export function normalizeOrigin(rawUrl) {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "null" || trimmed === "*") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (parsed.origin === "null") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves and strictly validates the single allowed frontend CORS origin.
 * In production, missing or invalid FRONTEND_URL fails fast rather than
 * falling back to localhost.
 */
export function resolveFrontendCorsOrigin(env = process.env) {
  const isProduction = String(env?.NODE_ENV || "").trim() === "production";
  const rawFrontendUrl = String(env?.FRONTEND_URL || "").trim();

  if (!rawFrontendUrl) {
    if (isProduction) {
      throw new Error(
        "Missing required configuration: FRONTEND_URL must be set to an explicit HTTP/HTTPS origin when NODE_ENV=production."
      );
    }
    return "http://localhost:5173";
  }

  const normalized = normalizeOrigin(rawFrontendUrl);
  if (!normalized) {
    throw new Error(
      "Invalid configuration: FRONTEND_URL must be an absolute HTTP or HTTPS origin without credentials or wildcards."
    );
  }
  return normalized;
}

export function createCorsOptions(allowedOrigin) {
  return {
    credentials: true,
    origin(requestOrigin, callback) {
      if (!requestOrigin) {
        return callback(null, false);
      }
      const normalizedRequestOrigin = normalizeOrigin(requestOrigin);
      if (normalizedRequestOrigin && normalizedRequestOrigin === allowedOrigin) {
        return callback(null, allowedOrigin);
      }
      return callback(null, false);
    },
  };
}

export function resolveBodySizeLimit(rawLimit, fallback) {
  if (typeof rawLimit !== "string") {
    return fallback;
  }
  const trimmed = rawLimit.trim();
  if (!trimmed || !BODY_LIMIT_RE.test(trimmed)) {
    return fallback;
  }
  const numericValue = Number.parseFloat(trimmed);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return fallback;
  }
  return trimmed.toLowerCase();
}

export function resolveJsonBodyLimit(env = process.env) {
  return resolveBodySizeLimit(env?.JSON_BODY_LIMIT, DEFAULT_JSON_BODY_LIMIT);
}

export function resolveWebhookBodyLimit(env = process.env) {
  return resolveBodySizeLimit(env?.WEBHOOK_BODY_LIMIT, DEFAULT_WEBHOOK_BODY_LIMIT);
}

export function createSecurityHeadersMiddleware({
  allowedOrigin,
  env = process.env,
} = {}) {
  const isProduction = String(env?.NODE_ENV || "").trim() === "production";

  return helmet({
    xPoweredBy: true,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "https://avatars.githubusercontent.com"],
        connectSrc: ["'self'", ...(allowedOrigin ? [allowedOrigin] : [])],
        upgradeInsecureRequests: isProduction ? [] : null,
      },
    },
  });
}

/**
 * Validates Origin (or Referer when Origin is absent) on state-changing cookie
 * endpoints against FRONTEND_URL (defaulting to http://localhost:5173 in non-prod).
 * Requests without either header are allowed so non-browser API clients keep
 * working alongside httpOnly + SameSite=Lax session cookies.
 */
export function validateLogoutRequestOrigin(req, env = process.env) {
  let configuredOrigin = null;
  try {
    configuredOrigin = resolveFrontendCorsOrigin(env);
  } catch {
    configuredOrigin = null;
  }
  if (!configuredOrigin) {
    return {
      ok: false,
      status: 403,
      error: "Configured frontend origin is invalid.",
    };
  }

  const originHeader = req?.get?.("origin");
  if (originHeader !== undefined) {
    const normalizedRequestOrigin = normalizeOrigin(originHeader);
    if (!normalizedRequestOrigin || normalizedRequestOrigin !== configuredOrigin) {
      return {
        ok: false,
        status: 403,
        error: "Cross-site logout request rejected.",
      };
    }
    return { ok: true, policy: "origin-matched" };
  }

  const refererHeader = req?.get?.("referer");
  if (refererHeader !== undefined) {
    const normalizedRefererOrigin = normalizeOrigin(refererHeader);
    if (!normalizedRefererOrigin || normalizedRefererOrigin !== configuredOrigin) {
      return {
        ok: false,
        status: 403,
        error: "Cross-site logout request rejected.",
      };
    }
    return { ok: true, policy: "referer-matched" };
  }

  return { ok: true, policy: "non-browser-no-origin" };
}
