import { NonRetriableError, RetryAfterError } from "inngest";
import { inngest } from "../client.js";
import { INNGEST_EVENTS } from "../events.js";
import { prisma } from "../../lib/prisma.js";
import { decryptText } from "../../lib/crypto.js";
import { clearPineconeNamespace, getPineconeVectorStore } from "../../lib/ai.js";
import {
    scanRepositoryFiles,
    splitRepoFilesIntoDocuments,
} from "../../lib/scanner.js";
import { generateRepositoryWikiPages } from "../../lib/rag.js";

function maybeWrapRateLimitError(error) {
    const status = error?.status;
    if (status === 403 || status === 429) {
        const retryAfterHeader = error?.response?.headers?.["retry-after"];
        const resetHeader = error?.response?.headers?.["x-ratelimit-reset"];

        if (retryAfterHeader) {
            const seconds = Number(retryAfterHeader);
            if (Number.isFinite(seconds) && seconds > 0) {
                throw new RetryAfterError(error.message, `${seconds}s`);
            }
        }

        if (resetHeader) {
            const resetAt = new Date(Number(resetHeader) * 1000);
            if (!Number.isNaN(resetAt.getTime()) && resetAt > new Date()) {
                throw new RetryAfterError(error.message, resetAt);
            }
        }
    }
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
        onFailure: async ({ event, error }) => {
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
        },
    },
    async ({ event, step, logger }) => {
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

        logger.info("Scanning & embedding repository", {
            repositoryId: repoContext.id,
            fullName: repoContext.fullName,
        });

        const summary = await step.run("scan-embed-and-generate-wiki", async () => {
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

            const documents = await splitRepoFilesIntoDocuments({
                files: scanResult.files,
                repoFullName: repoContext.fullName,
                branch: scanResult.repoMeta.defaultBranch,
            });

            await clearPineconeNamespace(repoContext.namespace);

            if (documents.length > 0) {
                const vectorStore = await getPineconeVectorStore(repoContext.namespace);
                await vectorStore.addDocuments(documents);
            }

            const wikiPages = await generateRepositoryWikiPages({
                repoFullName: repoContext.fullName,
                branch: scanResult.repoMeta.defaultBranch,
                files: scanResult.files,
            });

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
                fileCount: scanResult.files.length,
                chunkCount: documents.length,
                wikiPageCount: wikiPages.length,
                namespace: repoContext.namespace,
                defaultBranch: scanResult.repoMeta.defaultBranch,
                commitSha: scanResult.repoMeta.commitSha,
            };
        });

        await step.run("mark-repository-ready", async () => {
            await prisma.repository.update({
                where: { id: repoContext.id },
                data: {
                    status: "READY",
                    defaultBranch: summary.defaultBranch,
                    pineconeNamespace: summary.namespace,
                    fileCount: summary.fileCount,
                    chunkCount: summary.chunkCount,
                    lastCommitSha: summary.commitSha,
                    errorMessage: null,
                    lastIndexedAt: new Date(),
                },
            });
        });

        return {
            repositoryId: repoContext.id,
            fullName: repoContext.fullName,
            ...summary,
        };
    }
);
