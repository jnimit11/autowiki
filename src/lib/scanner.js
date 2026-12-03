import path from "node:path";
import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { createUserOctokit } from "./github.js";

const IGNORED_DIRS = new Set([
    "node_modules",
    ".git",
    ".next",
    ".nuxt",
    ".svelte-kit",
    "dist",
    "build",
    "out",
    "coverage",
    ".cache",
    ".turbo",
    ".venv",
    "venv",
    "__pycache__",
    "target",
    "vendor",
]);

const IGNORED_FILES = new Set([
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "bun.lockb",
    "cargo.lock",
    "poetry.lock",
    "composer.lock",
]);

const ALLOWED_BASENAMES = new Set([
    "dockerfile",
    "makefile",
    "readme",
    "readme.md",
    ".env.example",
    ".gitignore",
]);

const EXTENSION_TO_LANGUAGE = {
    ".js": "js",
    ".jsx": "js",
    ".mjs": "js",
    ".cjs": "js",
    ".ts": "js",
    ".tsx": "js",
    ".py": "python",
    ".md": "markdown",
    ".mdx": "markdown",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".rb": "ruby",
    ".php": "php",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".c": "cpp",
    ".h": "cpp",
    ".hpp": "cpp",
    ".html": "html",
    ".htm": "html",
    ".swift": "swift",
    ".scala": "scala",
    ".proto": "proto",
    ".sol": "sol",
};

const EXTRA_TEXT_EXTENSIONS = new Set([
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".prisma",
    ".sql",
    ".sh",
    ".ps1",
    ".css",
    ".scss",
    ".txt",
    ".env.example",
]);

const MAX_FILE_BYTES = 100 * 1024;
const MAX_FILES_PER_REPO = 120;
const BLOB_CONCURRENCY = 10;

/**
 * Parses `{ fullName }`, `{ owner, repo }`, or `{ repoUrl }` into `{ owner, repo, fullName }`.
 */
export function parseRepoIdentifier(input = {}) {
    const branch =
        typeof input.branch === "string" && input.branch.trim()
            ? input.branch.trim()
            : undefined;

    const candidateFull = input.fullName || input.repoFullName;
    if (typeof candidateFull === "string" && candidateFull.includes("/")) {
        const parts = candidateFull.trim().replace(/\.git$/, "").split("/");
        if (parts.length === 2 && parts[0] && parts[1]) {
            return {
                owner: parts[0],
                repo: parts[1],
                fullName: `${parts[0]}/${parts[1]}`,
                branch,
            };
        }
    }

    if (typeof input.owner === "string" && typeof input.repo === "string") {
        const owner = input.owner.trim();
        const repo = input.repo.trim().replace(/\.git$/, "");
        if (owner && repo) {
            return { owner, repo, fullName: `${owner}/${repo}`, branch };
        }
    }

    if (typeof input.repoUrl === "string" && input.repoUrl.trim()) {
        try {
            const parsed = new URL(input.repoUrl.trim());
            const parts = parsed.pathname
                .replace(/^\/+|\/+$/g, "")
                .replace(/\.git$/, "")
                .split("/");
            if (parts.length >= 2 && parts[0] && parts[1]) {
                return {
                    owner: parts[0],
                    repo: parts[1],
                    fullName: `${parts[0]}/${parts[1]}`,
                    branch,
                };
            }
        } catch {
            // Fall through to validation error below.
        }
    }

    throw new Error(
        'Provide `fullName` ("owner/repo"), `owner` + `repo`, or a valid `repoUrl`.'
    );
}

export function shouldIncludeFile(filePath) {
    const segments = filePath.split("/");
    if (segments.some((seg) => IGNORED_DIRS.has(seg.toLowerCase()))) {
        return false;
    }

    const baseName = path.posix.basename(filePath).toLowerCase();
    if (IGNORED_FILES.has(baseName)) {
        return false;
    }
    if (ALLOWED_BASENAMES.has(baseName)) {
        return true;
    }

    const ext = path.posix.extname(filePath).toLowerCase();
    return Boolean(EXTENSION_TO_LANGUAGE[ext] || EXTRA_TEXT_EXTENSIONS.has(ext));
}

