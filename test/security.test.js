import test from "node:test";
import assert from "node:assert/strict";

// Ensure Prisma lazy client initializes safely in unit tests without touching any live DB.
process.env.DATABASE_URL ??= "postgresql://dummy:dummy@127.0.0.1:59999/dummy";

const {
  assertProductionInngestConfig,
  createErrorHandler,
  resolveTrustProxySetting,
} = await import("../src/lib/security.js");
const {
  MAX_CHAT_QUESTION_CHARS,
  buildBoundedChatHistory,
} = await import("../src/lib/rag.js");
const { parseRepoIdentifier } = await import("../src/lib/scanner.js");
const { createIndexRepoRouteHandler, createPostChatHandler } = await import(
  "../src/routes/repos.js"
);

function createMockRes() {
  return {
    statusCode: 200,
    headersSent: false,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.headersSent = true;
      this.body = payload;
      return this;
    },
  };
}

// ---------------------------------------------------------------------------
// F3: Global error handler sanitization
// ---------------------------------------------------------------------------
test("F3: sanitizes 500 errors while logging server-side and preserving safe 4xx messages", () => {
  const logged = [];
  const handler = createErrorHandler({ logger: { error: (e) => logged.push(e) } });

  // Unexpected internal error (no status) -> generic 500, no leaked DB/URL details
  const res500 = createMockRes();
  handler(
    new Error("SELECT * FROM users failed at db.internal.example:5432"),
    {},
    res500,
    () => {}
  );
  assert.equal(res500.statusCode, 500);
  assert.deepEqual(res500.body, { error: "Internal Server Error" });
  assert.equal(logged.length, 1);

  // Explicit 503 / 500 error -> generic 500 sanitized
  const resUpstream = createMockRes();
  const upstreamErr = new Error("Pinecone API error at https://secret-index-host");
  upstreamErr.status = 502;
  handler(upstreamErr, {}, resUpstream, () => {});
  assert.equal(resUpstream.statusCode, 500);
  assert.deepEqual(resUpstream.body, { error: "Internal Server Error" });

  // Safe 4xx message preserved
  const res404 = createMockRes();
  const safe4xx = Object.assign(new Error("Repository not found."), {
    status: 404,
    expose: true,
  });
  handler(safe4xx, {}, res404, () => {});
  assert.equal(res404.statusCode, 404);
  assert.deepEqual(res404.body, { error: "Repository not found." });

  // Non-exposed 4xx hides internal detail
  const resHidden4xx = createMockRes();
  const hidden4xx = Object.assign(new Error("Internal parser token XYZ"), {
    status: 400,
    expose: false,
  });
  handler(hidden4xx, {}, resHidden4xx, () => {});
  assert.equal(resHidden4xx.statusCode, 400);
  assert.deepEqual(resHidden4xx.body, { error: "Bad Request" });
});

// ---------------------------------------------------------------------------
// F4: Production Inngest configuration safeguard
// ---------------------------------------------------------------------------
test("F4: rejects unsafe Inngest config in production and allows local dev config", () => {
  assert.throws(
    () =>
      assertProductionInngestConfig({
        NODE_ENV: "production",
        INNGEST_DEV: "1",
        INNGEST_SIGNING_KEY: "signkey-test",
        INNGEST_EVENT_KEY: "evtkey-test",
      }),
    /INNGEST_DEV cannot be enabled/i
  );

  assert.throws(
    () =>
      assertProductionInngestConfig({
        NODE_ENV: "production",
        INNGEST_DEV: "http://localhost:8288",
        INNGEST_SIGNING_KEY: "signkey-test",
        INNGEST_EVENT_KEY: "evtkey-test",
      }),
    /INNGEST_DEV cannot be enabled/i
  );

  assert.throws(
    () =>
      assertProductionInngestConfig({
        NODE_ENV: "production",
        INNGEST_DEV: "",
        INNGEST_SIGNING_KEY: "",
        INNGEST_EVENT_KEY: "evtkey-test",
      }),
    /INNGEST_SIGNING_KEY must be set/i
  );

  assert.throws(
    () =>
      assertProductionInngestConfig({
        NODE_ENV: "production",
        INNGEST_DEV: "",
        INNGEST_SIGNING_KEY: "signkey-prod-dummy",
        INNGEST_EVENT_KEY: "",
      }),
    /INNGEST_EVENT_KEY must be set/i
  );

  assert.doesNotThrow(() =>
    assertProductionInngestConfig({
      NODE_ENV: "production",
      INNGEST_SIGNING_KEY: "signkey-prod-dummy",
      INNGEST_EVENT_KEY: "evtkey-prod-dummy",
    })
  );

  assert.doesNotThrow(() =>
    assertProductionInngestConfig({
      NODE_ENV: "development",
      INNGEST_DEV: "1",
    })
  );
});

