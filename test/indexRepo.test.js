import test from "node:test";
import assert from "node:assert/strict";
import { NonRetriableError, RetryAfterError } from "inngest";

// Prevent `src/lib/prisma.js` top-level env guard from failing when no DB is configured.
process.env.DATABASE_URL ??= "postgresql://dummy:dummy@127.0.0.1:59999/dummy";

const { createIndexRepoHandler, createIndexRepoFailureHandler } = await import(
  "../src/inngest/functions/indexRepo.js"
);
const { replaceNamespaceDocuments } = await import("../src/lib/embeddings.js");
const { StrictGoogleGenerativeAIEmbeddings } = await import("../src/lib/ai.js");

function createStepHarness() {
  const memoized = new Map();
  const executedSteps = [];
  return {
    executedSteps,
    step: {
      async run(id, fn) {
        if (memoized.has(id)) {
          return memoized.get(id);
        }
        executedSteps.push(id);
        const result = await fn();
        memoized.set(id, result);
        return result;
      },
    },
  };
}

function createMockPrisma({ initialStatus = "PENDING", initialChunks = 0 } = {}) {
  const repoState = {
    id: "repo-1",
    githubRepoId: 999,
    owner: "octocat",
    name: "demo",
    fullName: "octocat/demo",
    defaultBranch: "main",
    pineconeNamespace: "user_u1_repo_999",
    status: initialStatus,
    fileCount: initialChunks > 0 ? 5 : 0,
    chunkCount: initialChunks,
    errorMessage: null,
    lastCommitSha: null,
    lastIndexedAt: null,
    user: { githubAccessToken: "encrypted-token" },
  };
  const savedWikiPages = new Map();
  const statusTransitions = [];

  const prisma = {
    repository: {
      async findFirst({ where }) {
        if (where.id !== repoState.id || where.userId !== "u1") return null;
        return repoState;
      },
      async update({ where, data }) {
        assert.equal(where.id, repoState.id);
        Object.assign(repoState, data);
        statusTransitions.push(data.status);
        return repoState;
      },
      async updateMany({ where, data }) {
        if (where.id === repoState.id) {
          Object.assign(repoState, data);
          if (data.status) statusTransitions.push(data.status);
        }
        return { count: 1 };
      },
    },
    user: {
      async findUnique({ where }) {
        if (where.id !== "u1") return null;
        return { githubAccessToken: "encrypted-token" };
      },
    },
    wikiPage: {
      deleteMany({ where }) {
        return { type: "deleteMany", where };
      },
      upsert({ where, update, create }) {
        return { type: "upsert", slug: where.repositoryId_slug.slug, update, create };
      },
    },
    async $transaction(ops) {
      for (const op of ops) {
        if (op.type === "deleteMany") {
          for (const slug of Array.from(savedWikiPages.keys())) {
            if (!op.where.slug.notIn.includes(slug)) {
              savedWikiPages.delete(slug);
            }
          }
        } else if (op.type === "upsert") {
          savedWikiPages.set(op.slug, op.create);
        }
      }
      return [];
    },
  };

  return { prisma, repoState, savedWikiPages, statusTransitions };
}

function makeBaseDeps(prisma, extra = {}) {
  return {
    prisma,
    decryptText: () => "decrypted-gh-token",
    getEmbeddings: () => ({ embedDocuments: async () => [] }),
    getPineconeVectorStore: async () => ({ addVectors: async () => [] }),
    getExpectedEmbeddingDimension: () => 768,
    getEmbeddingBatchSize: () => 20,
    getEmbeddingConcurrency: () => 1,
    clearPineconeNamespace: async () => {},
    replaceNamespaceDocuments: async ({ documents }) => ({
      vectorCount: documents.length,
      ids: documents.map((_, i) => `id-${i}`),
      cleared: true,
    }),
    splitRepoFilesIntoDocuments: async ({ files }) =>
      files.map((f, i) => ({
        pageContent: f.content,
        metadata: { filePath: f.path, chunkIndex: i },
      })),
    generateRepositoryWikiPages: async () => [
      {
        slug: "overview",
        title: "octocat/demo — Overview",
        summary: "Summary",
        order: 0,
        content: "# Overview\nReal content",
      },
    ],
    ...extra,
  };
}

