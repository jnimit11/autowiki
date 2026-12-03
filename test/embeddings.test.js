import test from "node:test";
import assert from "node:assert/strict";
import { RetryAfterError } from "inngest";
import {
  EmbeddingBatchError,
  EmbeddingValidationError,
  extractErrorStatus,
  extractRetryAfterValue,
  generateValidatedEmbeddings,
  hasGoogleQuotaOrRateLimitDetails,
  isPermanentGeminiError,
  isTransientGeminiError,
  maybeWrapRateLimitError,
  replaceNamespaceDocuments,
} from "../src/lib/embeddings.js";
import {
  clearPineconeNamespace,
  getEmbeddings,
  StrictGoogleGenerativeAIEmbeddings,
} from "../src/lib/ai.js";

function makeVector(dimension = 768, fillValue = 0.01) {
  return Array.from({ length: dimension }, (_, idx) => fillValue + idx * 0.0001);
}

function makeDocs(count) {
  return Array.from({ length: count }, (_, idx) => ({
    pageContent: `File: src/file_${idx}.js\n\nexport const v = ${idx};`,
    metadata: { filePath: `src/file_${idx}.js`, chunkIndex: idx },
  }));
}

test("1. generates 768-dimensional vectors across controlled batches with bounded concurrency", async () => {
  const docs = makeDocs(5);
  const batchSizesSeen = [];
  let inFlight = 0;
  let maxObservedInFlight = 0;

  const mockEmbeddings = {
    async embedDocuments(texts) {
      inFlight += 1;
      maxObservedInFlight = Math.max(maxObservedInFlight, inFlight);
      batchSizesSeen.push(texts.length);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return texts.map(() => makeVector(768));
    },
  };

  const vectors = await generateValidatedEmbeddings(docs, {
    embeddings: mockEmbeddings,
    batchSize: 2,
    concurrency: 1,
    expectedDimension: 768,
    interBatchDelayMs: 0,
  });

  assert.equal(vectors.length, 5);
  assert.deepEqual(batchSizesSeen, [2, 2, 1]);
  assert.equal(maxObservedInFlight, 1);
  assert.ok(vectors.every((v) => v.length === 768));
});

test("2. rejects empty embeddings ([] -> 0 dimensions)", async () => {
  const docs = makeDocs(2);
  const mockEmbeddings = {
    async embedDocuments() {
      return [makeVector(768), []];
    },
  };

  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: mockEmbeddings,
        expectedDimension: 768,
        interBatchDelayMs: 0,
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingValidationError);
      assert.match(err.message, /Empty embedding vector at document index 1/i);
      assert.equal(err.isTransient, false);
      return true;
    }
  );
});

test("3. rejects incorrect embedding dimensions", async () => {
  const docs = makeDocs(1);
  const mockEmbeddings = {
    async embedDocuments() {
      return [makeVector(512)];
    },
  };

  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: mockEmbeddings,
        expectedDimension: 768,
        interBatchDelayMs: 0,
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingValidationError);
      assert.match(err.message, /dimension 512 .* does not match expected 768/i);
      return true;
    }
  );
});

test("4. rejects NaN and Infinity vector values", async () => {
  const docs = makeDocs(1);

  const nanVector = makeVector(768);
  nanVector[12] = Number.NaN;
  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: { embedDocuments: async () => [nanVector] },
        expectedDimension: 768,
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingValidationError);
      assert.match(err.message, /Non-finite or invalid coordinate/i);
      return true;
    }
  );

  const infVector = makeVector(768);
  infVector[0] = Number.POSITIVE_INFINITY;
  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: { embedDocuments: async () => [infVector] },
        expectedDimension: 768,
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingValidationError);
      assert.match(err.message, /Non-finite or invalid coordinate/i);
      return true;
    }
  );
});

test("5. rejects embedding count mismatch against input documents", async () => {
  const docs = makeDocs(3);
  const mockEmbeddings = {
    async embedDocuments() {
      return [makeVector(768), makeVector(768)];
    },
  };

  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: mockEmbeddings,
        expectedDimension: 768,
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingValidationError);
      assert.match(err.message, /Embedding count mismatch: expected 3 vectors, received 2/i);
      return true;
    }
  );
});

