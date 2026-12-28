import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

// Ensure Prisma lazy client initializes safely in unit tests without live DB calls.
process.env.DATABASE_URL ??= "postgresql://dummy:dummy@127.0.0.1:59999/dummy";

const { createApp } = await import("../src/app.js");
const { functions } = await import("../src/inngest/index.js");
const { createWebhooksRouter } = await import("../src/routes/webhooks.js");
const { createAuthRateLimiter } = await import("../src/lib/rateLimit.js");
const {
    resolveFrontendCorsOrigin,
    resolveJsonBodyLimit,
    resolveWebhookBodyLimit,
} = await import("../src/lib/security.js");

async function withServer(app, fn) {
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    try {
        return await fn(baseUrl);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

function createFakeWebhookDeliveryTable() {
    const rows = new Map();

    function matchesWhere(row, where = {}) {
        if (!row) return false;
        if (where.deliveryId !== undefined && row.deliveryId !== where.deliveryId) {
            return false;
        }
        if (where.status !== undefined && row.status !== where.status) {
            return false;
        }
        if (where.processingStartedAt !== undefined) {
            const cond = where.processingStartedAt;
            if (cond instanceof Date) {
                if (row.processingStartedAt.getTime() !== cond.getTime()) return false;
            } else if (cond?.lte instanceof Date) {
                if (row.processingStartedAt.getTime() > cond.lte.getTime()) return false;
            }
        }
        if (where.expiresAt?.lte instanceof Date) {
            if (row.expiresAt.getTime() > where.expiresAt.lte.getTime()) return false;
        }
        if (Array.isArray(where.OR)) {
            return where.OR.some((branch) => matchesWhere(row, branch));
        }
        return true;
    }

    return {
        rows,
        async create({ data }) {
            if (rows.has(data.deliveryId)) {
                const err = new Error("Unique constraint failed on deliveryId");
                err.code = "P2002";
                throw err;
            }
            const row = {
                ...data,
                processingStartedAt: new Date(data.processingStartedAt),
                completedAt: null,
                expiresAt: new Date(data.expiresAt),
            };
            rows.set(row.deliveryId, row);
            return { ...row };
        },
        async updateMany({ where, data }) {
            const row = rows.get(where.deliveryId);
            if (!matchesWhere(row, where)) return { count: 0 };
            Object.assign(row, {
                ...data,
                ...(data.processingStartedAt
                    ? { processingStartedAt: new Date(data.processingStartedAt) }
                    : {}),
                ...(data.completedAt !== undefined
                    ? {
                          completedAt: data.completedAt
                              ? new Date(data.completedAt)
                              : null,
                      }
                    : {}),
                ...(data.expiresAt ? { expiresAt: new Date(data.expiresAt) } : {}),
            });
            return { count: 1 };
        },
        async findUnique({ where }) {
            const row = rows.get(where.deliveryId);
            return row ? { ...row } : null;
        },
        async deleteMany({ where }) {
            const row = rows.get(where.deliveryId);
            if (!matchesWhere(row, where)) return { count: 0 };
            rows.delete(where.deliveryId);
            return { count: 1 };
        },
    };
}

function buildTestApp(overrides = {}) {
    const emptyRouter = express.Router();
    return createApp({
        inngestHandler: (_req, res) => res.json({ ok: true }),
        webhooksHandler: emptyRouter,
        authHandler: emptyRouter,
        githubHandler: emptyRouter,
        reposHandler: emptyRouter,
        ...overrides,
    });
}

// ---------------------------------------------------------------------------
// F8: Production CORS & FRONTEND_URL validation
// ---------------------------------------------------------------------------
test("F8 CORS: validates FRONTEND_URL strictly in production and preserves dev default", () => {
    assert.equal(
        resolveFrontendCorsOrigin({ NODE_ENV: "development" }),
        "http://localhost:5173"
    );
    assert.equal(
        resolveFrontendCorsOrigin({
            NODE_ENV: "production",
            FRONTEND_URL: "https://app.autowiki.dev/dashboard",
        }),
        "https://app.autowiki.dev"
    );

    // Production must fail fast on missing, malformed, wildcard, credentialed, or non-HTTP URLs
    const badProdEnvs = [
        {
            NODE_ENV: "production",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "*",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "ftp://app.autowiki.dev",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "javascript:alert(1)",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "https://user:pass@app.autowiki.dev",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
        {
            NODE_ENV: "production",
            FRONTEND_URL: "not-a-valid-url",
            INNGEST_SIGNING_KEY: "signkey-test",
            INNGEST_EVENT_KEY: "evtkey-test",
        },
    ];

    for (const badEnv of badProdEnvs) {
        assert.throws(() => buildTestApp({ env: badEnv }));
    }
});

test("F8 Headers & CORS: applies Helmet headers, removes X-Powered-By, enforces strict CORS and preflight", async () => {
    const app = buildTestApp({
        env: {
            NODE_ENV: "production",
            FRONTEND_URL: "https://app.autowiki.dev/workspace",
            INNGEST_SIGNING_KEY: "signkey-prod-test",
            INNGEST_EVENT_KEY: "evtkey-prod-test",
        },
    });

    await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/`, {
            headers: { Origin: "https://app.autowiki.dev" },
        });
        assert.equal(res.status, 200);

        // Technology disclosure disabled
        assert.equal(res.headers.get("x-powered-by"), null);

        // Helmet security headers present
        assert.equal(res.headers.get("x-content-type-options"), "nosniff");
        assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
        assert.ok(res.headers.get("referrer-policy"));

        const csp = res.headers.get("content-security-policy") || "";
        assert.match(csp, /default-src 'self'/);
        assert.match(csp, /frame-ancestors 'none'/);
        assert.match(csp, /object-src 'none'/);
        assert.match(csp, /script-src 'self'/);
        assert.match(csp, /connect-src 'self' https:\/\/app\.autowiki\.dev/);

        // Strict credentialed CORS for configured origin (never "*")
        assert.equal(
            res.headers.get("access-control-allow-origin"),
            "https://app.autowiki.dev"
        );
        assert.equal(res.headers.get("access-control-allow-credentials"), "true");

        // OPTIONS preflight for allowed origin
        const preflightOk = await fetch(`${baseUrl}/api/repos/index`, {
            method: "OPTIONS",
            headers: {
                Origin: "https://app.autowiki.dev",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        });
        assert.equal(preflightOk.status, 204);
        assert.equal(
            preflightOk.headers.get("access-control-allow-origin"),
            "https://app.autowiki.dev"
        );
        assert.equal(
            preflightOk.headers.get("access-control-allow-credentials"),
            "true"
        );

        // Untrusted origin (even with spoofed X-Forwarded-Host) receives no CORS allowance
        const badOriginRes = await fetch(`${baseUrl}/`, {
            headers: {
                Origin: "https://evil.example",
                "X-Forwarded-Host": "app.autowiki.dev",
            },
        });
        assert.equal(badOriginRes.headers.get("access-control-allow-origin"), null);
        assert.equal(badOriginRes.headers.get("access-control-allow-credentials"), null);
    });
});

test("Render proxy mode: sets trust proxy=1 in production, preserves HTTPS protocol, and isolates proxied client IPs", async () => {
    const proxyAuthRouter = express.Router();
    proxyAuthRouter.get(
        "/probe",
        createAuthRateLimiter({ windowMs: 60_000, limit: 1 }),
        (req, res) => {
            res.json({ ip: req.ip, protocol: req.protocol });
        }
    );

    const prodApp = buildTestApp({
        env: {
            NODE_ENV: "production",
            FRONTEND_URL: "https://app.autowiki.dev",
            INNGEST_SIGNING_KEY: "signkey-prod-test",
            INNGEST_EVENT_KEY: "evtkey-prod-test",
        },
        authHandler: proxyAuthRouter,
    });
    assert.equal(prodApp.get("trust proxy"), 1);

    await withServer(prodApp, async (baseUrl) => {
        const client1 = await fetch(`${baseUrl}/api/auth/probe`, {
            headers: {
                "X-Forwarded-For": "198.51.100.10",
                "X-Forwarded-Proto": "https",
            },
        });
        assert.equal(client1.status, 200);
        assert.deepEqual(await client1.json(), {
            ip: "198.51.100.10",
            protocol: "https",
        });

        // Client 1's second request hits its own bucket (429) while Client 2 succeeds (200)
        const client1Limited = await fetch(`${baseUrl}/api/auth/probe`, {
            headers: { "X-Forwarded-For": "198.51.100.10" },
        });
        assert.equal(client1Limited.status, 429);

        const client2 = await fetch(`${baseUrl}/api/auth/probe`, {
            headers: {
                "X-Forwarded-For": "203.0.113.25",
                "X-Forwarded-Proto": "https",
            },
        });
        assert.equal(client2.status, 200);
        assert.deepEqual(await client2.json(), {
            ip: "203.0.113.25",
            protocol: "https",
        });
    });
});

// ---------------------------------------------------------------------------
// F8: Body Limits & Parser Ordering
// ---------------------------------------------------------------------------
test("F8 Body Limits: rejects oversized JSON with sanitized 413 and preserves valid payloads", async () => {
    assert.equal(resolveJsonBodyLimit({}), "100kb");
    assert.equal(resolveJsonBodyLimit({ JSON_BODY_LIMIT: "64KB" }), "64kb");
    assert.equal(resolveWebhookBodyLimit({}), "1mb");
    assert.equal(resolveWebhookBodyLimit({ WEBHOOK_BODY_LIMIT: "512kb" }), "512kb");

    const reposEchoRouter = express.Router();
    reposEchoRouter.post("/echo", (req, res) => {
        res.json({ receivedLength: req.body?.question?.length ?? 0 });
    });

    const app = buildTestApp({
        env: {
            NODE_ENV: "development",
            JSON_BODY_LIMIT: "6kb",
        },
        reposHandler: reposEchoRouter,
    });

    await withServer(app, async (baseUrl) => {
        // Valid 4,000-character chat payload fits comfortably inside limit
        const validPayload = JSON.stringify({ question: "a".repeat(4000) });
        const okRes = await fetch(`${baseUrl}/api/repos/echo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: validPayload,
        });
        assert.equal(okRes.status, 200);
        assert.deepEqual(await okRes.json(), { receivedLength: 4000 });

        // Oversized JSON returns consistent sanitized 413 error without stack/parser leak
        const oversizedRes = await fetch(`${baseUrl}/api/repos/echo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: "x".repeat(12_000) }),
        });
        assert.equal(oversizedRes.status, 413);
        assert.deepEqual(await oversizedRes.json(), {
            error: "Request payload too large.",
        });

        // Malformed JSON returns consistent sanitized 400 error
        const badJsonRes = await fetch(`${baseUrl}/api/repos/echo`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{broken",
        });
        assert.equal(badJsonRes.status, 400);
        assert.deepEqual(await badJsonRes.json(), {
            error: "Invalid JSON payload.",
        });
    });
});

// ---------------------------------------------------------------------------
// F10: Removal of helloWorld scaffold
// ---------------------------------------------------------------------------
test("F10: helloWorld Inngest function & root scaffold string are removed while root JSON health works", async () => {
    assert.equal(
        fs.existsSync(
            path.resolve(process.cwd(), "src/inngest/functions/helloworld.js")
        ),
        false
    );
    assert.ok(Array.isArray(functions));
    assert.equal(functions.length, 1);

    const app = buildTestApp({ env: { NODE_ENV: "development" } });
    await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/`);
        assert.equal(res.status, 200);
        assert.match(res.headers.get("content-type") || "", /application\/json/);
        const body = await res.json();
        assert.deepEqual(body, { ok: true, service: "autowiki-api" });
        assert.equal(JSON.stringify(body).includes("Hello World"), false);
    });
});

