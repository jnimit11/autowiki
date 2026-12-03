import { RetryAfterError } from "inngest";

export const DEFAULT_EMBEDDING_DIMENSION = 768;
export const DEFAULT_EMBEDDING_BATCH_SIZE = 20;
export const DEFAULT_EMBEDDING_CONCURRENCY = 1;
export const DEFAULT_EMBEDDING_MAX_RETRIES = 2;
export const DEFAULT_RETRY_BASE_DELAY_MS = 500;
export const DEFAULT_INTER_BATCH_DELAY_MS = 150;

export class EmbeddingValidationError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "EmbeddingValidationError";
    this.isTransient = false;
    this.details = details;
  }
}

export class EmbeddingBatchError extends Error {
  constructor(
    message,
    { status = null, isTransient = false, retryAfter = null, cause = null } = {}
  ) {
    super(message, cause ? { cause } : undefined);
    this.name = "EmbeddingBatchError";
    this.status = status;
    this.isTransient = isTransient;
    this.retryAfter = retryAfter;
  }
}

export function getExpectedEmbeddingDimension() {
  const raw = process.env.PINECONE_EMBEDDING_DIMENSIONS;
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }
  return DEFAULT_EMBEDDING_DIMENSION;
}

export function getEmbeddingBatchSize() {
  const raw = process.env.EMBEDDING_BATCH_SIZE;
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 50) {
    return parsed;
  }
  return DEFAULT_EMBEDDING_BATCH_SIZE;
}

export function getEmbeddingConcurrency() {
  const raw = process.env.EMBEDDING_CONCURRENCY;
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 3) {
    return parsed;
  }
  return DEFAULT_EMBEDDING_CONCURRENCY;
}

function parseEmbeddedHttpStatus(message) {
  if (typeof message !== "string" || !message) return null;
  const bracketMatch = message.match(/\[([45]\d{2})\b/);
  if (bracketMatch) {
    return Number(bracketMatch[1]);
  }
  const httpMatch = message.match(/\bHTTP\s+([45]\d{2})\b/i);
  if (httpMatch) {
    return Number(httpMatch[1]);
  }
  return null;
}

export function extractErrorStatus(error) {
  const raw =
    error?.status ??
    error?.statusCode ??
    error?.response?.status ??
    error?.cause?.status ??
    error?.cause?.statusCode ??
    error?.cause?.response?.status ??
    null;
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 100 && num <= 599) {
    return num;
  }

  return (
    parseEmbeddedHttpStatus(error?.message) ??
    parseEmbeddedHttpStatus(error?.cause?.message) ??
    null
  );
}

/**
 * Safely checks structured Google `errorDetails` or embedded SDK error text
 * for quota or rate-limit metadata without running unrestricted JSON.parse.
 */
export function hasGoogleQuotaOrRateLimitDetails(error) {
  const detailLists = [
    error?.errorDetails,
    error?.details,
    error?.cause?.errorDetails,
    error?.cause?.details,
  ].filter(Array.isArray);

  for (const details of detailLists) {
    for (const entry of details) {
      if (!entry || typeof entry !== "object") continue;
      const typeStr = String(entry["@type"] || "").toLowerCase();
      if (
        typeStr.includes("quotafailure") ||
        typeStr.includes("retryinfo") ||
        entry.retryDelay !== undefined ||
        entry.quotaMetric !== undefined ||
        Array.isArray(entry.violations)
      ) {
        return true;
      }
    }
  }

  const combinedText = [error?.message, error?.cause?.message]
    .filter((v) => typeof v === "string")
    .join("\n")
    .toLowerCase();

  if (!combinedText) return false;

  return (
    combinedText.includes("quotafailure") ||
    combinedText.includes("quotametric") ||
    combinedText.includes("quotavalue") ||
    combinedText.includes("retryinfo") ||
    combinedText.includes("retrydelay") ||
    combinedText.includes("ratelimitexceeded") ||
    combinedText.includes("userratelimitexceeded") ||
    combinedText.includes("resource_exhausted") ||
    combinedText.includes("exceeded your current quota") ||
    combinedText.includes("too many requests") ||
    combinedText.includes("rate limit")
  );
}

