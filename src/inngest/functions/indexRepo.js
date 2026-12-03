import { NonRetriableError } from "inngest";
import { inngest } from "../client.js";
import { INNGEST_EVENTS } from "../events.js";
import { prisma as defaultPrisma } from "../../lib/prisma.js";
import { decryptText as defaultDecryptText } from "../../lib/crypto.js";
import {
    clearPineconeNamespace as defaultClearPineconeNamespace,
    getEmbeddings as defaultGetEmbeddings,
    getPineconeVectorStore as defaultGetPineconeVectorStore,
} from "../../lib/ai.js";
import {
    EmbeddingValidationError,
    getEmbeddingBatchSize as defaultGetEmbeddingBatchSize,
    getEmbeddingConcurrency as defaultGetEmbeddingConcurrency,
    getExpectedEmbeddingDimension as defaultGetExpectedEmbeddingDimension,
    isPermanentGeminiError,
    maybeWrapRateLimitError,
    replaceNamespaceDocuments as defaultReplaceNamespaceDocuments,
} from "../../lib/embeddings.js";
import {
    scanRepositoryFiles as defaultScanRepositoryFiles,
    splitRepoFilesIntoDocuments as defaultSplitRepoFilesIntoDocuments,
} from "../../lib/scanner.js";
import { generateRepositoryWikiPages as defaultGenerateRepositoryWikiPages } from "../../lib/rag.js";

export function createIndexRepoFailureHandler({ prisma = defaultPrisma } = {}) {
    return async ({ event, error }) => {
        const repositoryId = event?.data?.event?.data?.repositoryId;
        if (!repositoryId) return;

        const message =
            error?.message ||
            event?.data?.error?.message ||
            "Repository indexing failed.";

        await prisma.repository.updateMany({
            where: { id: repositoryId },
            data: {
                status: "FAILED",
                errorMessage: String(message).slice(0, 1000),
            },
        });
    };
}