test("1. zero eligible files on first indexing throws NonRetriableError without touching Pinecone, wiki, or READY", async () => {
  const { prisma, repoState, savedWikiPages, statusTransitions } = createMockPrisma({
    initialStatus: "PENDING",
    initialChunks: 0,
  });
  let clearCalls = 0;
  let wikiCalls = 0;

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => ({
        repoMeta: { defaultBranch: "main", commitSha: "abc1234" },
        truncated: false,
        files: [],
      }),
      clearPineconeNamespace: async () => {
        clearCalls += 1;
      },
      generateRepositoryWikiPages: async () => {
        wikiCalls += 1;
        return [];
      },
    })
  );
  const onFailure = createIndexRepoFailureHandler({ prisma });
  const { step } = createStepHarness();

  await assert.rejects(
    async () => {
      try {
        await handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step });
      } catch (error) {
        await onFailure({
          event: { data: { event: { data: { repositoryId: "repo-1" } }, error } },
          error,
        });
        throw error;
      }
    },
    (err) => {
      assert.ok(err instanceof NonRetriableError);
      assert.match(err.message, /no eligible source files/i);
      return true;
    }
  );

  assert.equal(clearCalls, 0);
  assert.equal(wikiCalls, 0);
  assert.equal(savedWikiPages.size, 0);
  assert.equal(repoState.status, "FAILED");
  assert.ok(!statusTransitions.includes("READY"));
  assert.match(repoState.errorMessage, /no eligible source files/i);
});

test("2. zero eligible files after previous successful indexing preserves existing Pinecone vectors and fails cleanly", async () => {
  const existingVectors = new Map([["user_u1_repo_999", [{ id: "vec-1" }]]]);
  const { prisma, repoState, statusTransitions } = createMockPrisma({
    initialStatus: "READY",
    initialChunks: 34,
  });
  let clearCalls = 0;
  let wikiCalls = 0;

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => ({
        repoMeta: { defaultBranch: "main", commitSha: "def5678" },
        truncated: true,
        files: [],
      }),
      clearPineconeNamespace: async (ns) => {
        clearCalls += 1;
        existingVectors.delete(ns);
      },
      generateRepositoryWikiPages: async () => {
        wikiCalls += 1;
        return [];
      },
    })
  );
  const onFailure = createIndexRepoFailureHandler({ prisma });
  const { step } = createStepHarness();

  await assert.rejects(
    async () => {
      try {
        await handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step });
      } catch (error) {
        await onFailure({
          event: { data: { event: { data: { repositoryId: "repo-1" } }, error } },
          error,
        });
        throw error;
      }
    },
    NonRetriableError
  );

  assert.equal(clearCalls, 0);
  assert.equal(wikiCalls, 0);
  assert.equal(existingVectors.get("user_u1_repo_999").length, 1);
  assert.equal(repoState.status, "FAILED");
  assert.equal(repoState.chunkCount, 34);
  assert.ok(!statusTransitions.includes("READY"));
});

test("3. zero generated documents after non-empty file list still guards Pinecone, wiki, and READY", async () => {
  const { prisma, repoState, statusTransitions } = createMockPrisma();
  let clearCalls = 0;
  let wikiCalls = 0;

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => ({
        repoMeta: { defaultBranch: "main", commitSha: "abc1234" },
        truncated: false,
        files: [{ path: "README.md", content: "   " }],
      }),
      splitRepoFilesIntoDocuments: async () => [],
      clearPineconeNamespace: async () => {
        clearCalls += 1;
      },
      generateRepositoryWikiPages: async () => {
        wikiCalls += 1;
        return [];
      },
    })
  );
  const { step } = createStepHarness();

  await assert.rejects(
    () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
    NonRetriableError
  );

  assert.equal(clearCalls, 0);
  assert.equal(wikiCalls, 0);
  assert.equal(repoState.status, "INDEXING");
  assert.ok(!statusTransitions.includes("READY"));
});