/**
 * Extracts a server-specified retry delay from `EmbeddingBatchError.retryAfter`,
 * HTTP `Retry-After` / `x-ratelimit-reset` headers, Google `errorDetails`
 * (`RetryInfo.retryDelay`), or embedded `"retryDelay":"48s"` SDK messages.
 * Returns either a duration string (e.g. `"48s"`) or a future `Date`, or `null`.
 */
export function extractRetryAfterValue(error) {
  if (!error) return null;

  if (error.retryAfter instanceof Date || (typeof error.retryAfter === "string" && error.retryAfter)) {
    return error.retryAfter;
  }

  const headers = error?.response?.headers || error?.cause?.response?.headers;
  const retryAfterHeader =
    typeof headers?.get === "function"
      ? headers.get("retry-after")
      : headers?.["retry-after"] ?? headers?.["Retry-After"];
  const resetHeader =
    typeof headers?.get === "function"
      ? headers.get("x-ratelimit-reset")
      : headers?.["x-ratelimit-reset"] ?? headers?.["X-RateLimit-Reset"];

  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return `${Math.ceil(seconds)}s`;
    }
    const parsedDate = new Date(String(retryAfterHeader));
    if (!Number.isNaN(parsedDate.getTime()) && parsedDate > new Date()) {
      return parsedDate;
    }
  }

  if (resetHeader) {
    const resetAt = new Date(Number(resetHeader) * 1000);
    if (!Number.isNaN(resetAt.getTime()) && resetAt > new Date()) {
      return resetAt;
    }
  }

  // Check structured Google RPC errorDetails (`RetryInfo`).
  const detailLists = [
    error?.errorDetails,
    error?.details,
    error?.cause?.errorDetails,
    error?.cause?.details,
  ].filter(Array.isArray);

  for (const details of detailLists) {
    for (const entry of details) {
      if (!entry || typeof entry !== "object") continue;
      if (typeof entry.retryDelay === "string") {
        const match = entry.retryDelay.trim().match(/^(\d+(?:\.\d+)?)s$/i);
        if (match) {
          const secs = Math.ceil(Number(match[1]));
          if (Number.isFinite(secs) && secs > 0) {
            return `${secs}s`;
          }
        }
      }
    }
  }

  // Safely parse serialized RetryInfo inside SDK messages without unrestricted JSON.parse.
  const messages = [error?.message, error?.cause?.message].filter(
    (m) => typeof m === "string" && m.length > 0
  );
  for (const text of messages) {
    const match = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
    if (match) {
      const secs = Math.ceil(Number(match[1]));
      if (Number.isFinite(secs) && secs > 0) {
        return `${secs}s`;
      }
    }
  }

  return null;
}

/**
 * Identifies clearly permanent Gemini / vector API failures (400/401/403 non-quota/
 * 404/422, invalid credentials, missing models, validation failures) that must
 * not be retried. HTTP 429 and quota/rate-limit 403 are NEVER classified permanent.
 */
export function isPermanentGeminiError(error) {
  if (!error) return false;
  if (error instanceof EmbeddingValidationError || error?.isTransient === false) {
    return true;
  }

  const status = extractErrorStatus(error);
  if (status === 429 || status === 408 || (status !== null && status >= 500 && status <= 599)) {
    return false;
  }

  if (status === 403) {
    // Only treat 403 as permanent when Google did not signal quota/rate-limit/RetryInfo.
    return !hasGoogleQuotaOrRateLimitDetails(error) && !extractRetryAfterValue(error);
  }

  if (status === 400 || status === 401 || status === 404 || status === 422) {
    return true;
  }

  if (hasGoogleQuotaOrRateLimitDetails(error) || extractRetryAfterValue(error)) {
    return false;
  }

  const message = String(error?.message || "").toLowerCase();
  if (
    message.includes("api key") ||
    message.includes("api_key") ||
    message.includes("invalid argument") ||
    message.includes("invalid_argument") ||
    message.includes("permission denied") ||
    message.includes("permission_denied") ||
    message.includes("unauthorized") ||
    message.includes("forbidden") ||
    message.includes("model not found") ||
    message.includes("is not found") ||
    message.includes("not supported for") ||
    message.includes("dimension")
  ) {
    return true;
  }

  return false;
}

/**
 * Identifies transient Gemini / network failures (429, quota 403, 408, 5xx,
 * network resets) safe to retry across embeddings and chat/wiki calls.
 */
