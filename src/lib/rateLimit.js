import { ipKeyGenerator, rateLimit } from "express-rate-limit";

function parsePositiveInt(value, fallback) {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.floor(parsed);
}

/**
 * Resolves the client IP safely from Express's req.ip without blindly trusting
 * spoofable forwarding headers (Express ignores X-Forwarded-For unless
 * `app.set("trust proxy", ...)` is explicitly configured).
 */
export function getSafeClientIpKey(req) {
    const rawIp =
        typeof req?.ip === "string" && req.ip
            ? req.ip
            : typeof req?.socket?.remoteAddress === "string" && req.socket.remoteAddress
              ? req.socket.remoteAddress
              : "127.0.0.1";

    try {
        return ipKeyGenerator(rawIp);
    } catch {
        return rawIp;
    }
}

/**
 * Keys authenticated API rate limits on the verified req.user.id populated by
 * requireAuth, falling back to client IP only when req.user is unavailable.
 */
export function getUserRateLimitKey(req) {
    if (req?.user?.id) {
        return `user:${req.user.id}`;
    }
    return `ip:${getSafeClientIpKey(req)}`;
}

export function getRateLimitConfigs(env = process.env) {
    return {
        chat: {
            windowMs: parsePositiveInt(env.RATE_LIMIT_CHAT_WINDOW_MS, 60 * 1000),
            limit: parsePositiveInt(env.RATE_LIMIT_CHAT_MAX, 20),
            message: "Too many chat requests. Please slow down and try again shortly.",
        },
        index: {
            windowMs: parsePositiveInt(env.RATE_LIMIT_INDEX_WINDOW_MS, 15 * 60 * 1000),
            limit: parsePositiveInt(env.RATE_LIMIT_INDEX_MAX, 10),
            message:
                "Too many repository indexing requests. Please wait before queuing another index job.",
        },
        github: {
            windowMs: parsePositiveInt(env.RATE_LIMIT_GITHUB_WINDOW_MS, 60 * 1000),
            limit: parsePositiveInt(env.RATE_LIMIT_GITHUB_MAX, 60),
            message: "Too many GitHub repository discovery requests. Please try again shortly.",
        },
        auth: {
            windowMs: parsePositiveInt(env.RATE_LIMIT_AUTH_WINDOW_MS, 15 * 60 * 1000),
            limit: parsePositiveInt(env.RATE_LIMIT_AUTH_MAX, 30),
            message: "Too many authentication requests. Please try again later.",
        },
        webhook: {
            windowMs: parsePositiveInt(env.RATE_LIMIT_WEBHOOK_WINDOW_MS, 60 * 1000),
            limit: parsePositiveInt(env.RATE_LIMIT_WEBHOOK_MAX, 120),
            message: "Too many webhook delivery requests. Please try again later.",
        },
    };
}

/**
 * Creates a JSON-formatted rate limiter backed by express-rate-limit's default
 * MemoryStore (process-local; multi-instance deployments require an external store).
 */
export function createJsonRateLimiter({
    windowMs,
    limit,
    max,
    message,
    keyGenerator,
    store,
    skip,
    validate,
}) {
    const resolvedWindowMs = parsePositiveInt(windowMs, 60 * 1000);
    const resolvedLimit = parsePositiveInt(max ?? limit, 60);
    const errorMessage =
        typeof message === "string" && message.trim()
            ? message.trim()
            : "Too many requests. Please try again later.";

    return rateLimit({
        windowMs: resolvedWindowMs,
        limit: resolvedLimit,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: keyGenerator ?? getSafeClientIpKey,
        ...(store ? { store } : {}),
        ...(skip ? { skip } : {}),
        ...(validate !== undefined ? { validate } : {}),
        handler: (req, res, _next, options) => {
            const resetTimeMs = req.rateLimit?.resetTime?.getTime?.();
            const remainingMs =
                typeof resetTimeMs === "number"
                    ? Math.max(1000, resetTimeMs - Date.now())
                    : options.windowMs;
            const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));

            res.set("Retry-After", String(retryAfterSeconds));
            return res.status(options.statusCode || 429).json({
                error: errorMessage,
            });
        },
    });
}

export function createChatRateLimiter(overrides = {}) {
    const defaults = getRateLimitConfigs().chat;
    return createJsonRateLimiter({
        ...defaults,
        keyGenerator: getUserRateLimitKey,
        ...overrides,
    });
}

export function createIndexRateLimiter(overrides = {}) {
    const defaults = getRateLimitConfigs().index;
    return createJsonRateLimiter({
        ...defaults,
        keyGenerator: getUserRateLimitKey,
        ...overrides,
    });
}

export function createGithubRateLimiter(overrides = {}) {
    const defaults = getRateLimitConfigs().github;
    return createJsonRateLimiter({
        ...defaults,
        keyGenerator: getUserRateLimitKey,
        ...overrides,
    });
}

export function createAuthRateLimiter(overrides = {}) {
    const defaults = getRateLimitConfigs().auth;
    return createJsonRateLimiter({
        ...defaults,
        keyGenerator: getSafeClientIpKey,
        ...overrides,
    });
}

export function createWebhookRateLimiter(overrides = {}) {
    const defaults = getRateLimitConfigs().webhook;
    return createJsonRateLimiter({
        ...defaults,
        keyGenerator: getSafeClientIpKey,
        ...overrides,
    });
}