test("Render proxy guard: resolves trust proxy hops safely by environment", () => {
  assert.equal(resolveTrustProxySetting({ NODE_ENV: "development" }), false);
  assert.equal(resolveTrustProxySetting({ NODE_ENV: "production" }), 1);
  assert.equal(
    resolveTrustProxySetting({ NODE_ENV: "production", TRUST_PROXY: "false" }),
    false
  );
  assert.equal(
    resolveTrustProxySetting({ NODE_ENV: "production", TRUST_PROXY: "true" }),
    1
  );
  assert.equal(
    resolveTrustProxySetting({ NODE_ENV: "development", TRUST_PROXY: "2" }),
    2
  );
});

// ---------------------------------------------------------------------------
// F2: Chat question length and history limits
// ---------------------------------------------------------------------------
test("F2: rejects oversized chat questions (> 4000 chars) and keeps valid questions untruncated", async () => {
  let dbQueried = false;
  let ragCalledWith = null;

  const handler = createPostChatHandler({
    prisma: {
      repository: {
        async findFirst() {
          dbQueried = true;
          return {
            id: "repo-1",
            fullName: "octocat/demo",
            status: "READY",
            pineconeNamespace: "ns-1",
          };
        },
      },
      chatSession: {
        async create() {
          return { id: "chat-1" };
        },
        update(args) {
          return args;
        },
      },
      chatMessage: {
        create(args) {
          return args.data;
        },
      },
      async $transaction(ops) {
        return ops;
      },
    },
    answerRepositoryQuestion: async (params) => {
      ragCalledWith = params;
      return { answer: "Answer text", sources: ["src/index.js"] };
    },
  });

  // Oversized question -> 400 without touching DB or Gemini
  const reqTooLong = {
    params: { id: "repo-1" },
    user: { id: "u1" },
    body: { question: "a".repeat(MAX_CHAT_QUESTION_CHARS + 1) },
  };
  const resTooLong = createMockRes();
  await handler(reqTooLong, resTooLong, (e) => {
    throw e;
  });
  assert.equal(resTooLong.statusCode, 400);
  assert.match(resTooLong.body.error, /4000 characters/);
  assert.equal(dbQueried, false);
  assert.equal(ragCalledWith, null);

  // Exactly 4000 chars -> accepted intact without truncation
  const maxQuestion = "x".repeat(MAX_CHAT_QUESTION_CHARS);
  const reqValid = {
    params: { id: "repo-1" },
    user: { id: "u1" },
    body: { question: maxQuestion },
  };
  const resValid = createMockRes();
  await handler(reqValid, resValid, (e) => {
    throw e;
  });
  assert.equal(resValid.statusCode, 200);
  assert.equal(ragCalledWith.question.length, MAX_CHAT_QUESTION_CHARS);
});

test("F2: buildBoundedChatHistory caps per-message length and total history budget", () => {
  const history = [
    { role: "USER", content: "oldest ".repeat(200) },
    { role: "ASSISTANT", content: "middle ".repeat(300) },
    { role: "USER", content: "latest short question" },
  ];

  const bounded = buildBoundedChatHistory(history, {
    maxMessages: 10,
    maxMessageChars: 200,
    maxTotalChars: 350,
  });

  assert.equal(bounded.length, 2);
  assert.equal(bounded[0].content.length, 200);
  assert.ok(bounded[0].content.endsWith("..."));
  assert.equal(bounded[1].content, "latest short question");
  const totalLen = bounded.reduce((sum, m) => sum + m.content.length, 0);
  assert.ok(totalLen <= 350);
});

// ---------------------------------------------------------------------------
// F5: GitHub repository identifier & URL validation
// ---------------------------------------------------------------------------
test("F5: accepts valid github.com URLs, fullName, and branch names", () => {
  assert.deepEqual(
    parseRepoIdentifier({ repoUrl: "https://github.com/jnimit11/autowiki" }),
    {
      owner: "jnimit11",
      repo: "autowiki",
      fullName: "jnimit11/autowiki",
      branch: undefined,
    }
  );

  assert.deepEqual(
    parseRepoIdentifier({
      repoUrl: "https://www.github.com/acme-labs/cinevo--ticket-booking-platform.git/",
      branch: "feature/auth-v2",
    }),
    {
      owner: "acme-labs",
      repo: "cinevo--ticket-booking-platform",
      fullName: "acme-labs/cinevo--ticket-booking-platform",
      branch: "feature/auth-v2",
    }
  );

  assert.deepEqual(
    parseRepoIdentifier({
      fullName: "octocat/.github",
      branch: "release/1.0.0",
    }),
    {
      owner: "octocat",
      repo: ".github",
      fullName: "octocat/.github",
      branch: "release/1.0.0",
    }
  );
});

