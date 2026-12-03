import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";

// Ensure Prisma lazy client initializes safely in unit tests without live DB calls.
process.env.DATABASE_URL ??= "postgresql://dummy:dummy@127.0.0.1:59999/dummy";

const {
    DEFAULT_WEBHOOK_RETENTION_MS,
    createGithubWebhookHandler,
    createPrismaDeliveryStore,
} = await import("../src/routes/webhooks.js");
const { createLogoutHandler } = await import("../src/routes/auth.js");
const { validateLogoutRequestOrigin } = await import("../src/lib/security.js");
const { hashToken } = await import("../src/lib/crypto.js");
const {
    isSafePostAuthRedirect,
    sanitizePostAuthRedirect,
} = await import("../frontend/src/utils/authRedirect.js");

function signWebhookBody(rawBody, secret) {
    return `sha256=${crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex")}`;
}

function createWebhookReq({
    bodyObj,
    rawBody: providedRawBody,
    secret = "whsec-test",
    signature,
    deliveryId = "550e8400-e29b-41d4-a716-446655440000",
    eventName = "push",
}) {
    const rawBody =
        providedRawBody ?? Buffer.from(JSON.stringify(bodyObj ?? {}), "utf8");
    const sig = signature ?? signWebhookBody(rawBody, secret);
    const headers = {
        "x-hub-signature-256": sig,
        "x-github-delivery": deliveryId,
        "x-github-event": eventName,
    };
    return {
        body: rawBody,
        get(name) {
            return headers[String(name).toLowerCase()];
        },
    };
}

function createMockRes() {
    return {
        statusCode: 200,
        body: null,
        clearedCookies: [],
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
        clearCookie(name, options) {
            this.clearedCookies.push({ name, options });
            return this;
        },
    };
}

/**
 * Simulates PostgreSQL primary-key uniqueness (P2002) and atomic WHERE-guarded
 * updateMany/deleteMany operations on WebhookDelivery without touching a DB.
 */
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
                const err = new Error("Unique constraint failed on the fields: (`deliveryId`)");
                err.code = "P2002";
                throw err;
            }
            const record = {
                deliveryId: data.deliveryId,
                eventName: data.eventName,
                status: data.status ?? "PROCESSING",
                processingStartedAt: new Date(data.processingStartedAt),
                completedAt: data.completedAt ? new Date(data.completedAt) : null,
                expiresAt: new Date(data.expiresAt),
                receivedAt: new Date(),
                updatedAt: new Date(),
            };
            rows.set(record.deliveryId, record);
            return { ...record };
        },
        async updateMany({ where, data }) {
            const target = rows.get(where.deliveryId);
            if (!matchesWhere(target, where)) {
                return { count: 0 };
            }
            Object.assign(target, {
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
                updatedAt: new Date(),
            });
            return { count: 1 };
        },
        async findUnique({ where }) {
            const row = rows.get(where.deliveryId);
            return row ? { ...row } : null;
        },
        async deleteMany({ where }) {
            const target = rows.get(where.deliveryId);
            if (!matchesWhere(target, where)) {
                return { count: 0 };
            }
            rows.delete(where.deliveryId);
            return { count: 1 };
        },
    };
}

// ---------------------------------------------------------------------------
// F9: Durable PostgreSQL Webhook Replay Protection
// ---------------------------------------------------------------------------
test("F9 DB: invalid HMAC, missing/malformed delivery ID, and malformed push JSON never touch WebhookDelivery", async () => {
    const webhookDelivery = createFakeWebhookDeliveryTable();
    let touchedDeliveryDb = false;

    const guardedTable = new Proxy(webhookDelivery, {
        get(target, prop) {
            const orig = target[prop];
            if (typeof orig === "function") {
                return (...args) => {
                    touchedDeliveryDb = true;
                    return orig.apply(target, args);
                };
            }
            return orig;
        },
    });

    const handler = createGithubWebhookHandler({
        getSecret: () => "whsec-test",
        prisma: {
            webhookDelivery: guardedTable,
            repository: { findMany: async () => [] },
        },
        inngest: { send: async () => {} },
    });

    const resInvalidSig = createMockRes();
    await handler(
        createWebhookReq({
            bodyObj: { ref: "refs/heads/main" },
            signature: "sha256=bad",
        }),
        resInvalidSig,
        () => {}
    );
    assert.equal(resInvalidSig.statusCode, 401);
    assert.equal(touchedDeliveryDb, false);

    const resBadUuid = createMockRes();
    await handler(
        createWebhookReq({
            bodyObj: { ref: "refs/heads/main" },
            deliveryId: "not-a-valid-uuid",
        }),
        resBadUuid,
        () => {}
    );
    assert.equal(resBadUuid.statusCode, 400);
    assert.equal(touchedDeliveryDb, false);

    const resBadJson = createMockRes();
    await handler(
        createWebhookReq({
            rawBody: Buffer.from("{bad-json", "utf8"),
        }),
        resBadJson,
        () => {}
    );
    assert.equal(resBadJson.statusCode, 400);
    assert.equal(resBadJson.body.error, "Invalid JSON payload.");
    assert.equal(touchedDeliveryDb, false);
});

