import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

// Ensure Prisma lazy client initializes safely in unit tests without live DB calls.
process.env.DATABASE_URL ??= "postgresql://dummy:dummy@127.0.0.1:59999/dummy";

const { createApp } = await import("../src/app.js");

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

function buildDiagnosticTestApp({ env, prisma }) {
    const emptyRouter = express.Router();
    return createApp({
        env,
        prisma,
        inngestHandler: (_req, res) => res.json({ ok: true }),
        webhooksHandler: emptyRouter,
        authHandler: emptyRouter,
        githubHandler: emptyRouter,
        reposHandler: emptyRouter,
    });
}

test("DB diagnostic endpoint: valid token runs SELECT 1 AS ok and returns minimal success JSON", async () => {
    const queries = [];
    const mockPrisma = {
        async $queryRaw(strings, ...values) {
            queries.push({ sql: strings.join("?"), values });
            return [{ ok: 1 }];
        },
    };

    const app = buildDiagnosticTestApp({
        env: {
            NODE_ENV: "development",
            DB_DIAGNOSTIC_TOKEN: "diag-secret-token-123",
        },
        prisma: mockPrisma,
    });

    await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/__internal/db-check`, {
            headers: {
                "x-db-diagnostic-token": "diag-secret-token-123",
            },
        });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), {
            ok: true,
            database: "connected",
        });
        assert.equal(queries.length, 1);
        assert.equal(queries[0].sql.trim(), "SELECT 1 AS ok");
        assert.equal(queries[0].values.length, 0);
    });
});

test("DB diagnostic endpoint: missing, invalid, unequal-length, or unset token returns 404 without querying DB", async () => {
    let queryCount = 0;
    const mockPrisma = {
        async $queryRaw() {
            queryCount += 1;
            return [{ ok: 1 }];
        },
    };

    const configuredApp = buildDiagnosticTestApp({
        env: {
            NODE_ENV: "development",
            DB_DIAGNOSTIC_TOKEN: "diag-secret-token-123",
        },
        prisma: mockPrisma,
    });

    await withServer(configuredApp, async (baseUrl) => {
        // Missing header
        const missingRes = await fetch(`${baseUrl}/__internal/db-check`);
        assert.equal(missingRes.status, 404);
        assert.equal(await missingRes.text(), "");

        // Wrong token of equal length
        const wrongSameLenRes = await fetch(`${baseUrl}/__internal/db-check`, {
            headers: { "x-db-diagnostic-token": "diag-secret-token-999" },
        });
        assert.equal(wrongSameLenRes.status, 404);

        // Wrong token of unequal length
        const wrongDiffLenRes = await fetch(`${baseUrl}/__internal/db-check`, {
            headers: { "x-db-diagnostic-token": "short" },
        });
        assert.equal(wrongDiffLenRes.status, 404);
    });

    // Unset DB_DIAGNOSTIC_TOKEN on server -> always 404 even with header supplied
    const unconfiguredApp = buildDiagnosticTestApp({
        env: {
            NODE_ENV: "development",
            DB_DIAGNOSTIC_TOKEN: "",
        },
        prisma: mockPrisma,
    });

    await withServer(unconfiguredApp, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/__internal/db-check`, {
            headers: { "x-db-diagnostic-token": "anything" },
        });
        assert.equal(res.status, 404);
    });

    assert.equal(queryCount, 0);
});

test("DB diagnostic endpoint: returns generic 503 on database failure without leaking credentials or SQL errors", async () => {
    const mockPrisma = {
        async $queryRaw() {
            throw new Error(
                "connect ECONNREFUSED postgresql://admin:supersecret@db.internal:5432/prod"
            );
        },
    };

    const app = buildDiagnosticTestApp({
        env: {
            NODE_ENV: "development",
            DB_DIAGNOSTIC_TOKEN: "diag-secret-token-123",
        },
        prisma: mockPrisma,
    });

    await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/__internal/db-check`, {
            headers: {
                "x-db-diagnostic-token": "diag-secret-token-123",
            },
        });
        assert.equal(res.status, 503);
        const bodyText = await res.text();
        assert.deepEqual(JSON.parse(bodyText), {
            ok: false,
            error: "Database unavailable",
        });
        assert.equal(bodyText.includes("supersecret"), false);
        assert.equal(bodyText.includes("ECONNREFUSED"), false);
        assert.equal(bodyText.includes("db.internal"), false);
    });
});