test("6a. propagates Gemini transient rate-limit failures after bounded retries with status preserved", async () => {
  const docs = makeDocs(2);
  let calls = 0;

  const mockEmbeddings = {
    async embedDocuments() {
      calls += 1;
      const err = new Error("429 Too Many Requests: quota exhausted");
      err.status = 429;
      throw err;
    },
  };

  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: mockEmbeddings,
        maxRetries: 2,
        retryBaseDelayMs: 1,
        interBatchDelayMs: 0,
        sleep: async () => {},
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingBatchError);
      assert.equal(err.status, 429);
      assert.equal(err.isTransient, true);
      assert.match(err.message, /429 Too Many Requests/);
      return true;
    }
  );

  assert.equal(calls, 3);
});

test("6b. StrictGoogleGenerativeAIEmbeddings propagates batchEmbedContents errors instead of returning []", async () => {
  const strictEmbeddings = new StrictGoogleGenerativeAIEmbeddings({
    apiKey: "dummy-test-key-never-called",
    model: "gemini-embedding-001",
    outputDimensionality: 768,
    maxRetries: 0,
  });

  strictEmbeddings.client = {
    async batchEmbedContents() {
      const err = new Error("429 RESOURCE_EXHAUSTED");
      err.status = 429;
      throw err;
    },
  };

  await assert.rejects(
    () => strictEmbeddings.embedDocuments(["hello world", "second chunk"]),
    (err) => {
      assert.equal(err.status, 429);
      assert.match(err.message, /RESOURCE_EXHAUSTED/);
      return true;
    }
  );
});

test("7. existing Pinecone namespace is NOT deleted when embedding generation or validation fails", async () => {
  const existingVectors = new Map([["ns-1", [{ id: "old-1", values: makeVector(768) }]]]);
  let clearCalls = 0;
  let addVectorsCalls = 0;
  let batchAttempt = 0;

  const mockEmbeddings = {
    async embedDocuments(texts) {
      batchAttempt += 1;
      if (batchAttempt === 2) {
        const err = new Error("Bad request payload");
        err.status = 400;
        throw err;
      }
      return texts.map(() => makeVector(768));
    },
  };

  await assert.rejects(
    () =>
      replaceNamespaceDocuments({
        documents: makeDocs(4),
        namespace: "ns-1",
        embeddings: mockEmbeddings,
        batchSize: 2,
        concurrency: 1,
        maxRetries: 2,
        interBatchDelayMs: 0,
        clearNamespace: async (ns) => {
          clearCalls += 1;
          existingVectors.delete(ns);
        },
        vectorStore: {
          async addVectors() {
            addVectorsCalls += 1;
          },
        },
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingBatchError);
      assert.equal(err.status, 400);
      assert.equal(err.isTransient, false);
      return true;
    }
  );

  assert.equal(clearCalls, 0);
  assert.equal(addVectorsCalls, 0);
  assert.equal(existingVectors.get("ns-1").length, 1);

  // Also ensure validation failure (empty vector) preserves existing namespace.
  await assert.rejects(
    () =>
      replaceNamespaceDocuments({
        documents: makeDocs(2),
        namespace: "ns-1",
        embeddings: { embedDocuments: async () => [makeVector(768), []] },
        batchSize: 2,
        clearNamespace: async () => {
          clearCalls += 1;
        },
        vectorStore: {
          async addVectors() {
            addVectorsCalls += 1;
          },
        },
      }),
    EmbeddingValidationError
  );

  assert.equal(clearCalls, 0);
  assert.equal(addVectorsCalls, 0);
  assert.equal(existingVectors.get("ns-1").length, 1);
});

test("8. replaces Pinecone namespace ONLY AFTER all embeddings are generated and validated", async () => {
  const docs = makeDocs(3);
  const events = [];

  const mockEmbeddings = {
    async embedDocuments(texts) {
      events.push(`embed:${texts.length}`);
      return texts.map(() => makeVector(768));
    },
  };

  const result = await replaceNamespaceDocuments({
    documents: docs,
    namespace: "ns-repo-1",
    embeddings: mockEmbeddings,
    batchSize: 2,
    concurrency: 1,
    interBatchDelayMs: 0,
    clearNamespace: async (ns) => {
      events.push(`clear:${ns}`);
    },
    vectorStore: {
      async addVectors(vectors, passedDocs) {
        events.push(`addVectors:${vectors.length}:${passedDocs.length}`);
        return passedDocs.map((_, i) => `id-${i}`);
      },
    },
  });

  assert.deepEqual(events, [
    "embed:2",
    "embed:1",
    "clear:ns-repo-1",
    "addVectors:3:3",
  ]);
  assert.equal(result.vectorCount, 3);
  assert.deepEqual(result.ids, ["id-0", "id-1", "id-2"]);
  assert.equal(result.cleared, true);
});