test("F9 DB: atomically claims new deliveries, records >=7d retention, and blocks completed & concurrent duplicates", async () => {
    let clockMs = Date.UTC(2026, 11, 3, 17, 0, 0);
    const now = () => new Date(clockMs);
    const webhookDelivery = createFakeWebhookDeliveryTable();

    let findManyCalls = 0;
    let updateManyCalls = 0;
    let inngestCalls = 0;
    let releaseFirstLookup;
    const firstLookupGate = new Promise((resolve) => {
        releaseFirstLookup = resolve;
    });

    const handler = createGithubWebhookHandler({
        getSecret: () => "whsec-test",
        now,
        prisma: {
            webhookDelivery,
            repository: {
                async findMany() {
                    findManyCalls += 1;
                    if (findManyCalls === 1) {
                        await firstLookupGate;
                    }
                    return [{ id: "repo-1", userId: "user-1", lastCommitSha: "old" }];
                },
                async updateMany() {
                    updateManyCalls += 1;
                    return { count: 1 };
                },
            },
        },
        inngest: {
            async send() {
                inngestCalls += 1;
                return { ids: ["evt-1"] };
            },
        },
    });

    const deliveryId = "550e8400-e29b-41d4-a716-446655440000";
    const reqArgs = {
        deliveryId,
        bodyObj: {
            repository: { id: 42 },
            ref: "refs/heads/main",
            after: "new-sha",
        },
    };

    // Concurrent race: second request hits P2002 while first is actively PROCESSING
    const res1 = createMockRes();
    const res2 = createMockRes();
    const p1 = handler(createWebhookReq(reqArgs), res1, (err) => {
        throw err;
    });
    const p2 = handler(createWebhookReq(reqArgs), res2, (err) => {
        throw err;
    });

    await p2;
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.body.duplicate, true);
    assert.equal(res2.body.inProgress, true);

    releaseFirstLookup();
    await p1;
    assert.equal(res1.statusCode, 202);
    assert.equal(res1.body.queued, 1);

    // Durable row is now COMPLETED with 7-day retention
    const stored = webhookDelivery.rows.get(deliveryId);
    assert.equal(stored.status, "COMPLETED");
    assert.ok(stored.completedAt instanceof Date);
    assert.equal(
        stored.expiresAt.getTime() - stored.completedAt.getTime(),
        DEFAULT_WEBHOOK_RETENTION_MS
    );

    // Subsequent duplicate completed delivery returns 200 without side effects
    const resDup = createMockRes();
    await handler(createWebhookReq(reqArgs), resDup, (err) => {
        throw err;
    });
    assert.equal(resDup.statusCode, 200);
    assert.equal(resDup.body.duplicate, true);
    assert.equal(resDup.body.inProgress, undefined);

    assert.equal(findManyCalls, 1);
    assert.equal(updateManyCalls, 1);
    assert.equal(inngestCalls, 1);
});

test("F9 DB: transient downstream error releases active lease cleanly and never silently returns 200", async () => {
    const webhookDelivery = createFakeWebhookDeliveryTable();
    let failInngest = true;
    const forwardedErrors = [];

    const handler = createGithubWebhookHandler({
        getSecret: () => "whsec-test",
        prisma: {
            webhookDelivery,
            repository: {
                async findMany() {
                    return [{ id: "repo-1", userId: "user-1", lastCommitSha: "old" }];
                },
                async updateMany() {
                    return { count: 1 };
                },
            },
        },
        inngest: {
            async send() {
                if (failInngest) {
                    throw new Error("Inngest unreachable");
                }
                return { ids: ["evt-2"] };
            },
        },
    });

    const deliveryId = "123e4567-e89b-12d3-a456-426614174000";
    const reqArgs = {
        deliveryId,
        bodyObj: {
            repository: { id: 99 },
            ref: "refs/heads/main",
            after: "sha-2",
        },
    };

    const resFail = createMockRes();
    await handler(createWebhookReq(reqArgs), resFail, (err) =>
        forwardedErrors.push(err)
    );
    assert.equal(forwardedErrors.length, 1);
    assert.equal(webhookDelivery.rows.has(deliveryId), false);

    failInngest = false;
    const resRetry = createMockRes();
    await handler(createWebhookReq(reqArgs), resRetry, (err) => {
        throw err;
    });
    assert.equal(resRetry.statusCode, 202);
    assert.equal(webhookDelivery.rows.get(deliveryId)?.status, "COMPLETED");
});

