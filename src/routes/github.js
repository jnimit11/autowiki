import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { decryptText } from "../lib/crypto.js";
import { listUserRepositories } from "../lib/github.js";
import { requireAuth } from "../middleware/auth.js";
import { createGithubRateLimiter } from "../lib/rateLimit.js";

const router = Router();
const githubRateLimiter = createGithubRateLimiter();

router.get("/repos", requireAuth, githubRateLimiter, async (req, res, next) => {
    try {
        const record = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: { githubAccessToken: true },
        });

        if (!record?.githubAccessToken) {
            return res.status(401).json({
                error: "GitHub account is not connected. Please sign in with GitHub again.",
            });
        }

        const page = Math.max(1, Number(req.query.page) || 1);
        const perPage = Math.min(100, Math.max(1, Number(req.query.perPage) || 30));

        const accessToken = decryptText(record.githubAccessToken);
        const repos = await listUserRepositories(accessToken, { page, perPage });

        return res.json({ repos, page, perPage });
    } catch (error) {
        if (error?.status === 401) {
            return res.status(401).json({
                error: "GitHub authorization expired or revoked. Please sign in again.",
            });
        }
        return next(error);
    }
});

export default router;