test("4. truncated large repository scan WITH eligible files proceeds normally and marks READY", async () => {
  const { prisma, repoState } = createMockPrisma();

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => ({
        repoMeta: { defaultBranch: "main", commitSha: "big1234" },
        truncated: true,
        files: [{ path: "src/index.js", content: "export const ok = true;" }],
      }),
    })
  );
  const { step, executedSteps } = createStepHarness();

  const result = await handler({
    event: { data: { repositoryId: "repo-1", userId: "u1" } },
    step,
  });

  assert.deepEqual(executedSteps, [
    "mark-repository-indexing",
    "scan-and-embed-repository",
    "generate-and-save-wiki",
    "mark-repository-ready",
  ]);
  assert.equal(repoState.status, "READY");
  assert.equal(result.fileCount, 1);
  assert.equal(result.chunkCount, 1);
  assert.equal(result.wikiPageCount, 1);
});

test("5. transient wiki-generation error remains retryable and Inngest checkpoint replay does NOT rerun scanning or embedding", async () => {
  const { prisma, repoState, savedWikiPages } = createMockPrisma();
  let scanCalls = 0;
  let replaceCalls = 0;
  let wikiCalls = 0;

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => {
        scanCalls += 1;
        return {
          repoMeta: { defaultBranch: "main", commitSha: "sha-999" },
          truncated: false,
          files: [{ path: "src/app.js", content: "console.log('hi');" }],
        };
      },
      replaceNamespaceDocuments: async ({ documents }) => {
        replaceCalls += 1;
        return { vectorCount: documents.length, ids: ["v1"], cleared: true };
      },
      generateRepositoryWikiPages: async () => {
        wikiCalls += 1;
        if (wikiCalls === 1) {
          const err = new Error("503 Service Unavailable during wiki generation");
          err.status = 503;
          throw err;
        }
        return [
          {
            slug: "overview",
            title: "octocat/demo — Overview",
            summary: "Overview summary",
            order: 0,
            content: "# Overview\nGenerated after retry",
          },
        ];
      },
    })
  );

  const { step, executedSteps } = createStepHarness();

  // Attempt 1 fails inside `generate-and-save-wiki` with retryable 503 (NOT NonRetriableError).
  await assert.rejects(
    () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
    (err) => {
      assert.equal(err.status, 503);
      assert.ok(!(err instanceof NonRetriableError));
      return true;
    }
  );
  assert.equal(scanCalls, 1);
  assert.equal(replaceCalls, 1);
  assert.equal(wikiCalls, 1);
  assert.equal(repoState.status, "INDEXING");

  // Attempt 2 replays the workflow: completed steps 1 & 2 are memoized and NOT rerun!
  const result = await handler({
    event: { data: { repositoryId: "repo-1", userId: "u1" } },
    step,
  });

  assert.equal(scanCalls, 1);
  assert.equal(replaceCalls, 1);
  assert.equal(wikiCalls, 2);
  assert.deepEqual(executedSteps, [
    "mark-repository-indexing",
    "scan-and-embed-repository",
    "generate-and-save-wiki",
    "generate-and-save-wiki",
    "mark-repository-ready",
  ]);
  assert.equal(repoState.status, "READY");
  assert.equal(savedWikiPages.size, 1);
  assert.equal(result.wikiPageCount, 1);
});

test("6. wiki generation 429 with Retry-After wraps into RetryAfterError without rerunning scan/embed", async () => {
  const { prisma } = createMockPrisma();
  let scanCalls = 0;

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => {
        scanCalls += 1;
        return {
          repoMeta: { defaultBranch: "main", commitSha: "sha-1" },
          truncated: false,
          files: [{ path: "src/app.js", content: "const x = 1;" }],
        };
      },
      generateRepositoryWikiPages: async () => {
        const err = new Error("Gemini 429 rate limit");
        err.status = 429;
        err.response = { headers: { "retry-after": "30" } };
        throw err;
      },
    })
  );
  const { step } = createStepHarness();

  await assert.rejects(
    () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "30");
      return true;
    }
  );
  assert.equal(scanCalls, 1);
});

