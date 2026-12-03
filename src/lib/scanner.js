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

const GITHUB_OWNER_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO_REGEX = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const ALLOWED_GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);

function validateBranchName(branch) {
    if (
        branch.length > 255 ||
        branch.startsWith("/") ||
        branch.endsWith("/") ||
        branch.startsWith("-") ||
        branch.endsWith(".lock") ||
        branch.includes("..") ||
        branch.includes("//") ||
        branch.includes("@{") ||
        /[\x00-\x20\x7f~^:?*[\\]/.test(branch)
    ) {
        throw new Error("Invalid Git branch name.");
    }
    return branch;
}

function validateOwnerAndRepo(owner, repo) {
    if (!GITHUB_OWNER_REGEX.test(owner) || !GITHUB_REPO_REGEX.test(repo)) {
        throw new Error(
            "Invalid GitHub repository owner or name."
        );
    }
    return { owner, repo, fullName: `${owner}/${repo}` };
}

/**
 * Parses and strictly validates `{ fullName }`, `{ owner, repo }`, or `{ repoUrl }`
 * (github.com / www.github.com only) into `{ owner, repo, fullName, branch? }`.
 */
export function parseRepoIdentifier(input = {}) {
    let branch;
    if (input.branch !== undefined && input.branch !== null) {
        if (typeof input.branch !== "string") {
            throw new Error("Invalid Git branch name.");
        }
        const trimmedBranch = input.branch.trim();
        if (trimmedBranch) {
            branch = validateBranchName(trimmedBranch);
        }
    }

    const candidateFull = input.fullName || input.repoFullName;
    if (typeof candidateFull === "string" && candidateFull.trim()) {
        const cleaned = candidateFull.trim().replace(/\.git$/i, "");
        const parts = cleaned.split("/");
        if (parts.length !== 2) {
            throw new Error(
                'Provide `fullName` ("owner/repo"), `owner` + `repo`, or a valid `repoUrl`.'
            );
        }
        const validated = validateOwnerAndRepo(parts[0], parts[1]);
        return { ...validated, branch };
    }

    if (typeof input.owner === "string" && typeof input.repo === "string") {
        const owner = input.owner.trim();
        const repo = input.repo.trim().replace(/\.git$/i, "");
        if (owner && repo) {
            const validated = validateOwnerAndRepo(owner, repo);
            return { ...validated, branch };
        }
    }

    if (typeof input.repoUrl === "string" && input.repoUrl.trim()) {
        let parsed;
        try {
            parsed = new URL(input.repoUrl.trim());
        } catch {
            throw new Error("Invalid GitHub repository URL.");
        }

        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            throw new Error("Repository URL must use https or http protocol.");
        }
        if (parsed.username || parsed.password) {
            throw new Error("Repository URL must not contain embedded credentials.");
        }
        if (!ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase()) || parsed.port) {
            throw new Error(
                "Repository URL must point to github.com or www.github.com."
            );
        }
        if (parsed.search || parsed.hash) {
            throw new Error(
                "Repository URL must not include query parameters or URL fragments."
            );
        }

        const pathOnly = parsed.pathname.replace(/^\/+|\/+$/g, "");
        const parts = pathOnly.split("/");
        if (parts.length !== 2) {
            throw new Error(
                "Repository URL must point directly to a GitHub repository (github.com/owner/repo)."
            );
        }

        const owner = parts[0];
        const repo = parts[1].replace(/\.git$/i, "");
        const validated = validateOwnerAndRepo(owner, repo);
        return { ...validated, branch };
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
