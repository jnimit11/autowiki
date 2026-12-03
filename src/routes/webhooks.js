import crypto from "node:crypto";
import express, { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { safeEqual } from "../lib/crypto.js";
import { inngest, INNGEST_EVENTS } from "../inngest/index.js";

const router = Router();

export function verifyGitHubWebhookSignature(rawBody, signatureHeader, secret) {
    if (!secret || !signatureHeader || !Buffer.isBuffer(rawBody)) {
        return false;
    }

    const expected = `sha256=${crypto
        .createHmac("sha256", secret)
        .update(rawBody)
        .digest("hex")}`;

    return safeEqual(expected, String(signatureHeader));
}

router.post(
    "/github",
    express.raw({ type: "application/json" }),
    async (req, res, next) => {
        const secret = process.env.GITHUB_WEBHOOK_SECRET;
        if (!secret) {
            return res.status(500).json({
                error: "GITHUB_WEBHOOK_SECRET is not configured.",
            });
        }

        const signature = req.get("x-hub-signature-256");
        if (!verifyGitHubWebhookSignature(req.body, signature, secret)) {
            return res.status(401).json({ error: "Invalid GitHub webhook signature." });
        }

        const eventName = req.get("x-github-event");
        if (eventName === "ping") {
            return res.json({ ok: true, pong: true });
        }

        if (eventName !== "push") {
            return res.json({ ok: true, ignored: true, event: eventName });
        }

        let payload;
        try {
            payload = JSON.parse(req.body.toString("utf8"));
        } catch {
            return res.status(400).json({ error: "Invalid JSON payload." });
        }

        const githubRepoId = payload?.repository?.id;
        const ref = typeof payload?.ref === "string" ? payload.ref : "";
        const afterSha = typeof payload?.after === "string" ? payload.after : null;

        if (!githubRepoId || !ref.startsWith("refs/heads/")) {
            return res.json({ ok: true, ignored: true });
        }

        const branch = ref.slice("refs/heads/".length);

        try {
            const matchingRepos = await prisma.repository.findMany({
                where: {
                    githubRepoId,
                    defaultBranch: branch,
                },
                select: {
                    id: true,
                    userId: true,
                    lastCommitSha: true,
                },
            });

            const reposToSync = matchingRepos.filter(
                (repo) => !afterSha || repo.lastCommitSha !== afterSha
            );

            if (reposToSync.length === 0) {
                return res.json({ ok: true, queued: 0, branch });
            }

            await prisma.repository.updateMany({
                where: { id: { in: reposToSync.map((r) => r.id) } },
                data: { status: "PENDING", errorMessage: null },
            });

            await inngest.send(
                reposToSync.map((repo) => ({
                    name: INNGEST_EVENTS.REPO_INDEX_REQUESTED,
                    data: {
                        repositoryId: repo.id,
                        userId: repo.userId,
                    },
                }))
            );

            return res.status(202).json({
                ok: true,
                queued: reposToSync.length,
                branch,
                commitSha: afterSha,
            });
        } catch (error) {
            return next(error);
        }
    }
);

export default router;