export function isTransientGeminiError(error) {
  if (!error || isPermanentGeminiError(error)) {
    return false;
  }

  const status = extractErrorStatus(error);
  if (status === 429 || status === 408 || (status !== null && status >= 500 && status <= 599)) {
    return true;
  }

  if (status === 403 && (hasGoogleQuotaOrRateLimitDetails(error) || extractRetryAfterValue(error))) {
    return true;
  }

  const code = String(error?.code || error?.cause?.code || "").toUpperCase();
  if (
    code === "ECONNRESET" ||
    code === "ETIMEDOUT" ||
    code === "EAI_AGAIN" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    code === "UND_ERR_CONNECT_TIMEOUT"
  ) {
    return true;
  }

  if (hasGoogleQuotaOrRateLimitDetails(error) || extractRetryAfterValue(error)) {
    return true;
  }

  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("temporarily unavailable") ||
    message.includes("service unavailable") ||
    message.includes("overloaded") ||
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("network") ||
    message.includes("fetch failed") ||
    message.includes("socket hang up")
  );
}

export function isTransientEmbeddingError(error) {
  return !(error instanceof EmbeddingValidationError) && isTransientGeminiError(error);
}

/**
 * Validates that every embedding vector matches the exact count, dimension,
 * and finite numeric constraints before any vector store upsert occurs.
 */