test("7. permanent wiki-generation error (400/401/403/404) throws NonRetriableError without retrying", async () => {
  for (const status of [400, 401, 403, 404]) {
    const { prisma, repoState } = createMockPrisma();
    let scanCalls = 0;
    let wikiCalls = 0;

    const handler = createIndexRepoHandler(
      makeBaseDeps(prisma, {
        scanRepositoryFiles: async () => {
          scanCalls += 1;
          return {
            repoMeta: { defaultBranch: "main", commitSha: "sha-1" },
            truncated: false,
            files: [{ path: "src/app.js", content: "const x = 1;" }],
          };
        },
        generateRepositoryWikiPages: async () => {
          wikiCalls += 1;
          const err = new Error(`Permanent Gemini error (${status})`);
          err.status = status;
          throw err;
        },
      })
    );
    const { step } = createStepHarness();

    await assert.rejects(
      () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
      NonRetriableError
    );
    assert.equal(scanCalls, 1);
    assert.equal(wikiCalls, 1);
    assert.equal(repoState.status, "INDEXING");
  }
});

const REAL_SDK_429_DETAILS = [
  {
    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
    violations: [
      {
        quotaMetric: "generativelanguage.googleapis.com/embed_content_free_tier_requests",
        quotaValue: "100",
      },
    ],
  },
  {
    "@type": "type.googleapis.com/google.rpc.RetryInfo",
    retryDelay: "48s",
  },
];

const REAL_SDK_429_MESSAGE = `[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents: [429 Too Many Requests] You exceeded your current quota. ${JSON.stringify(
  REAL_SDK_429_DETAILS
)}`;

test("8. exact Google SDK 429 error with RetryInfo 48s flows end-to-end into RetryAfterError (48s) without short retries or clearing Pinecone", async () => {
  const { prisma, repoState } = createMockPrisma({ initialStatus: "READY", initialChunks: 10 });
  let batchCalls = 0;
  let clearCalls = 0;
  let addVectorsCalls = 0;

  const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
    apiKey: "dummy-test-key-never-called",
    model: "gemini-embedding-001",
    outputDimensionality: 768,
    maxRetries: 0,
  });
  strictEmbeddings.client = {
    async batchEmbedContents() {
      batchCalls += 1;
      // String-form Google SDK error (no `.response` headers; only SDK message + details)
      const sdkErr = new Error(REAL_SDK_429_MESSAGE);
      throw sdkErr;
    },
  };

  const handler = createIndexRepoHandler(
    makeBaseDeps(prisma, {
      scanRepositoryFiles: async () => ({
        repoMeta: { defaultBranch: "main", commitSha: "sha-429" },
        truncated: false,
        files: [{ path: "src/app.js", content: "export const a = 1;" }],
      }),
      getEmbeddings: () => strictEmbeddings,
      getPineconeVectorStore: async () => ({
        async addVectors() {
          addVectorsCalls += 1;
          return [];
        },
      }),
      clearPineconeNamespace: async () => {
        clearCalls += 1;
      },
      replaceNamespaceDocuments,
    })
  );
  const { step } = createStepHarness();

  await assert.rejects(
    () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "48");
      assert.ok(!(err instanceof NonRetriableError));
      return true;
    }
  );

  // Must NOT burn 500ms/1000ms short retries when Google specified 48s, and must NOT clear Pinecone!
  assert.equal(batchCalls, 1);
  assert.equal(clearCalls, 0);
  assert.equal(addVectorsCalls, 0);
  assert.equal(repoState.status, "INDEXING");
});

