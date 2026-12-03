import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { decryptText } from "../lib/crypto.js";
import { createUserOctokit } from "../lib/github.js";
import { parseRepoIdentifier } from "../lib/scanner.js";
import { answerRepositoryQuestion } from "../lib/rag.js";
import { inngest, INNGEST_EVENTS } from "../inngest/index.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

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

router.post("/index", async (req, res, next) => {
    let target;
    try {
        target = parseRepoIdentifier(req.body);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }

    try {
        const userRecord = await prisma.user.findUnique({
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

        const repository = await prisma.repository.upsert({
            where: {
                userId_fullName: {
                    userId: req.user.id,
                    fullName: ghRepo.full_name,
                },
            },
            update: {
                githubRepoId: ghRepo.id,
                owner: ghRepo.owner.login,
                name: ghRepo.name,
                defaultBranch,
                isPrivate: ghRepo.private,
                pineconeNamespace: namespace,
                status: "PENDING",
                errorMessage: null,
            },
            create: {
                githubRepoId: ghRepo.id,
                owner: ghRepo.owner.login,
                name: ghRepo.name,
                fullName: ghRepo.full_name,
                defaultBranch,
                isPrivate: ghRepo.private,
                pineconeNamespace: namespace,
                status: "PENDING",
                userId: req.user.id,
            },
        });

        const { ids } = await inngest.send({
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
});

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

router.post("/:id/chat", async (req, res, next) => {
    const question =
        typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const chatId =
        typeof req.body?.chatId === "string" && req.body.chatId.trim()
            ? req.body.chatId.trim()
            : null;

    if (!question) {
        return res.status(400).json({ error: "`question` is required." });
    }

    try {
        const repository = await prisma.repository.findFirst({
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
            chatSession = await prisma.chatSession.findFirst({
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
            chatSession = await prisma.chatSession.create({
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

        const [userMessage, assistantMessage] = await prisma.$transaction([
            prisma.chatMessage.create({
                data: {
                    chatSessionId: chatSession.id,
                    role: "USER",
                    content: question,
                },
            }),
            prisma.chatMessage.create({
                data: {
                    chatSessionId: chatSession.id,
                    role: "ASSISTANT",
                    content: result.answer,
                    sources: result.sources,
                },
            }),
            prisma.chatSession.update({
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
});

export default router;