test("9. StrictGoogleGenerativeAIEmbeddings embedQuery returns 768-dim vector cleanly", async () => {
  const strict = new StrictGoogleGenerativeAIEmbeddings({
    apiKey: "dummy-test-key-never-called",
    model: "gemini-embedding-001",
    outputDimensionality: 768,
    maxRetries: 0,
  });

  strict.client = {
    async embedContent(req) {
      assert.equal(req.outputDimensionality, 768);
      return { embedding: { values: makeVector(768) } };
    },
  };

  const vector = await strict.embedQuery("How does auth work?");
  assert.equal(vector.length, 768);
});

test("10. StrictGoogleGenerativeAIEmbeddings embedQuery propagates empty vector and API errors", async () => {
  const strict = new StrictGoogleGenerativeAIEmbeddings({
    apiKey: "dummy-test-key-never-called",
    model: "gemini-embedding-001",
    outputDimensionality: 768,
    maxRetries: 0,
  });

  strict.client = {
    async embedContent() {
      return { embedding: { values: [] } };
    },
  };

  await assert.rejects(
    () => strict.embedQuery("empty"),
    /returned an empty embedding vector/i
  );

  strict.client = {
    async embedContent() {
      const err = new Error("503 Service Unavailable");
      err.status = 503;
      throw err;
    },
  };

  await assert.rejects(
    () => strict.embedQuery("unavailable"),
    (err) => {
      assert.equal(err.status, 503);
      assert.match(err.message, /Service Unavailable/);
      return true;
    }
  );
});

test("11. retries transient batch failure and succeeds on subsequent attempt", async () => {
  const docs = makeDocs(3);
  let attempts = 0;

  const mockEmbeddings = {
    async embedDocuments(texts) {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error("429 Rate limit reached");
        err.status = 429;
        throw err;
      }
      return texts.map(() => makeVector(768));
    },
  };

  const vectors = await generateValidatedEmbeddings(docs, {
    embeddings: mockEmbeddings,
    batchSize: 2,
    concurrency: 1,
    maxRetries: 2,
    retryBaseDelayMs: 1,
    interBatchDelayMs: 0,
    sleep: async () => {},
  });

  assert.equal(attempts, 3);
  assert.equal(vectors.length, 3);
});

test("12. permanent 400 error executes exactly one attempt with no retries", async () => {
  const docs = makeDocs(2);
  let attempts = 0;

  const mockEmbeddings = {
    async embedDocuments() {
      attempts += 1;
      const err = new Error("400 Invalid request payload");
      err.status = 400;
      throw err;
    },
  };

  await assert.rejects(
    () =>
      generateValidatedEmbeddings(docs, {
        embeddings: mockEmbeddings,
        batchSize: 2,
        maxRetries: 3,
        retryBaseDelayMs: 1,
        sleep: async () => {},
      }),
    (err) => {
      assert.ok(err instanceof EmbeddingBatchError);
      assert.equal(err.status, 400);
      assert.equal(err.isTransient, false);
      return true;
    }
  );

  assert.equal(attempts, 1);
});

test("13. Pinecone clearNamespace non-404 failure propagates and stops addVectors", async () => {
  let addVectorsCalls = 0;

  await assert.rejects(
    () =>
      replaceNamespaceDocuments({
        documents: makeDocs(2),
        namespace: "ns-err",
        embeddings: { embedDocuments: async (t) => t.map(() => makeVector(768)) },
        interBatchDelayMs: 0,
        clearNamespace: async () => {
          const err = new Error("Pinecone 503 Unavailable");
          err.status = 503;
          throw err;
        },
        vectorStore: {
          async addVectors() {
            addVectorsCalls += 1;
          },
        },
      }),
    /Pinecone 503 Unavailable/
  );

  assert.equal(addVectorsCalls, 0);
});