export function createIndexRepoHandler(overrides = {}) {
    const prisma = overrides.prisma ?? defaultPrisma;
    const decryptText = overrides.decryptText ?? defaultDecryptText;
    const scanRepositoryFiles =
        overrides.scanRepositoryFiles ?? defaultScanRepositoryFiles;
    const splitRepoFilesIntoDocuments =
        overrides.splitRepoFilesIntoDocuments ?? defaultSplitRepoFilesIntoDocuments;
    const getEmbeddings = overrides.getEmbeddings ?? defaultGetEmbeddings;
    const getPineconeVectorStore =
        overrides.getPineconeVectorStore ?? defaultGetPineconeVectorStore;
    const replaceNamespaceDocuments =
        overrides.replaceNamespaceDocuments ?? defaultReplaceNamespaceDocuments;
    const clearPineconeNamespace =
        overrides.clearPineconeNamespace ?? defaultClearPineconeNamespace;
    const generateRepositoryWikiPages =
        overrides.generateRepositoryWikiPages ?? defaultGenerateRepositoryWikiPages;
    const getExpectedEmbeddingDimension =
        overrides.getExpectedEmbeddingDimension ?? defaultGetExpectedEmbeddingDimension;
    const getEmbeddingBatchSize =
        overrides.getEmbeddingBatchSize ?? defaultGetEmbeddingBatchSize;
    const getEmbeddingConcurrency =
        overrides.getEmbeddingConcurrency ?? defaultGetEmbeddingConcurrency;

    return async ({ event, step, logger }) => {
        const { repositoryId, userId } = event.data || {};
        if (!repositoryId || !userId) {
            throw new NonRetriableError("repositoryId and userId are required.");
        }

        const repoContext = await step.run("mark-repository-indexing", async () => {
            const repository = await prisma.repository.findFirst({
                where: { id: repositoryId, userId },
                include: {
                    user: {
                        select: { githubAccessToken: true },
                    },
                },
            });

            if (!repository) {
                throw new NonRetriableError(`Repository ${repositoryId} not found.`);
            }
            if (!repository.user?.githubAccessToken) {
                throw new NonRetriableError("User does not have a connected GitHub token.");
            }

            await prisma.repository.update({
                where: { id: repository.id },
                data: {
                    status: "INDEXING",
                    errorMessage: null,
                },
            });

            return {
                id: repository.id,
                owner: repository.owner,
                name: repository.name,
                fullName: repository.fullName,
                defaultBranch: repository.defaultBranch,
                namespace:
                    repository.pineconeNamespace ||
                    `user_${userId}_repo_${repository.githubRepoId}`,
            };
        });

        logger?.info?.("Scanning & embedding repository", {
            repositoryId: repoContext.id,
            fullName: repoContext.fullName,
        });

        const scanAndEmbedSummary = await step.run("scan-and-embed-repository", async () => {
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { githubAccessToken: true },
            });
            if (!user?.githubAccessToken) {
                throw new NonRetriableError("User GitHub token is missing.");
            }

            const accessToken = decryptText(user.githubAccessToken);

            let scanResult;
            try {
                scanResult = await scanRepositoryFiles({
                    accessToken,
                    owner: repoContext.owner,
                    repo: repoContext.name,
                    branch: repoContext.defaultBranch,
                });
            } catch (error) {
                maybeWrapRateLimitError(error);
                if (error?.status === 404 || error?.status === 401) {
                    throw new NonRetriableError(error.message);
                }
                throw error;
            }

            const scannedFiles = Array.isArray(scanResult?.files)
                ? scanResult.files
                : [];
            const documents =
                scannedFiles.length > 0
                    ? await splitRepoFilesIntoDocuments({
                          files: scannedFiles,
                          repoFullName: repoContext.fullName,
                          branch: scanResult.repoMeta?.defaultBranch || repoContext.defaultBranch,
                      })
                    : [];

            // Reject empty scans before touching Pinecone, wiki generation, or READY status.
            // Note: valid large repos with `truncated: true` and >0 files/documents proceed normally.
            if (scannedFiles.length === 0 || documents.length === 0) {
                const detail = scanResult?.truncated
                    ? "No eligible source files were found (repository tree was truncated by GitHub and yielded zero indexable files)."
                    : "No eligible source files or indexable content were found in this repository.";
                throw new NonRetriableError(detail);
            }

            const embeddings = getEmbeddings({ maxRetries: 0 });
            const vectorStore = await getPineconeVectorStore(
                repoContext.namespace,
                embeddings
            );

            try {
                await replaceNamespaceDocuments({
                    documents,
                    namespace: repoContext.namespace,
                    embeddings,
                    vectorStore,
                    clearNamespace: clearPineconeNamespace,
                    expectedDimension: getExpectedEmbeddingDimension(),
                    batchSize: getEmbeddingBatchSize(),
                    concurrency: getEmbeddingConcurrency(),
                });
            } catch (error) {
                maybeWrapRateLimitError(error);
                if (error instanceof EmbeddingValidationError || error?.isTransient === false) {
                    throw new NonRetriableError(error.message);
                }
                throw error;
            }

            return {
                fileCount: scannedFiles.length,
                chunkCount: documents.length,
                namespace: repoContext.namespace,
                defaultBranch:
                    scanResult.repoMeta?.defaultBranch || repoContext.defaultBranch,
                commitSha: scanResult.repoMeta?.commitSha ?? null,
                // Keep step state compact: wiki generator only reads paths + first 18 excerpts.
                wikiFiles: scannedFiles.map((file, idx) => ({
                    path: file.path,
                    content: idx < 18 ? String(file.content ?? "").slice(0, 2800) : "",
                })),
            };
        });

        const wikiSummary = await step.run("generate-and-save-wiki", async () => {
            let wikiPages;
            try {
                wikiPages = await generateRepositoryWikiPages({
                    repoFullName: repoContext.fullName,
                    branch: scanAndEmbedSummary.defaultBranch,
                    files: scanAndEmbedSummary.wikiFiles,
                });
            } catch (error) {
                maybeWrapRateLimitError(error);
                if (isPermanentGeminiError(error)) {
                    throw new NonRetriableError(error.message);
                }
                throw error;
            }

            if (wikiPages.length > 0) {
                const generatedSlugs = wikiPages.map((page) => page.slug);
                await prisma.$transaction([
                    prisma.wikiPage.deleteMany({
                        where: {
                            repositoryId: repoContext.id,
                            slug: { notIn: generatedSlugs },
                        },
                    }),
                    ...wikiPages.map((page) =>
                        prisma.wikiPage.upsert({
                            where: {
                                repositoryId_slug: {
                                    repositoryId: repoContext.id,
                                    slug: page.slug,
                                },
                            },
                            update: {
                                title: page.title,
                                summary: page.summary,
                                order: page.order,
                                content: page.content,
                            },
                            create: {
                                repositoryId: repoContext.id,
                                slug: page.slug,
                                title: page.title,
                                summary: page.summary,
                                order: page.order,
                                content: page.content,
                            },
                        })
                    ),
                ]);
            }

            return {
                wikiPageCount: wikiPages.length,
            };
        });

        await step.run("mark-repository-ready", async () => {
            await prisma.repository.update({
                where: { id: repoContext.id },
                data: {
                    status: "READY",
                    defaultBranch: scanAndEmbedSummary.defaultBranch,
                    pineconeNamespace: scanAndEmbedSummary.namespace,
                    fileCount: scanAndEmbedSummary.fileCount,
                    chunkCount: scanAndEmbedSummary.chunkCount,
                    lastCommitSha: scanAndEmbedSummary.commitSha,
                    errorMessage: null,
                    lastIndexedAt: new Date(),
                },
            });
        });

        return {
            repositoryId: repoContext.id,
            fullName: repoContext.fullName,
            fileCount: scanAndEmbedSummary.fileCount,
            chunkCount: scanAndEmbedSummary.chunkCount,
            wikiPageCount: wikiSummary.wikiPageCount,
            namespace: scanAndEmbedSummary.namespace,
            defaultBranch: scanAndEmbedSummary.defaultBranch,
            commitSha: scanAndEmbedSummary.commitSha,
        };
    };
}

export const indexRepo = inngest.createFunction(
    {
        id: "index-repository",
        name: "Index Repository",
        triggers: [{ event: INNGEST_EVENTS.REPO_INDEX_REQUESTED }],
        retries: 3,
        concurrency: {
            limit: 1,
            key: "event.data.repositoryId",
        },
        onFailure: createIndexRepoFailureHandler(),
    },
    createIndexRepoHandler()
);