export function validateEmbeddings({
  vectors,
  expectedCount,
  expectedDimension = DEFAULT_EMBEDDING_DIMENSION,
  startIndex = 0,
}) {
  if (!Array.isArray(vectors)) {
    throw new EmbeddingValidationError(
      `Expected embeddings array of length ${expectedCount}, received ${typeof vectors}.`,
      { expectedCount, expectedDimension }
    );
  }

  if (vectors.length !== expectedCount) {
    throw new EmbeddingValidationError(
      `Embedding count mismatch: expected ${expectedCount} vectors, received ${vectors.length}.`,
      { expectedCount, actualCount: vectors.length, expectedDimension }
    );
  }

  for (let i = 0; i < vectors.length; i += 1) {
    const vector = vectors[i];
    const docIndex = startIndex + i;

    if (!Array.isArray(vector) || vector.length === 0) {
      throw new EmbeddingValidationError(
        `Empty embedding vector at document index ${docIndex} (expected ${expectedDimension} dimensions).`,
        { docIndex, actualDimension: Array.isArray(vector) ? vector.length : 0, expectedDimension }
      );
    }

    if (vector.length !== expectedDimension) {
      throw new EmbeddingValidationError(
        `Vector dimension ${vector.length} at document index ${docIndex} does not match expected ${expectedDimension}.`,
        { docIndex, actualDimension: vector.length, expectedDimension }
      );
    }

    for (let j = 0; j < vector.length; j += 1) {
      const value = vector[j];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new EmbeddingValidationError(
          `Non-finite or invalid coordinate at document index ${docIndex}, position ${j}.`,
          { docIndex, position: j }
        );
      }
    }
  }

  return vectors;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkItems(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function embedBatchWithRetries({
  embeddings,
  batchTexts,
  startIndex,
  expectedDimension,
  maxRetries,
  retryBaseDelayMs,
  sleep,
}) {
  let attempt = 0;
  while (true) {
    try {
      const batchVectors = await embeddings.embedDocuments(batchTexts);
      return validateEmbeddings({
        vectors: batchVectors,
        expectedCount: batchTexts.length,
        expectedDimension,
        startIndex,
      });
    } catch (error) {
      if (error instanceof EmbeddingValidationError) {
        throw error;
      }

      const status = extractErrorStatus(error);
      const retryAfter = extractRetryAfterValue(error);
      const transient = isTransientGeminiError(error);

      // Skip short 500ms/1000ms retries when Google/HTTP explicitly returned a retryDelay
      // so Inngest can schedule RetryAfterError cleanly without hammering rate limits.
      if (transient && !retryAfter && attempt < maxRetries) {
        const delayMs = retryBaseDelayMs * 2 ** attempt;
        attempt += 1;
        await sleep(delayMs);
        continue;
      }

      const message =
        error?.message || `Embedding batch starting at index ${startIndex} failed.`;
      throw new EmbeddingBatchError(message, {
        status,
        isTransient: transient,
        retryAfter,
        cause: error,
      });
    }
  }
}

/**
 * Generates and validates embeddings in controlled batches with bounded concurrency.
 */
export async function generateValidatedEmbeddings(
  documents,
  {
    embeddings,
    batchSize = DEFAULT_EMBEDDING_BATCH_SIZE,
    concurrency = DEFAULT_EMBEDDING_CONCURRENCY,
    expectedDimension = DEFAULT_EMBEDDING_DIMENSION,
    maxRetries = DEFAULT_EMBEDDING_MAX_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
    interBatchDelayMs = DEFAULT_INTER_BATCH_DELAY_MS,
    sleep = defaultSleep,
  } = {}
) {
  if (!embeddings || typeof embeddings.embedDocuments !== "function") {
    throw new Error("A valid embeddings client with embedDocuments() is required.");
  }

  if (!Array.isArray(documents) || documents.length === 0) {
    return [];
  }

  const safeBatchSize = Math.max(1, Math.floor(batchSize));
  const safeConcurrency = Math.max(1, Math.min(3, Math.floor(concurrency)));
  const texts = documents.map((doc) =>
    typeof doc === "string" ? doc : String(doc?.pageContent ?? "")
  );

  const batches = chunkItems(
    texts.map((text, idx) => ({ text, idx })),
    safeBatchSize
  );

  const resultsByBatch = new Array(batches.length);
  let nextBatchCursor = 0;

  async function runWorker() {
    while (true) {
      const batchIndex = nextBatchCursor;
      nextBatchCursor += 1;
      if (batchIndex >= batches.length) {
        return;
      }

      const batch = batches[batchIndex];
      const batchTexts = batch.map((item) => item.text);
      const startIndex = batch[0].idx;

      if (batchIndex > 0 && interBatchDelayMs > 0) {
        await sleep(interBatchDelayMs);
      }

      resultsByBatch[batchIndex] = await embedBatchWithRetries({
        embeddings,
        batchTexts,
        startIndex,
        expectedDimension,
        maxRetries,
        retryBaseDelayMs,
        sleep,
      });
    }
  }

  const workerCount = Math.min(safeConcurrency, batches.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  const allVectors = resultsByBatch.flat();
  return validateEmbeddings({
    vectors: allVectors,
    expectedCount: documents.length,
    expectedDimension,
    startIndex: 0,
  });
}

/**
 * Generates and strictly validates all document vectors BEFORE clearing or
 * replacing vectors inside the target Pinecone namespace.
 */
export async function replaceNamespaceDocuments({
  documents,
  namespace,
  embeddings,
  vectorStore,
  clearNamespace,
  ...embeddingOptions
}) {
  if (!namespace) {
    throw new Error("Target Pinecone namespace is required.");
  }
  if (typeof clearNamespace !== "function") {
    throw new Error("clearNamespace function is required.");
  }

  if (!Array.isArray(documents) || documents.length === 0) {
    // Preserve existing namespace vectors if scanning yielded no eligible documents.
    return { vectorCount: 0, ids: [], cleared: false };
  }

  if (!vectorStore || typeof vectorStore.addVectors !== "function") {
    throw new Error("A valid vectorStore with addVectors() is required.");
  }

  // Generate and validate every vector before mutating Pinecone.
  const vectors = await generateValidatedEmbeddings(documents, {
    embeddings,
    ...embeddingOptions,
  });

  // Replace existing namespace only after all vectors pass validation.
  await clearNamespace(namespace);
  const ids = await vectorStore.addVectors(vectors, documents);

  return {
    vectorCount: vectors.length,
    ids: Array.isArray(ids) ? ids : [],
    cleared: true,
  };
}

/**
 * Translates 403/429 rate-limit errors carrying HTTP Retry-After / x-ratelimit-reset
 * or Google RPC RetryInfo.retryDelay into Inngest RetryAfterError.
 */
export function maybeWrapRateLimitError(error) {
  const status = extractErrorStatus(error);
  const isRateLimitStatus =
    status === 429 ||
    (status === 403 &&
      (hasGoogleQuotaOrRateLimitDetails(error) || Boolean(extractRetryAfterValue(error))));

  if (!isRateLimitStatus && status !== null) {
    return;
  }

  if (isRateLimitStatus || hasGoogleQuotaOrRateLimitDetails(error)) {
    const retryAfter = extractRetryAfterValue(error);
    if (retryAfter) {
      throw new RetryAfterError(error.message, retryAfter);
    }
  }
}
