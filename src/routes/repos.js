import { Router } from "express";
import { prisma as defaultPrisma } from "../lib/prisma.js";
import { decryptText as defaultDecryptText } from "../lib/crypto.js";
import { createUserOctokit as defaultCreateUserOctokit } from "../lib/github.js";
import { parseRepoIdentifier as defaultParseRepoIdentifier } from "../lib/scanner.js";
import {
    answerRepositoryQuestion as defaultAnswerRepositoryQuestion,
    MAX_CHAT_QUESTION_CHARS,
} from "../lib/rag.js";
import { inngest as defaultInngest, INNGEST_EVENTS } from "../inngest/index.js";
import { requireAuth } from "../middleware/auth.js";
import {
    createChatRateLimiter,
    createIndexRateLimiter,
} from "../lib/rateLimit.js";

const router = Router();
const prisma = defaultPrisma;

router.use(requireAuth);

function buildChatTitle(question) {
    const trimmed = question.replace(/\s+/g, " ").trim();
    return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
}

router.get("/", async (req, res, next) => {
    try {
        const repositories = await prisma.repository.findMany({
            where: { userId: req.user.id },
            orderBy: { updatedAt: "desc" },
        });
        return res.json({ repositories });
    } catch (error) {
        return next(error);
    }
});

router.get("/:id", async (req, res, next) => {
    try {
        const repository = await prisma.repository.findFirst({
            where: {
                id: req.params.id,
                userId: req.user.id,
            },
            include: {
                wikiPages: {
                    orderBy: { order: "asc" },
                },
                chatSessions: {
                    orderBy: { updatedAt: "desc" },
                    select: {
                        id: true,
                        title: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
            },
        });

        if (!repository) {
            return res.status(404).json({ error: "Repository not found." });
        }

        return res.json({ repository });
    } catch (error) {
        return next(error);
    }
});

async function claimExistingRepositoryForIndexing(db, existingRepo, repoKey, repoFields) {
    const updated = await db.repository.updateMany({
        where: {
            id: existingRepo.id,
            status: { notIn: ["PENDING", "INDEXING"] },
        },
        data: repoFields,
    });

    if (updated.count === 0) {
        const latest = await db.repository.findUnique({
            where: { userId_fullName: repoKey },
        });
        return {
            alreadyInProgress: true,
            repository: latest || existingRepo,
        };
    }

    const claimed = await db.repository.findUnique({
        where: { userId_fullName: repoKey },
    });
    return {
        alreadyInProgress: false,
        repository: claimed || { ...existingRepo, ...repoFields },
    };
}

export function createIndexRepoRouteHandler(deps = {}) {
    const db = deps.prisma ?? defaultPrisma;
    const decryptText = deps.decryptText ?? defaultDecryptText;
    const createUserOctokit = deps.createUserOctokit ?? defaultCreateUserOctokit;
    const parseRepoIdentifier = deps.parseRepoIdentifier ?? defaultParseRepoIdentifier;
    const inngestClient = deps.inngest ?? defaultInngest;

    return async (req, res, next) => {
        let target;
        try {
            target = parseRepoIdentifier(req.body);
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }

        try {
            const userRecord = await db.user.findUnique({
                where: { id: req.user.id },
                select: { githubAccessToken: true },
            });

            if (!userRecord?.githubAccessToken) {
                return res.status(401).json({
                    error: "GitHub account is not connected. Please sign in again.",
                });
            }

            const accessToken = decryptText(userRecord.githubAccessToken);
            const octokit = createUserOctokit(accessToken);

            let ghRepo;
            try {
                const response = await octokit.rest.repos.get({
                    owner: target.owner,
                    repo: target.repo,
                });
                ghRepo = response.data;
            } catch (error) {
                if (error?.status === 404) {
                    return res.status(404).json({
                        error: `Repository "${target.fullName}" not found or inaccessible.`,
                    });
                }
                if (error?.status === 401) {
                    return res.status(401).json({
                        error: "GitHub authorization expired or revoked. Please sign in again.",
                    });
                }
                throw error;
            }

            const namespace = `user_${req.user.id}_repo_${ghRepo.id}`;
            const defaultBranch = target.branch || ghRepo.default_branch || "main";
            const repoKey = {
                userId: req.user.id,
                fullName: ghRepo.full_name,
            };

            const existingRepo = await db.repository.findUnique({
                where: { userId_fullName: repoKey },
            });

            if (
                existingRepo &&
                (existingRepo.status === "PENDING" || existingRepo.status === "INDEXING")
            ) {
                return res.status(202).json({
                    queued: false,
                    alreadyInProgress: true,
                    repository: existingRepo,
                });
            }

            const repoFields = {
                githubRepoId: ghRepo.id,
                owner: ghRepo.owner.login,
                name: ghRepo.name,
                defaultBranch,
                isPrivate: ghRepo.private,
                pineconeNamespace: namespace,
                status: "PENDING",
                errorMessage: null,
            };

            let repository;
            if (existingRepo) {
                const claimResult = await claimExistingRepositoryForIndexing(
                    db,
                    existingRepo,
                    repoKey,
                    repoFields
                );
                if (claimResult.alreadyInProgress) {
                    return res.status(202).json({
                        queued: false,
                        alreadyInProgress: true,
                        repository: claimResult.repository,
                    });
                }
                repository = claimResult.repository;
            } else {
                try {
                    repository = await db.repository.create({
                        data: {
                            ...repoFields,
                            fullName: ghRepo.full_name,
                            userId: req.user.id,
                        },
                    });
                } catch (error) {
                    if (error?.code !== "P2002") {
                        throw error;
                    }

                    const racedRepo = await db.repository.findUnique({
                        where: { userId_fullName: repoKey },
                    });
                    if (!racedRepo) {
                        throw error;
                    }

                    if (
                        racedRepo.status === "PENDING" ||
                        racedRepo.status === "INDEXING"
                    ) {
                        return res.status(202).json({
                            queued: false,
                            alreadyInProgress: true,
                            repository: racedRepo,
                        });
                    }

                    const claimResult = await claimExistingRepositoryForIndexing(
                        db,
                        racedRepo,
                        repoKey,
                        repoFields
                    );
                    if (claimResult.alreadyInProgress) {
                        return res.status(202).json({
                            queued: false,
                            alreadyInProgress: true,
                            repository: claimResult.repository,
                        });
                    }
                    repository = claimResult.repository;
                }
            }

            const { ids } = await inngestClient.send({
                name: INNGEST_EVENTS.REPO_INDEX_REQUESTED,
                data: {
                    repositoryId: repository.id,
                    userId: req.user.id,
                },
            });

            return res.status(202).json({
                queued: true,
                repository,
                eventIds: ids,
            });
        } catch (error) {
            return next(error);
        }
    };
}

const indexRateLimiter = createIndexRateLimiter();
const chatRateLimiter = createChatRateLimiter();

router.post("/index", indexRateLimiter, createIndexRepoRouteHandler());

router.get("/:id/chats", async (req, res, next) => {
    try {
        const repository = await prisma.repository.findFirst({
            where: { id: req.params.id, userId: req.user.id },
            select: { id: true },
        });
        if (!repository) {
            return res.status(404).json({ error: "Repository not found." });
        }

        const chats = await prisma.chatSession.findMany({
            where: { repositoryId: repository.id, userId: req.user.id },
            orderBy: { updatedAt: "desc" },
            include: {
                _count: {
                    select: { messages: true },
                },
            },
        });

        return res.json({ chats });
    } catch (error) {
        return next(error);
    }
});

router.get("/:id/chats/:chatId", async (req, res, next) => {
    try {
        const chat = await prisma.chatSession.findFirst({
            where: {
                id: req.params.chatId,
                repositoryId: req.params.id,
                userId: req.user.id,
            },
            include: {
                messages: {
                    orderBy: { createdAt: "asc" },
                },
            },
        });

        if (!chat) {
            return res.status(404).json({ error: "Chat session not found." });
        }

        return res.json({ chat });
    } catch (error) {
        return next(error);
    }
});

router.delete("/:id/chats/:chatId", async (req, res, next) => {
    try {
        const deleted = await prisma.chatSession.deleteMany({
            where: {
                id: req.params.chatId,
                repositoryId: req.params.id,
                userId: req.user.id,
            },
        });

        if (deleted.count === 0) {
            return res.status(404).json({ error: "Chat session not found." });
        }

        return res.json({ ok: true });
    } catch (error) {
        return next(error);
    }
});

export function createPostChatHandler(deps = {}) {
    const db = deps.prisma ?? defaultPrisma;
    const answerRepositoryQuestion =
        deps.answerRepositoryQuestion ?? defaultAnswerRepositoryQuestion;

    return async (req, res, next) => {
        const question =
            typeof req.body?.question === "string" ? req.body.question.trim() : "";
        const chatId =
            typeof req.body?.chatId === "string" && req.body.chatId.trim()
                ? req.body.chatId.trim()
                : null;

        if (!question) {
            return res.status(400).json({ error: "`question` is required." });
        }
        if (question.length > MAX_CHAT_QUESTION_CHARS) {
            return res.status(400).json({
                error: `\`question\` must not exceed ${MAX_CHAT_QUESTION_CHARS} characters.`,
            });
        }

        try {
            const repository = await db.repository.findFirst({
                where: {
                    id: req.params.id,
                    userId: req.user.id,
                },
            });

            if (!repository) {
                return res.status(404).json({ error: "Repository not found." });
            }
            if (repository.status !== "READY" || !repository.pineconeNamespace) {
                return res.status(409).json({
                    error: `Repository is not ready for chat (current status: ${repository.status}).`,
                });
            }

            let chatSession;
            let history = [];

            if (chatId) {
                chatSession = await db.chatSession.findFirst({
                    where: {
                        id: chatId,
                        repositoryId: repository.id,
                        userId: req.user.id,
                    },
                    include: {
                        messages: {
                            orderBy: { createdAt: "asc" },
                            take: 20,
                        },
                    },
                });

                if (!chatSession) {
                    return res.status(404).json({ error: "Chat session not found." });
                }
                history = chatSession.messages;
            } else {
                chatSession = await db.chatSession.create({
                    data: {
                        title: buildChatTitle(question),
                        repositoryId: repository.id,
                        userId: req.user.id,
                    },
                });
            }

            const result = await answerRepositoryQuestion({
                namespace: repository.pineconeNamespace,
                repoFullName: repository.fullName,
                question,
                history,
            });

            const [userMessage, assistantMessage] = await db.$transaction([
                db.chatMessage.create({
                    data: {
                        chatSessionId: chatSession.id,
                        role: "USER",
                        content: question,
                    },
                }),
                db.chatMessage.create({
                    data: {
                        chatSessionId: chatSession.id,
                        role: "ASSISTANT",
                        content: result.answer,
                        sources: result.sources,
                    },
                }),
                db.chatSession.update({
                    where: { id: chatSession.id },
                    data: { updatedAt: new Date() },
                }),
            ]);

            return res.json({
                chatId: chatSession.id,
                answer: result.answer,
                sources: result.sources,
                userMessage,
                assistantMessage,
            });
        } catch (error) {
            return next(error);
        }
    };
}

router.post("/:id/chat", chatRateLimiter, createPostChatHandler());

export default router;