// ---------------------------------------------------------------------------
// Full Express HTTP Webhook Pipeline Integration (Mocked Prisma + Inngest)
// ---------------------------------------------------------------------------
test("Webhook HTTP integration: preserves raw bytes ahead of express.json, enforces limits, and deduplicates durably", async () => {
    const webhookDelivery = createFakeWebhookDeliveryTable();
    let repoUpdateCount = 0;
    const sentEvents = [];
    const secret = "whsec-integration-test";

    const webhooksRouter = createWebhooksRouter({
        getSecret: () => secret,
        bodyLimit: "2kb",
        rateLimiter: (_req, _res, next) => next(),
        prisma: {
            webhookDelivery,
            repository: {
                async findMany() {
                    return [{ id: "repo-77", userId: "user-9", lastCommitSha: "old" }];
                },
                async updateMany() {
                    repoUpdateCount += 1;
                    return { count: 1 };
                },
            },
        },
        inngest: {
            async send(events) {
                sentEvents.push(...events);
                return { ids: ["evt-77"] };
            },
        },
    });

    const app = buildTestApp({
        env: { NODE_ENV: "development" },
        webhooksHandler: webhooksRouter,
    });

    // Non-canonical spacing verifies express.raw preserves exact raw bytes before express.json
    const exactRawBody =
        '{  "repository" : { "id": 77 },  "ref": "refs/heads/main",  "after": "sha-new" }';
    const validSignature = `sha256=${crypto
        .createHmac("sha256", secret)
        .update(Buffer.from(exactRawBody, "utf8"))
        .digest("hex")}`;
    const deliveryId = "550e8400-e29b-41d4-a716-446655440077";

    await withServer(app, async (baseUrl) => {
        // 1. Invalid HMAC rejects 401 before DB access
        const unauthWebhook = await fetch(`${baseUrl}/api/webhooks/github`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-hub-signature-256": "sha256=0000",
                "x-github-delivery": deliveryId,
                "x-github-event": "push",
            },
            body: exactRawBody,
        });
        assert.equal(unauthWebhook.status, 401);
        assert.equal(webhookDelivery.rows.size, 0);

        // 2. Valid signed delivery processes once and marks COMPLETED
        const validWebhook = await fetch(`${baseUrl}/api/webhooks/github`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-hub-signature-256": validSignature,
                "x-github-delivery": deliveryId,
                "x-github-event": "push",
            },
            body: exactRawBody,
        });
        assert.equal(validWebhook.status, 202);
        const queuedBody = await validWebhook.json();
        assert.equal(queuedBody.queued, 1);
        assert.equal(webhookDelivery.rows.get(deliveryId)?.status, "COMPLETED");
        assert.equal(repoUpdateCount, 1);
        assert.equal(sentEvents.length, 1);

        // 3. Replayed signed delivery returns 200 duplicate without side effects
        const replayWebhook = await fetch(`${baseUrl}/api/webhooks/github`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-hub-signature-256": validSignature,
                "x-github-delivery": deliveryId,
                "x-github-event": "push",
            },
            body: exactRawBody,
        });
        assert.equal(replayWebhook.status, 200);
        const replayBody = await replayWebhook.json();
        assert.equal(replayBody.duplicate, true);
        assert.equal(repoUpdateCount, 1);
        assert.equal(sentEvents.length, 1);

        // 4. Oversized webhook payload returns sanitized 413
        const bigBody = JSON.stringify({ pad: "z".repeat(4000) });
        const bigSig = `sha256=${crypto
            .createHmac("sha256", secret)
            .update(Buffer.from(bigBody, "utf8"))
            .digest("hex")}`;
        const bigWebhook = await fetch(`${baseUrl}/api/webhooks/github`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-hub-signature-256": bigSig,
                "x-github-delivery": "550e8400-e29b-41d4-a716-446655440099",
                "x-github-event": "push",
            },
            body: bigBody,
        });
        assert.equal(bigWebhook.status, 413);
        assert.deepEqual(await bigWebhook.json(), {
            error: "Request payload too large.",
        });
    });
});
