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
                    orderBy: { createdAt: "asc" },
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

router.post("/:id/chat", async (req, res, next) => {
    const question =
        typeof req.body?.question === "string" ? req.body.question.trim() : "";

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

        const result = await answerRepositoryQuestion({
            namespace: repository.pineconeNamespace,
            repoFullName: repository.fullName,
            question,
        });

        return res.json(result);
    } catch (error) {
        return next(error);
    }
});

export default router;