test("F5: rejects non-GitHub hosts, embedded credentials, query/hash tricks, bad protocols, and malformed identifiers", () => {
  const invalidInputs = [
    { repoUrl: "https://evil.com/octocat/repo" },
    { repoUrl: "https://gitlab.com/octocat/repo" },
    { repoUrl: "https://github.com:8443/octocat/repo" },
    { repoUrl: "https://user:pass@github.com/octocat/repo" },
    { repoUrl: "ftp://github.com/octocat/repo" },
    { repoUrl: "javascript:alert(1)//github.com/a/b" },
    { repoUrl: "https://github.com/octocat/repo?admin=true" },
    { repoUrl: "https://github.com/octocat/repo#fragment" },
    { repoUrl: "https://github.com/octocat/repo/issues/1" },
    { repoUrl: "https://github.com/octocat" },
    { fullName: "-invalid/repo" },
    { fullName: "octocat/.." },
    { fullName: "octocat/bad repo" },
    { fullName: "octocat/repo/extra" },
    { owner: "octocat", repo: "ok", branch: "bad..branch" },
    { owner: "octocat", repo: "ok", branch: "-leading-dash" },
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => parseRepoIdentifier(input),
      Error,
      `Expected rejection for ${JSON.stringify(input)}`
    );
  }
});

// ---------------------------------------------------------------------------
// F6: Duplicate active indexing protection
// ---------------------------------------------------------------------------
test("F6: prevents duplicate indexing when repository is PENDING or INDEXING", async () => {
  for (const activeStatus of ["PENDING", "INDEXING"]) {
    let inngestCalls = 0;
    let updateManyCalls = 0;

    const handler = createIndexRepoRouteHandler({
      prisma: {
        user: {
          async findUnique() {
            return { githubAccessToken: "enc-token" };
          },
        },
        repository: {
          async findUnique() {
            return {
              id: "repo-1",
              fullName: "octocat/demo",
              status: activeStatus,
            };
          },
          async updateMany() {
            updateManyCalls += 1;
            return { count: 0 };
          },
        },
      },
      decryptText: () => "gh-token",
      createUserOctokit: () => ({
        rest: {
          repos: {
            async get() {
              return {
                data: {
                  id: 123,
                  name: "demo",
                  full_name: "octocat/demo",
                  owner: { login: "octocat" },
                  default_branch: "main",
                  private: false,
                },
              };
            },
          },
        },
      }),
      inngest: {
        async send() {
          inngestCalls += 1;
          return { ids: ["evt-1"] };
        },
      },
    });

    const res = createMockRes();
    await handler(
      { user: { id: "u1" }, body: { fullName: "octocat/demo" } },
      res,
      (e) => {
        throw e;
      }
    );

    assert.equal(res.statusCode, 202);
    assert.equal(res.body.queued, false);
    assert.equal(res.body.alreadyInProgress, true);
    assert.equal(res.body.repository.status, activeStatus);
    assert.equal(inngestCalls, 0);
    assert.equal(updateManyCalls, 0);
  }
});

test("F6: allows normal re-indexing when repository is READY or FAILED", async () => {
  for (const terminalStatus of ["READY", "FAILED"]) {
    let currentStatus = terminalStatus;
    let inngestCalls = 0;

    const handler = createIndexRepoRouteHandler({
      prisma: {
        user: {
          async findUnique() {
            return { githubAccessToken: "enc-token" };
          },
        },
        repository: {
          async findUnique() {
            return {
              id: "repo-1",
              fullName: "octocat/demo",
              status: currentStatus,
              defaultBranch: "main",
            };
          },
          async updateMany({ where, data }) {
            assert.deepEqual(where.status, { notIn: ["PENDING", "INDEXING"] });
            currentStatus = data.status;
            return { count: 1 };
          },
        },
      },
      decryptText: () => "gh-token",
      createUserOctokit: () => ({
        rest: {
          repos: {
            async get() {
              return {
                data: {
                  id: 123,
                  name: "demo",
                  full_name: "octocat/demo",
                  owner: { login: "octocat" },
                  default_branch: "main",
                  private: false,
                },
              };
            },
          },
        },
      }),
      inngest: {
        async send(payload) {
          inngestCalls += 1;
          assert.equal(payload.data.repositoryId, "repo-1");
          return { ids: ["evt-requeued"] };
        },
      },
    });

    const res = createMockRes();
    await handler(
      { user: { id: "u1" }, body: { fullName: "octocat/demo" } },
      res,
      (e) => {
        throw e;
      }
    );

    assert.equal(res.statusCode, 202);
    assert.equal(res.body.queued, true);
    assert.equal(res.body.repository.status, "PENDING");
    assert.deepEqual(res.body.eventIds, ["evt-requeued"]);
    assert.equal(inngestCalls, 1);
  }
});