test("9. structured 429 and detail-less 429 remain RetryAfterError / transient in indexRepo (never NonRetriableError)", async () => {
  // Structured 429 with errorDetails (48s)
  {
    const { prisma } = createMockPrisma();
    let batchCalls = 0;
    const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
      apiKey: "dummy-test-key",
      model: "gemini-embedding-001",
      outputDimensionality: 768,
      maxRetries: 0,
    });
    strictEmbeddings.client = {
      async batchEmbedContents() {
        batchCalls += 1;
        const err = new Error("Rate limit");
        err.status = 429;
        err.errorDetails = REAL_SDK_429_DETAILS;
        throw err;
      },
    };
    const handler = createIndexRepoHandler(
      makeBaseDeps(prisma, {
        scanRepositoryFiles: async () => ({
          repoMeta: { defaultBranch: "main", commitSha: "s1" },
          truncated: false,
          files: [{ path: "a.js", content: "const a = 1;" }],
        }),
        getEmbeddings: () => strictEmbeddings,
        replaceNamespaceDocuments,
      })
    );
    const { step } = createStepHarness();
    await assert.rejects(
      () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
      (err) => err instanceof RetryAfterError && err.retryAfter === "48"
    );
    assert.equal(batchCalls, 1);
  }

  // Headerless / detail-less 429 stays transient (NOT NonRetriableError)
  {
    const { prisma } = createMockPrisma();
    let batchCalls = 0;
    const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
      apiKey: "dummy-test-key",
      model: "gemini-embedding-001",
      outputDimensionality: 768,
      maxRetries: 0,
    });
    strictEmbeddings.client = {
      async batchEmbedContents() {
        batchCalls += 1;
        const err = new Error("[429 Too Many Requests] Temporarily overloaded");
        err.status = 429;
        throw err;
      },
    };
    const handler = createIndexRepoHandler(
      makeBaseDeps(prisma, {
        scanRepositoryFiles: async () => ({
          repoMeta: { defaultBranch: "main", commitSha: "s1" },
          truncated: false,
          files: [{ path: "a.js", content: "const a = 1;" }],
        }),
        getEmbeddings: () => strictEmbeddings,
        replaceNamespaceDocuments: (opts) =>
          replaceNamespaceDocuments({ ...opts, retryBaseDelayMs: 1, interBatchDelayMs: 0 }),
      })
    );
    const { step } = createStepHarness();
    await assert.rejects(
      () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
      (err) => {
        assert.ok(!(err instanceof NonRetriableError));
        assert.equal(err.status, 429);
        assert.equal(err.isTransient, true);
        return true;
      }
    );
    assert.equal(batchCalls, 3);
  }
});

test("10. HTTP 403 quota error is retryable while permanent 400 and 401 embedding errors become NonRetriableError", async () => {
  // 403 QuotaFailure without RetryInfo -> transient retry, NOT NonRetriableError
  {
    const { prisma } = createMockPrisma();
    let batchCalls = 0;
    const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
      apiKey: "dummy-test-key",
      model: "gemini-embedding-001",
      outputDimensionality: 768,
      maxRetries: 0,
    });
    strictEmbeddings.client = {
      async batchEmbedContents() {
        batchCalls += 1;
        const err = new Error("[403 Forbidden] Quota exceeded");
        err.status = 403;
        err.errorDetails = [
          {
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            violations: [{ quotaMetric: "embed_content_requests", quotaValue: "100" }],
          },
        ];
        throw err;
      },
    };
    const handler = createIndexRepoHandler(
      makeBaseDeps(prisma, {
        scanRepositoryFiles: async () => ({
          repoMeta: { defaultBranch: "main", commitSha: "s1" },
          truncated: false,
          files: [{ path: "a.js", content: "const a = 1;" }],
        }),
        getEmbeddings: () => strictEmbeddings,
        replaceNamespaceDocuments: (opts) =>
          replaceNamespaceDocuments({ ...opts, retryBaseDelayMs: 1, interBatchDelayMs: 0 }),
      })
    );
    const { step } = createStepHarness();
    await assert.rejects(
      () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
      (err) => !(err instanceof NonRetriableError) && err.status === 403 && err.isTransient === true
    );
    assert.equal(batchCalls, 3);
  }

  // Permanent 400 and 401 -> NonRetriableError on attempt 1
  for (const status of [400, 401]) {
    const { prisma } = createMockPrisma();
    let batchCalls = 0;
    const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
      apiKey: "dummy-test-key",
      model: "gemini-embedding-001",
      outputDimensionality: 768,
      maxRetries: 0,
    });
    strictEmbeddings.client = {
      async batchEmbedContents() {
        batchCalls += 1;
        const err = new Error(`[${status}] Invalid request or API key`);
        err.status = status;
        throw err;
      },
    };
    const handler = createIndexRepoHandler(
      makeBaseDeps(prisma, {
        scanRepositoryFiles: async () => ({
          repoMeta: { defaultBranch: "main", commitSha: "s1" },
          truncated: false,
          files: [{ path: "a.js", content: "const a = 1;" }],
        }),
        getEmbeddings: () => strictEmbeddings,
        replaceNamespaceDocuments,
      })
    );
    const { step } = createStepHarness();
    await assert.rejects(
      () => handler({ event: { data: { repositoryId: "repo-1", userId: "u1" } }, step }),
      NonRetriableError
    );
    assert.equal(batchCalls, 1);
  }
});
