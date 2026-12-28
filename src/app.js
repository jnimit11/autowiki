import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { serve } from "inngest/express";
import { prisma as defaultPrisma } from "./lib/prisma.js";
import { safeEqual } from "./lib/crypto.js";
import { inngest, functions } from "./inngest/index.js";
import {
    assertProductionInngestConfig,
    createCorsOptions,
    createErrorHandler,
    createSecurityHeadersMiddleware,
    resolveFrontendCorsOrigin,
    resolveJsonBodyLimit,
    resolveTrustProxySetting,
} from "./lib/security.js";
import authRouter from "./routes/auth.js";
import githubRouter from "./routes/github.js";
import reposRouter from "./routes/repos.js";
import webhooksRouter from "./routes/webhooks.js";

/**
 * TEMPORARY: Read-only Render PostgreSQL connectivity verification handler.
 * Remove this helper and route once Render DB connectivity is verified.
 */
export function createDbDiagnosticHandler({
    env = process.env,
    prisma = defaultPrisma,
} = {}) {
    return async (req, res) => {
        const expectedToken =
            typeof env?.DB_DIAGNOSTIC_TOKEN === "string"
                ? env.DB_DIAGNOSTIC_TOKEN.trim()
                : "";
        const providedHeader = req.get("x-db-diagnostic-token");
        const providedToken =
            typeof providedHeader === "string" ? providedHeader.trim() : "";

        if (
            !expectedToken ||
            !providedToken ||
            !safeEqual(providedToken, expectedToken)
        ) {
            return res.status(404).end();
        }

        try {
            await prisma.$queryRaw`SELECT 1 AS ok`;
            return res.status(200).json({ ok: true, database: "connected" });
        } catch {
            return res.status(503).json({
                ok: false,
                error: "Database unavailable",
            });
        }
    };
}

/**
 * Builds the configured Express application with fail-fast production guards,
 * Helmet security headers, strict single-origin CORS, raw webhook body parsing
 * ahead of express.json, explicit payload size limits, and sanitized error handling.
 */
export function createApp({
    env = process.env,
    prisma = defaultPrisma,
    inngestHandler = serve({ client: inngest, functions }),
    webhooksHandler = webhooksRouter,
    authHandler = authRouter,
    githubHandler = githubRouter,
    reposHandler = reposRouter,
} = {}) {
    assertProductionInngestConfig(env);
    const allowedOrigin = resolveFrontendCorsOrigin(env);
    const jsonBodyLimit = resolveJsonBodyLimit(env);
    const trustProxy = resolveTrustProxySetting(env);

    const app = express();
    app.disable("x-powered-by");
    if (trustProxy !== false) {
        app.set("trust proxy", trustProxy);
    }

    app.use(createSecurityHeadersMiddleware({ allowedOrigin, env }));
    app.use(cors(createCorsOptions(allowedOrigin)));
    app.use(cookieParser());

    // Mount webhooks before express.json() so HMAC verification receives raw request bytes.
    app.use("/api/webhooks", webhooksHandler);
    app.use(express.json({ limit: jsonBodyLimit }));

    app.use("/api/inngest", inngestHandler);
    app.use("/api/auth", authHandler);
    app.use("/api/github", githubHandler);
    app.use("/api/repos", reposHandler);

    app.get("/", (_req, res) => {
        res.json({ ok: true, service: "autowiki-api" });
    });

    // TEMPORARY: Render PostgreSQL connectivity check — remove after verification.
    app.get("/__internal/db-check", createDbDiagnosticHandler({ env, prisma }));

    app.use(createErrorHandler());
    return app;
}
