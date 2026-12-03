import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import {
    ChatGoogleGenerativeAI,
    GoogleGenerativeAIEmbeddings,
} from "@langchain/google-genai";

let cachedPinecone = null;

function getGeminiApiKey() {
    const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GOOGLE_API_KEY (or GEMINI_API_KEY) must be set.");
    }
    return apiKey;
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

export function getEmbeddings() {
    const dimensionsRaw = process.env.PINECONE_EMBEDDING_DIMENSIONS;
    const outputDimensionality = dimensionsRaw ? Number(dimensionsRaw) : undefined;

    return new GoogleGenerativeAIEmbeddings({
        apiKey: getGeminiApiKey(),
        model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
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

export async function getPineconeVectorStore(namespace) {
    return PineconeStore.fromExistingIndex(getEmbeddings(), {
        pineconeIndex: getPineconeIndex(),
        namespace,
        maxConcurrency: 5,
    });
}

export async function clearPineconeNamespace(namespace) {
    if (!namespace) return;
    try {
        await getPineconeIndex().namespace(namespace).deleteAll();
    } catch (error) {
        // Pinecone returns 404 when deleting an empty/non-existent namespace.
        if (error?.status !== 404 && !String(error?.message).includes("404")) {
            throw error;
        }
    }
}