test("14. Pinecone addVectors failure propagates explicitly", async () => {
  await assert.rejects(
    () =>
      replaceNamespaceDocuments({
        documents: makeDocs(2),
        namespace: "ns-upsert-err",
        embeddings: { embedDocuments: async (t) => t.map(() => makeVector(768)) },
        interBatchDelayMs: 0,
        clearNamespace: async () => {},
        vectorStore: {
          async addVectors() {
            const err = new Error("Pinecone upsert rejected");
            err.status = 500;
            throw err;
          },
        },
      }),
    /Pinecone upsert rejected/
  );
});

test("15. empty document array preserves existing namespace without clearing vectors", async () => {
  let clearCalls = 0;
  let addVectorsCalls = 0;

  const result = await replaceNamespaceDocuments({
    documents: [],
    namespace: "ns-preserve",
    embeddings: { embedDocuments: async () => [] },
    clearNamespace: async () => {
      clearCalls += 1;
    },
    vectorStore: {
      async addVectors() {
        addVectorsCalls += 1;
      },
    },
  });

  assert.equal(clearCalls, 0);
  assert.equal(addVectorsCalls, 0);
  assert.deepEqual(result, { vectorCount: 0, ids: [], cleared: false });
});

test("16. indexing embeddings (maxRetries: 0) execute 1 attempt per batch while RAG retries transient query errors", async () => {
  const prevKey = process.env.GOOGLE_API_KEY;
  process.env.GOOGLE_API_KEY = "dummy-test-key-never-called";
  try {
    const indexingEmb = getEmbeddings({ maxRetries: 0 });
    const ragEmb = getEmbeddings();

    // Verify indexing embeddings make exactly 1 underlying batchEmbedContents call on failure.
    let indexingCalls = 0;
    indexingEmb.client = {
      async batchEmbedContents() {
        indexingCalls += 1;
        const err = new Error("429 Transient during batch");
        err.status = 429;
        throw err;
      },
    };
    await assert.rejects(
      () => indexingEmb.embedDocuments(["chunk 1", "chunk 2"]),
      /429 Transient during batch/
    );
    assert.equal(indexingCalls, 1);

    // Verify RAG caller retries on transient 429 and skips retries on permanent 400.
    let ragCalls = 0;
    ragEmb.client = {
      async embedContent() {
        ragCalls += 1;
        if (ragCalls === 1) {
          const err = new Error("429 Transient");
          err.status = 429;
          throw err;
        }
        return { embedding: { values: makeVector(768) } };
      },
    };
    const vec = await ragEmb.embedQuery("retry query");
    assert.equal(vec.length, 768);
    assert.equal(ragCalls, 2);

    let permanentCalls = 0;
    ragEmb.client = {
      async embedContent() {
        permanentCalls += 1;
        const err = new Error("400 Invalid");
        err.status = 400;
        throw err;
      },
    };
    await assert.rejects(() => ragEmb.embedQuery("bad query"), /400 Invalid/);
    assert.equal(permanentCalls, 1);
  } finally {
    if (prevKey === undefined) {
      delete process.env.GOOGLE_API_KEY;
    } else {
      process.env.GOOGLE_API_KEY = prevKey;
    }
  }
});

test("17. maybeWrapRateLimitError preserves RetryAfterError delay for Retry-After and x-ratelimit-reset", () => {
  const directErr = new Error("Rate limited directly");
  directErr.status = 429;
  directErr.response = { headers: { "retry-after": "15" } };
  assert.throws(
    () => maybeWrapRateLimitError(directErr),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "15");
      return true;
    }
  );

  const causeErr = new Error("Rate limited on cause");
  causeErr.response = { headers: new Headers({ "Retry-After": "20" }) };
  const wrapped = new EmbeddingBatchError("Wrapped 429", {
    status: 429,
    isTransient: true,
    cause: causeErr,
  });
  assert.throws(
    () => maybeWrapRateLimitError(wrapped),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "20");
      return true;
    }
  );

  const resetEpochSeconds = Math.floor(Date.now() / 1000) + 45;
  const resetErr = new Error("GitHub rate limit");
  resetErr.status = 403;
  resetErr.response = {
    headers: { "x-ratelimit-reset": String(resetEpochSeconds) },
  };
  assert.throws(
    () => maybeWrapRateLimitError(resetErr),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(
        err.retryAfter,
        new Date(resetEpochSeconds * 1000).toISOString()
      );
      return true;
    }
  );
});

