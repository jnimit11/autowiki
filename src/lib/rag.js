import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getChatModel, getPineconeVectorStore } from "./ai.js";

function extractMessageText(response) {
    if (typeof response?.content === "string") {
        return response.content;
    }
    if (Array.isArray(response?.content)) {
        return response.content
            .map((part) => (typeof part === "string" ? part : part?.text || ""))
            .join("");
    }
    return "";
}

/**
 * Generates an AutoWiki Markdown overview page from scanned repository files.
 */
export async function generateRepositoryOverview({ repoFullName, branch, files }) {
    const model = getChatModel(0.2);

    const fileTreeSummary = files.map((file) => `- ${file.path}`).join("\n");
    const sampleContext = files
        .slice(0, 12)
        .map((file) => `### ${file.path}\n\`\`\`\n${file.content.slice(0, 3000)}\n\`\`\``)
        .join("\n\n");

    const response = await model.invoke([
        new SystemMessage(
            "You are AutoWiki, a technical documentation architect. Produce clear, accurate Markdown documentation grounded strictly in the provided repository files. Never invent files, symbols, or endpoints not present in the context."
        ),
        new HumanMessage(
            [
                `Repository: ${repoFullName} (branch: ${branch})`,
                "",
                "Scanned files:",
                fileTreeSummary,
                "",
                "Key file excerpts:",
                sampleContext,
                "",
                "Write a structured Markdown wiki overview with sections: Overview, Architecture & Key Modules, Entry Points / API Routes (if any), and Setup & Configuration.",
            ].join("\n")
        ),
    ]);

    return extractMessageText(response).trim();
}

/**
 * Answers a user question about an indexed repository using Pinecone retrieval + Gemini.
 */
export async function answerRepositoryQuestion({ namespace, repoFullName, question }) {
    const vectorStore = await getPineconeVectorStore(namespace);
    const retriever = vectorStore.asRetriever({ k: 8 });
    const docs = await retriever.invoke(question);

    if (docs.length === 0) {
        return {
            answer: "No indexed code chunks were found for this repository.",
            sources: [],
        };
    }

    const context = docs
        .map((doc, idx) => `[Source ${idx + 1}: ${doc.metadata?.filePath || "unknown"}]\n${doc.pageContent}`)
        .join("\n\n---\n\n");

    const model = getChatModel(0.1);
    const response = await model.invoke([
        new SystemMessage(
            `You are AutoWiki, an AI codebase assistant for ${repoFullName}. Answer strictly based on the provided repository context. Cite exact file paths when explaining how things work. If the answer isn't in the retrieved context, say so clearly.`
        ),
        new HumanMessage(`Context:\n${context}\n\nQuestion: ${question}`),
    ]);

    const sources = Array.from(
        new Set(docs.map((doc) => doc.metadata?.filePath).filter(Boolean))
    );

    return {
        answer: extractMessageText(response).trim(),
        sources,
    };
}
