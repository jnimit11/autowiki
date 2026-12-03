import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getChatModel, getPineconeVectorStore } from "./ai.js";

const WIKI_PAGE_SPECS = [
    {
        slug: "overview",
        title: "Overview",
        summary: "High-level purpose, features, tech stack, and repository structure.",
        order: 0,
        instructions:
            "Write a clear Project Overview covering what the project does, core features, tech stack, and a concise directory/file map.",
    },
    {
        slug: "architecture",
        title: "Architecture & Core Modules",
        summary: "How core modules, data models, external services, and utilities fit together.",
        order: 1,
        instructions:
            "Document the Architecture & Core Modules: explain each key file/module, database schema/models (if present), and how data flows between components.",
    },
    {
        slug: "api-and-workflows",
        title: "API Routes & Workflows",
        summary: "HTTP endpoints, authentication/middleware, and background jobs or entrypoints.",
        order: 2,
        instructions:
            "Document all API routes, middleware, auth flows, background workflows/jobs, or primary entry points found in the code (with exact paths, methods, and behaviors).",
    },
    {
        slug: "setup-and-configuration",
        title: "Setup & Configuration",
        summary: "Prerequisites, environment variables, scripts, and local development workflow.",
        order: 3,
        instructions:
            "Write a practical Setup & Configuration guide covering prerequisites, environment variables (from .env.example or code), database/migration commands, and npm scripts.",
    },
];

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

function buildRepositoryContext(files) {
    const fileTreeSummary = files.map((file) => `- ${file.path}`).join("\n");
    const excerpts = files
        .slice(0, 18)
        .map((file) => `### ${file.path}\n\`\`\`\n${file.content.slice(0, 2800)}\n\`\`\``)
        .join("\n\n");

    return { fileTreeSummary, excerpts };
}

/**
 * Generates a multi-page AutoWiki Markdown documentation set in parallel.
 */
export async function generateRepositoryWikiPages({ repoFullName, branch, files }) {
    const model = getChatModel(0.2);
    const { fileTreeSummary, excerpts } = buildRepositoryContext(files);

    const pages = await Promise.all(
        WIKI_PAGE_SPECS.map(async (spec) => {
            const response = await model.invoke([
                new SystemMessage(
                    "You are AutoWiki, a technical documentation architect. Produce clean, well-structured Markdown grounded strictly in the provided repository files. Never invent files, symbols, endpoints, or env vars not present in the context."
                ),
                new HumanMessage(
                    [
                        `Repository: ${repoFullName} (branch: ${branch})`,
                        `Wiki Page: ${spec.title}`,
                        "",
                        "Scanned files:",
                        fileTreeSummary,
                        "",
                        "Key file excerpts:",
                        excerpts,
                        "",
                        spec.instructions,
                    ].join("\n")
                ),
            ]);

            return {
                slug: spec.slug,
                title: `${repoFullName} — ${spec.title}`,
                summary: spec.summary,
                order: spec.order,
                content: extractMessageText(response).trim(),
            };
        })
    );

    return pages.filter((page) => page.content.length > 0);
}

/**
 * Answers a repository question using Pinecone retrieval + recent chat history.
 */
export async function answerRepositoryQuestion({
    namespace,
    repoFullName,
    question,
    history = [],
}) {
    const recentHistory = history.slice(-10);
    const lastUserMessage = [...recentHistory]
        .reverse()
        .find((msg) => msg.role === "USER")?.content;

    const retrievalQuery = lastUserMessage
        ? `${lastUserMessage}\n${question}`
        : question;

    const vectorStore = await getPineconeVectorStore(namespace);
    const retriever = vectorStore.asRetriever({ k: 8 });
    const docs = await retriever.invoke(retrievalQuery);

    if (docs.length === 0) {
        return {
            answer: "No indexed code chunks were found for this repository.",
            sources: [],
        };
    }

    const context = docs
        .map(
            (doc, idx) =>
                `[Source ${idx + 1}: ${doc.metadata?.filePath || "unknown"}]\n${doc.pageContent}`
        )
        .join("\n\n---\n\n");

    const historyMessages = recentHistory.map((msg) =>
        msg.role === "ASSISTANT"
            ? new AIMessage(msg.content)
            : new HumanMessage(msg.content)
    );

    const model = getChatModel(0.1);
    const response = await model.invoke([
        new SystemMessage(
            `You are AutoWiki, an AI codebase assistant for ${repoFullName}. Answer strictly based on the provided repository context and conversation history. Cite exact file paths when explaining how things work. If the answer isn't in the retrieved context, say so clearly.`
        ),
        ...historyMessages,
        new HumanMessage(`Retrieved Code Context:\n${context}\n\nQuestion: ${question}`),
    ]);

    const sources = Array.from(
        new Set(docs.map((doc) => doc.metadata?.filePath).filter(Boolean))
    );

    return {
        answer: extractMessageText(response).trim(),
        sources,
    };
}
