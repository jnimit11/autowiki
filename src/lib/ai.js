import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import {
    ChatGoogleGenerativeAI,
    GoogleGenerativeAIEmbeddings,
} from "@langchain/google-genai";
import { extractRetryAfterValue, isTransientEmbeddingError } from "./embeddings.js";

let cachedPinecone = null;

function getGeminiApiKey() {
    const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GOOGLE_API_KEY (or GEMINI_API_KEY) must be set.");
    }
    return apiKey;
}

/**
 * Strict wrapper around GoogleGenerativeAIEmbeddings that propagates real API
 * failures instead of letting Promise.allSettled return empty `[]` vectors.
 */
export class StrictGoogleGenerativeAIEmbeddings extends GoogleGenerativeAIEmbeddings {
    constructor(fields = {}) {
        super({
            onFailedAttempt: (error) => {
                if (!isTransientEmbeddingError(error) || extractRetryAfterValue(error)) {
                    throw error;
                }
            },
            ...fields,
        });
    }

    async _embedQueryContent(text) {
        const req = this._convertToContent(text);
        const response = await this.client.embedContent(req);
        const values = response?.embedding?.values;
        if (!Array.isArray(values) || values.length === 0) {
            throw new Error("Gemini embedContent returned an empty embedding vector.");
        }
        return values;
    }

    async _embedDocumentsContent(documents) {
        const results = [];
        const stepSize = Math.max(1, this.maxBatchSize || 100);
        for (let offset = 0; offset < documents.length; offset += stepSize) {
            const chunk = documents.slice(offset, offset + stepSize);
            const requests = chunk.map((doc) => this._convertToContent(doc));
            const response = await this.client.batchEmbedContents({ requests });
            const embeddings = response?.embeddings;
            if (!Array.isArray(embeddings) || embeddings.length !== chunk.length) {
                throw new Error(
                    `Gemini batchEmbedContents returned ${embeddings?.length ?? 0} embeddings for ${chunk.length} documents.`
                );
            }
            embeddings.forEach((item, idx) => {
                if (!Array.isArray(item?.values) || item.values.length === 0) {
                    throw new Error(
                        `Gemini batchEmbedContents returned an empty vector at batch index ${offset + idx}.`
                    );
                }
                results.push(item.values);
            });
        }
        return results;
    }
}

export function getPineconeClient() {
    const apiKey = process.env.PINECONE_API_KEY;
    if (!apiKey) {
        throw new Error("PINECONE_API_KEY must be set.");
    }

    if (!cachedPinecone) {
        cachedPinecone = new Pinecone({ apiKey });
    }
    return cachedPinecone;
}

export function getPineconeIndex() {
    const indexName = process.env.PINECONE_INDEX;
    if (!indexName) {
        throw new Error("PINECONE_INDEX must be set.");
    }
    return getPineconeClient().index(indexName);
}

export function getEmbeddings({ maxRetries = 2 } = {}) {
    const dimensionsRaw = process.env.PINECONE_EMBEDDING_DIMENSIONS;
    const outputDimensionality = dimensionsRaw ? Number(dimensionsRaw) : undefined;

    return new StrictGoogleGenerativeAIEmbeddings({
        apiKey: getGeminiApiKey(),
        model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
        maxRetries,
        ...(Number.isFinite(outputDimensionality) && outputDimensionality > 0
            ? { outputDimensionality }
            : {}),
    });
}

export function getChatModel(temperature = 0.2) {
    return new ChatGoogleGenerativeAI({
        apiKey: getGeminiApiKey(),
        model: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
        temperature,
    });
}

export async function getPineconeVectorStore(namespace, embeddings = getEmbeddings()) {
    return PineconeStore.fromExistingIndex(embeddings, {
        pineconeIndex: getPineconeIndex(),
        namespace,
        maxConcurrency: 5,
    });
}

export async function clearPineconeNamespace(namespace, { index } = {}) {
    if (!namespace) return;
    try {
        const targetIndex = index || getPineconeIndex();
        await targetIndex.namespace(namespace).deleteAll();
    } catch (error) {
        // Pinecone returns 404 when deleting an empty/non-existent namespace.
        if (error?.status !== 404 && !String(error?.message).includes("404")) {
            throw error;
        }
    }
}