test("F6 race fix: concurrent first-connect requests claim repo atomically via P2002 and dispatch only one event", async () => {
  const repoRows = new Map();
  let createAttempts = 0;
  let inngestEvents = [];
  let bothLookupsSeenResolve;
  let lookupCount = 0;
  const bothLookupsSeen = new Promise((resolve) => {
    bothLookupsSeenResolve = resolve;
  });

  const handler = createIndexRepoRouteHandler({
    prisma: {
      user: {
        async findUnique() {
          return { githubAccessToken: "enc-token" };
        },
      },
      repository: {
        async findUnique({ where }) {
          const key = `${where.userId_fullName.userId}:${where.userId_fullName.fullName}`;
          lookupCount += 1;
          // Synchronize initial reads so both concurrent callers observe null before either creates.
          if (lookupCount <= 2) {
            if (lookupCount === 2) {
              bothLookupsSeenResolve();
            }
            await bothLookupsSeen;
          }
          const existing = repoRows.get(key);
          return existing ? { ...existing } : null;
        },
        async create({ data }) {
          createAttempts += 1;
          const key = `${data.userId}:${data.fullName}`;
          if (repoRows.has(key)) {
            const err = new Error(
              "Unique constraint failed on the fields: (`userId`,`fullName`)"
            );
            err.code = "P2002";
            throw err;
          }
          const created = { id: "repo-first-1", ...data };
          repoRows.set(key, created);
          return { ...created };
        },
        async updateMany({ where, data }) {
          for (const row of repoRows.values()) {
            if (
              row.id === where.id &&
              !where.status.notIn.includes(row.status)
            ) {
              Object.assign(row, data);
              return { count: 1 };
            }
          }
          return { count: 0 };
        },
      },
    },
    decryptText: () => "gh-token",
    createUserOctokit: () => ({
      rest: {
        repos: {
          async get() {
            return {
              data: {
                id: 555,
                name: "fresh-repo",
                full_name: "octocat/fresh-repo",
                owner: { login: "octocat" },
                default_branch: "main",
                private: false,
              },
            };
          },
        },
      },
    }),
    inngest: {
      async send(payload) {
        inngestEvents.push(payload);
        return { ids: [`evt-${inngestEvents.length}`] };
      },
    },
  });

  const res1 = createMockRes();
  const res2 = createMockRes();

  await Promise.all([
    handler({ user: { id: "u1" }, body: { fullName: "octocat/fresh-repo" } }, res1, (e) => {
      throw e;
    }),
    handler({ user: { id: "u1" }, body: { fullName: "octocat/fresh-repo" } }, res2, (e) => {
      throw e;
    }),
  ]);

  assert.equal(createAttempts, 2);
  assert.equal(inngestEvents.length, 1);

  const responses = [res1, res2];
  const queuedResponses = responses.filter((r) => r.body.queued === true);
  const duplicateResponses = responses.filter(
    (r) => r.body.queued === false && r.body.alreadyInProgress === true
  );
  assert.equal(queuedResponses.length, 1);
  assert.equal(duplicateResponses.length, 1);
  assert.equal(queuedResponses[0].statusCode, 202);
  assert.equal(duplicateResponses[0].statusCode, 202);
  assert.equal(duplicateResponses[0].body.repository.id, "repo-first-1");
});

test("F6 race fix: non-P2002 Prisma failure during repository creation propagates to error middleware", async () => {
  const forwardedErrors = [];
  let inngestCalls = 0;

  const handler = createIndexRepoRouteHandler({
    prisma: {
      user: {
        async findUnique() {
          return { githubAccessToken: "enc-token" };
        },
      },
      repository: {
        async findUnique() {
          return null;
        },
        async create() {
          const err = new Error("Connection pool timeout on raw host db.internal");
          err.code = "P1001";
          throw err;
        },
      },
    },
    decryptText: () => "gh-token",
    createUserOctokit: () => ({
      rest: {
        repos: {
          async get() {
            return {
              data: {
                id: 556,
                name: "fresh-repo",
                full_name: "octocat/fresh-repo",
                owner: { login: "octocat" },
                default_branch: "main",
                private: false,
              },
            };
          },
        },
      },
    }),
    inngest: {
      async send() {
        inngestCalls += 1;
        return { ids: ["evt-should-not-send"] };
      },
    },
  });

  const res = createMockRes();
  await handler(
    { user: { id: "u1" }, body: { fullName: "octocat/fresh-repo" } },
    res,
    (err) => forwardedErrors.push(err)
  );

  assert.equal(forwardedErrors.length, 1);
  assert.equal(forwardedErrors[0].code, "P1001");
  assert.equal(inngestCalls, 0);
});