test("F9 DB: recovers abandoned PROCESSING lease after expiry while preserving fresh active leases and expired retention", async () => {
    let clockMs = Date.UTC(2026, 11, 3, 18, 0, 0);
    const now = () => new Date(clockMs);
    const webhookDelivery = createFakeWebhookDeliveryTable();

    const store = createPrismaDeliveryStore({
        prisma: { webhookDelivery },
        leaseMs: 5 * 60 * 1000,
        retentionMs: 7 * 24 * 60 * 60 * 1000,
        now,
    });

    const deliveryId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

    // Simulate crashed worker that left PROCESSING row at t=0
    const initial = await store.tryClaim({ deliveryId, eventName: "push" });
    assert.equal(initial.claimed, true);

    // At t=4m (< 5m lease): active delivery is NOT stale -> rejected cleanly
    clockMs += 4 * 60 * 1000;
    const stillActive = await store.tryClaim({ deliveryId, eventName: "push" });
    assert.equal(stillActive.claimed, false);
    assert.equal(stillActive.inProgress, true);

    // At t=6m (>= 5m lease): two recovery workers race; only ONE recovers it
    clockMs += 2 * 60 * 1000;
    const [r1, r2] = await Promise.all([
        store.tryClaim({ deliveryId, eventName: "push" }),
        store.tryClaim({ deliveryId, eventName: "push" }),
    ]);
    const winners = [r1, r2].filter((r) => r.claimed);
    const losers = [r1, r2].filter((r) => !r.claimed);
    assert.equal(winners.length, 1);
    assert.equal(winners[0].recovered, true);
    assert.equal(losers.length, 1);
    assert.equal(losers[0].inProgress, true);

    // Complete delivery -> within 7d duplicate is rejected; after 7d expiry it can be claimed again
    await store.markCompleted({
        deliveryId,
        claimTimestamp: winners[0].claimTimestamp,
    });
    const dupWithinRetention = await store.tryClaim({
        deliveryId,
        eventName: "push",
    });
    assert.equal(dupWithinRetention.claimed, false);
    assert.equal(dupWithinRetention.inProgress, false);

    clockMs += 7 * 24 * 60 * 60 * 1000 + 1000;
    const afterRetention = await store.tryClaim({ deliveryId, eventName: "push" });
    assert.equal(afterRetention.claimed, true);
});

test("F9 DB: database failure during claim fails safely without invoking downstream actions", async () => {
    let repoLookups = 0;
    let inngestSends = 0;
    const forwardedErrors = [];

    const handler = createGithubWebhookHandler({
        getSecret: () => "whsec-test",
        prisma: {
            webhookDelivery: {
                async create() {
                    const err = new Error("Connection terminated unexpectedly");
                    err.code = "P1001";
                    throw err;
                },
            },
            repository: {
                async findMany() {
                    repoLookups += 1;
                    return [];
                },
            },
        },
        inngest: {
            async send() {
                inngestSends += 1;
            },
        },
    });

    const res = createMockRes();
    await handler(
        createWebhookReq({
            bodyObj: { repository: { id: 1 }, ref: "refs/heads/main", after: "abc" },
        }),
        res,
        (err) => forwardedErrors.push(err)
    );

    assert.equal(forwardedErrors.length, 1);
    assert.equal(forwardedErrors[0].code, "P1001");
    assert.equal(repoLookups, 0);
    assert.equal(inngestSends, 0);
});