function scoreFilePriority(filePath) {
    const lower = filePath.toLowerCase();
    if (lower === "readme.md" || lower === "readme") return 0;
    if (lower === "package.json" || lower === "prisma/schema.prisma") return 1;
    if (lower.startsWith("src/")) return 2;
    return 3;
}

/**
 * Fetches repository metadata, file tree, and text file contents using Octokit.
 */
export async function scanRepositoryFiles({ accessToken, owner, repo, branch }) {
    const octokit = createUserOctokit(accessToken);
    const { data: repoData } = await octokit.rest.repos.get({ owner, repo });
    const targetBranch = branch || repoData.default_branch || "main";

    const { data: branchData } = await octokit.rest.repos.getBranch({
        owner,
        repo,
        branch: targetBranch,
    });
    const commitSha = branchData?.commit?.sha || null;

    const { data: treeData } = await octokit.rest.git.getTree({
        owner,
        repo,
        tree_sha: commitSha || targetBranch,
        recursive: "1",
    });

    const candidates = (treeData.tree || [])
        .filter(
            (item) =>
                item.type === "blob" &&
                item.path &&
                item.sha &&
                (item.size ?? 0) <= MAX_FILE_BYTES &&
                shouldIncludeFile(item.path)
        )
        .sort((a, b) => scoreFilePriority(a.path) - scoreFilePriority(b.path))
        .slice(0, MAX_FILES_PER_REPO);

    const files = [];
    for (let i = 0; i < candidates.length; i += BLOB_CONCURRENCY) {
        const batch = candidates.slice(i, i + BLOB_CONCURRENCY);
        const fetched = await Promise.all(
            batch.map(async (item) => {
                const { data: blob } = await octokit.rest.git.getBlob({
                    owner,
                    repo,
                    file_sha: item.sha,
                });

                if (blob.encoding !== "base64" || !blob.content) {
                    return null;
                }

                const content = Buffer.from(blob.content, "base64").toString("utf8");
                if (content.includes("\u0000") || !content.trim()) {
                    return null;
                }

                return {
                    path: item.path,
                    sha: item.sha,
                    size: item.size ?? content.length,
                    content,
                };
            })
        );

        for (const file of fetched) {
            if (file) files.push(file);
        }
    }

    return {
        repoMeta: {
            githubRepoId: repoData.id,
            owner: repoData.owner.login,
            name: repoData.name,
            fullName: repoData.full_name,
            defaultBranch: targetBranch,
            isPrivate: repoData.private,
            commitSha,
        },
        truncated: Boolean(treeData.truncated),
        files,
    };
}

/**
 * Splits scanned repository files into LangChain Documents using language-aware splitters.
 */
export async function splitRepoFilesIntoDocuments({ files, repoFullName, branch }) {
    const splitterCache = new Map();
    const defaultSplitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1200,
        chunkOverlap: 200,
    });

    function getSplitterForPath(filePath) {
        const ext = path.posix.extname(filePath).toLowerCase();
        const language = EXTENSION_TO_LANGUAGE[ext];
        if (!language) {
            return defaultSplitter;
        }
        if (!splitterCache.has(language)) {
            splitterCache.set(
                language,
                RecursiveCharacterTextSplitter.fromLanguage(language, {
                    chunkSize: 1200,
                    chunkOverlap: 200,
                })
            );
        }
        return splitterCache.get(language);
    }

    const allDocuments = [];
    for (const file of files) {
        const splitter = getSplitterForPath(file.path);
        const ext = path.posix.extname(file.path).toLowerCase();
        const rawDoc = new Document({
            pageContent: file.content,
            metadata: {
                repoFullName,
                branch,
                filePath: file.path,
                language: EXTENSION_TO_LANGUAGE[ext] || "text",
            },
        });

        const chunks = await splitter.splitDocuments([rawDoc]);
        chunks.forEach((chunk, index) => {
            chunk.metadata = {
                ...chunk.metadata,
                chunkIndex: index,
            };
            chunk.pageContent = `File: ${file.path}\n\n${chunk.pageContent}`;
            allDocuments.push(chunk);
        });
    }

    return allDocuments;
}