test("18. clearPineconeNamespace ignores 404 and propagates non-404 errors", async () => {
  await assert.doesNotReject(() =>
    clearPineconeNamespace("ns-missing", {
      index: {
        namespace() {
          return {
            async deleteAll() {
              const err = new Error("Namespace not found (404)");
              err.status = 404;
              throw err;
            },
          };
        },
      },
    })
  );

  await assert.rejects(
    () =>
      clearPineconeNamespace("ns-broken", {
        index: {
          namespace() {
            return {
              async deleteAll() {
                const err = new Error("Pinecone internal server error");
                err.status = 500;
                throw err;
              },
            };
          },
        },
      }),
    (err) => {
      assert.equal(err.status, 500);
      assert.match(err.message, /internal server error/i);
      return true;
    }
  );
});

const SAMPLE_GOOGLE_SDK_429_DETAILS = [
  {
    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
    violations: [
      {
        quotaMetric: "generativelanguage.googleapis.com/embed_content_free_tier_requests",
        quotaId: "EmbedContentRequestsPerMinutePerUser",
        quotaValue: "100",
      },
    ],
  },
  {
    "@type": "type.googleapis.com/google.rpc.RetryInfo",
    retryDelay: "48s",
  },
];

const SAMPLE_GOOGLE_SDK_429_MESSAGE = `[GoogleGenerativeAI Error]: Error fetching from https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents: [429 Too Many Requests] You exceeded your current quota. ${JSON.stringify(
  SAMPLE_GOOGLE_SDK_429_DETAILS
)}`;

test("19. parses exact Google SDK 429 message + RetryInfo (48s) without fragile JSON parsing", () => {
  const stringOnlyErr = new Error(SAMPLE_GOOGLE_SDK_429_MESSAGE);
  assert.equal(extractErrorStatus(stringOnlyErr), 429);
  assert.equal(hasGoogleQuotaOrRateLimitDetails(stringOnlyErr), true);
  assert.equal(extractRetryAfterValue(stringOnlyErr), "48s");
  assert.equal(isPermanentGeminiError(stringOnlyErr), false);
  assert.equal(isTransientGeminiError(stringOnlyErr), true);

  assert.throws(
    () => maybeWrapRateLimitError(stringOnlyErr),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "48");
      return true;
    }
  );

  // Ordinary malformed error text must not throw or crash parsing.
  const oddErr = new Error("Something unexpected {not valid json [broken");
  assert.equal(extractErrorStatus(oddErr), null);
  assert.equal(extractRetryAfterValue(oddErr), null);
});

test("20. HTTP 403 quota/rate-limit error is transient while plain 403/400/401 are permanent", () => {
  const quota403 = new Error(
    `[403 Forbidden] Rate limit exceeded ${JSON.stringify(SAMPLE_GOOGLE_SDK_429_DETAILS)}`
  );
  quota403.status = 403;
  quota403.errorDetails = SAMPLE_GOOGLE_SDK_429_DETAILS;

  assert.equal(isPermanentGeminiError(quota403), false);
  assert.equal(isTransientGeminiError(quota403), true);
  assert.throws(
    () => maybeWrapRateLimitError(quota403),
    (err) => {
      assert.ok(err instanceof RetryAfterError);
      assert.equal(err.retryAfter, "48");
      return true;
    }
  );

  const plain403 = new Error("[403 Forbidden] Permission denied on resource.");
  plain403.status = 403;
  assert.equal(isPermanentGeminiError(plain403), true);
  assert.equal(isTransientGeminiError(plain403), false);

  const err400 = new Error("[400 Bad Request] Invalid argument");
  err400.status = 400;
  assert.equal(isPermanentGeminiError(err400), true);

  const err401 = new Error("[401 Unauthorized] Invalid API key");
  err401.status = 401;
  assert.equal(isPermanentGeminiError(err401), true);
});