// ---------------------------------------------------------------------------
// Frontend Post-Auth Redirect Hardening
// ---------------------------------------------------------------------------
test("Redirect validation: accepts safe internal paths with query/hash and rejects protocol-relative/external/encoded attacks", () => {
    // Valid internal destinations
    assert.equal(isSafePostAuthRedirect("/dashboard"), true);
    assert.equal(
        sanitizePostAuthRedirect("/repos/repo_123/wiki?page=architecture#section-2"),
        "/repos/repo_123/wiki?page=architecture#section-2"
    );
    assert.equal(
        sanitizePostAuthRedirect("/repos/repo_123/ask?q=100%25#latest"),
        "/repos/repo_123/ask?q=100%25#latest"
    );

    // Malicious / invalid destinations -> rejected and normalized to "/dashboard"
    const invalidTargets = [
        "//evil.example",
        " //evil.example",
        "///evil.example",
        "/\\evil.example",
        "\\/evil.example",
        "/repos\\evil",
        "https://evil.example/dashboard",
        "http://evil.example",
        "javascript:alert(1)",
        "/%2f/evil.example",
        "/%2Fevil.example",
        "/%5cevil.example",
        "/%E0%A4%A",
        "dashboard",
        "",
        null,
        undefined,
    ];

    for (const bad of invalidTargets) {
        assert.equal(
            isSafePostAuthRedirect(bad),
            false,
            `Expected rejection for redirect target: ${String(bad)}`
        );
        assert.equal(
            sanitizePostAuthRedirect(bad, { fallback: "/dashboard" }),
            "/dashboard"
        );
    }
});

// ---------------------------------------------------------------------------
// Backend Logout Origin Validation
// ---------------------------------------------------------------------------
test("Logout Origin validation: allows configured FRONTEND_URL origin and non-browser absent-origin, rejects cross-site/malformed/opaque origins", async () => {
    const env = { FRONTEND_URL: "https://app.autowiki.dev/dashboard" };

    const makeReq = (headers = {}) => ({
        cookies: headers.sessionToken ? { autowiki_session: headers.sessionToken } : {},
        get(name) {
            return headers[String(name).toLowerCase()];
        },
    });

    // Helper unit assertions
    assert.equal(
        validateLogoutRequestOrigin(
            makeReq({ origin: "https://app.autowiki.dev", host: "evil.internal" }),
            env
        ).ok,
        true
    );
    assert.equal(
        validateLogoutRequestOrigin(
            makeReq({ origin: "https://evil.example" }),
            env
        ).status,
        403
    );
    assert.equal(
        validateLogoutRequestOrigin(makeReq({ origin: "null" }), env).status,
        403
    );
    assert.equal(
        validateLogoutRequestOrigin(makeReq({ origin: "not a url" }), env).status,
        403
    );
    assert.equal(
        validateLogoutRequestOrigin(
            makeReq({ referer: "https://evil.example/page" }),
            env
        ).status,
        403
    );
    assert.equal(
        validateLogoutRequestOrigin(
            makeReq({ referer: "https://app.autowiki.dev/settings" }),
            env
        ).ok,
        true
    );
    assert.deepEqual(validateLogoutRequestOrigin(makeReq({}), env), {
        ok: true,
        policy: "non-browser-no-origin",
    });

    // Handler integration: mismatched Origin rejects BEFORE deleting session or clearing cookie
    const deletedWhere = [];
    const logoutHandler = createLogoutHandler({
        getEnv: () => env,
        prisma: {
            session: {
                async deleteMany({ where }) {
                    deletedWhere.push(where);
                    return { count: 1 };
                },
            },
        },
    });

    const badOriginRes = createMockRes();
    await logoutHandler(
        makeReq({
            origin: "https://attacker.example",
            "x-forwarded-host": "app.autowiki.dev",
            sessionToken: "raw-token-123",
        }),
        badOriginRes,
        (err) => {
            throw err;
        }
    );
    assert.equal(badOriginRes.statusCode, 403);
    assert.equal(deletedWhere.length, 0);
    assert.equal(badOriginRes.clearedCookies.length, 0);

    // Matching Origin deletes hashed session and clears cookie
    const okRes = createMockRes();
    await logoutHandler(
        makeReq({
            origin: "https://app.autowiki.dev",
            sessionToken: "raw-token-123",
        }),
        okRes,
        (err) => {
            throw err;
        }
    );
    assert.equal(okRes.statusCode, 200);
    assert.deepEqual(okRes.body, { ok: true });
    assert.deepEqual(deletedWhere, [{ tokenHash: hashToken("raw-token-123") }]);
    assert.equal(okRes.clearedCookies.length, 1);
    assert.equal(okRes.clearedCookies[0].name, "autowiki_session");
    assert.deepEqual(okRes.clearedCookies[0].options, { path: "/" });
});
