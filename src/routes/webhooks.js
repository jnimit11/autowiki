import crypto from "node:crypto";
import express, { Router } from "express";
import { prisma as defaultPrisma } from "../lib/prisma.js";
import { safeEqual } from "../lib/crypto.js";
import { inngest as defaultInngest, INNGEST_EVENTS } from "../inngest/index.js";
import { createWebhookRateLimiter } from "../lib/rateLimit.js";
import { resolveWebhookBodyLimit } from "../lib/security.js";

const GITHUB_DELIVERY_ID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEFAULT_WEBHOOK_PROCESSING_LEASE_MS = 5 * 60 * 1000;
export const DEFAULT_WEBHOOK_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function parsePositiveInt(value, fallback) {
    if (value === undefined || value === null || value === "") {
        return fallback;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.floor(parsed);
}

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

export function normalizeGitHubDeliveryId(headerValue) {
    if (typeof headerValue !== "string") {
        return null;
    }
    const trimmed = headerValue.trim().toLowerCase();
    return GITHUB_DELIVERY_ID_RE.test(trimmed) ? trimmed : null;
}

/**
 * Durable PostgreSQL-backed GitHub delivery claim, lease-recovery, and retention store.
 *
 * Concurrency & recovery guarantees:
 * - New deliveries are claimed atomically via Prisma insert (`WebhookDelivery.deliveryId` PK).
 * - Unique constraint conflicts (`P2002`) attempt an atomic conditional takeover (`updateMany`)
 *   only when an existing `PROCESSING` lease has expired (`processingStartedAt <= now - leaseMs`)
 *   or its retention deadline has elapsed (`expiresAt <= now`).
 * - Active concurrent deliveries (`PROCESSING` with fresh lease) and valid `COMPLETED` records
 *   are not overwritten and return duplicate status cleanly.
 * - Transient downstream errors release only the caller's own active lease
 *   (`status: "PROCESSING"` + matching `processingStartedAt`) so GitHub retries succeed.
 *
 * Retention policy:
 * - Records set `expiresAt` to `received/completed + retentionMs` (default 7 days).
 * - Request handling does not perform unbounded table sweeps; operators should periodically purge
 *   expired rows with: `DELETE FROM "WebhookDelivery" WHERE "expiresAt" <= NOW();`.
 */
export function createPrismaDeliveryStore({
    prisma = defaultPrisma,
    leaseMs = parsePositiveInt(
        process.env.GITHUB_WEBHOOK_PROCESSING_LEASE_MS,
        DEFAULT_WEBHOOK_PROCESSING_LEASE_MS
    ),
    retentionMs = parsePositiveInt(
        process.env.GITHUB_WEBHOOK_REPLAY_TTL_MS,
        DEFAULT_WEBHOOK_RETENTION_MS
    ),
    now = () => new Date(),
} = {}) {
    return {
        async tryClaim({ deliveryId, eventName }) {
            const claimTimestamp = now();
            const expiresAt = new Date(claimTimestamp.getTime() + retentionMs);
            const staleCutoff = new Date(claimTimestamp.getTime() - leaseMs);

            try {
                await prisma.webhookDelivery.create({
                    data: {
                        deliveryId,
                        eventName,
                        status: "PROCESSING",
                        processingStartedAt: claimTimestamp,
                        completedAt: null,
                        expiresAt,
                    },
                });
                return { claimed: true, claimTimestamp, expiresAt };
            } catch (error) {
                if (error?.code !== "P2002") {
                    throw error;
                }
            }

            const reclaimed = await prisma.webhookDelivery.updateMany({
                where: {
                    deliveryId,
                    OR: [
                        {
                            status: "PROCESSING",
                            processingStartedAt: { lte: staleCutoff },
                        },
                        {
                            expiresAt: { lte: claimTimestamp },
                        },
                    ],
                },
                data: {
                    eventName,
                    status: "PROCESSING",
                    processingStartedAt: claimTimestamp,
                    completedAt: null,
                    expiresAt,
                },
            });

            if (reclaimed.count > 0) {
                return { claimed: true, claimTimestamp, expiresAt, recovered: true };
            }

            const existing = await prisma.webhookDelivery.findUnique({
                where: { deliveryId },
                select: { status: true },
            });

            return {
                claimed: false,
                inProgress: existing?.status === "PROCESSING",
            };
        },

        async markCompleted({ deliveryId, claimTimestamp }) {
            const completedAt = now();
            const expiresAt = new Date(completedAt.getTime() + retentionMs);

            await prisma.webhookDelivery.updateMany({
                where: {
                    deliveryId,
                    status: "PROCESSING",
                    processingStartedAt: claimTimestamp,
                },
                data: {
                    status: "COMPLETED",
                    completedAt,
                    expiresAt,
                },
            });
        },

        async releaseClaim({ deliveryId, claimTimestamp }) {
            await prisma.webhookDelivery.deleteMany({
                where: {
                    deliveryId,
                    status: "PROCESSING",
                    processingStartedAt: claimTimestamp,
                },
            });
        },
    };
}

export function createGithubWebhookHandler(deps = {}) {
    const db = deps.prisma ?? defaultPrisma;
    const inngestClient = deps.inngest ?? defaultInngest;
    const deliveryStore =
        deps.deliveryStore ??
        createPrismaDeliveryStore({
            prisma: db,
            ...(deps.leaseMs !== undefined ? { leaseMs: deps.leaseMs } : {}),
            ...(deps.retentionMs !== undefined ? { retentionMs: deps.retentionMs } : {}),
            ...(deps.now ? { now: deps.now } : {}),
        });
    const getSecret = deps.getSecret ?? (() => process.env.GITHUB_WEBHOOK_SECRET);

    return async (req, res, next) => {
        const secret = getSecret();
        if (!secret) {
            return res.status(500).json({
                error: "GITHUB_WEBHOOK_SECRET is not configured.",
            });
        }

        const signature = req.get("x-hub-signature-256");
        if (!verifyGitHubWebhookSignature(req.body, signature, secret)) {
            return res.status(401).json({ error: "Invalid GitHub webhook signature." });
        }

        const deliveryId = normalizeGitHubDeliveryId(req.get("x-github-delivery"));
        if (!deliveryId) {
            return res.status(400).json({
                error: "Missing or invalid X-GitHub-Delivery header.",
            });
        }

        const eventName = req.get("x-github-event") || "unknown";

        let payload = null;
        if (eventName === "push") {
            try {
                payload = JSON.parse(req.body.toString("utf8"));
            } catch {
                return res.status(400).json({ error: "Invalid JSON payload." });
            }
        }

        let claim;
        try {
            claim = await deliveryStore.tryClaim({ deliveryId, eventName });
        } catch (error) {
            return next(error);
        }

        if (!claim?.claimed) {
            return res.status(200).json({
                ok: true,
                duplicate: true,
                deliveryId,
                ...(claim?.inProgress ? { inProgress: true } : {}),
            });
        }

        try {
            if (eventName === "ping") {
                await deliveryStore.markCompleted({
                    deliveryId,
                    claimTimestamp: claim.claimTimestamp,
                });
                return res.json({ ok: true, pong: true, deliveryId });
            }

            if (eventName !== "push") {
                await deliveryStore.markCompleted({
                    deliveryId,
                    claimTimestamp: claim.claimTimestamp,
                });
                return res.json({
                    ok: true,
                    ignored: true,
                    event: eventName,
                    deliveryId,
                });
            }

            const githubRepoId = payload?.repository?.id;
            const ref = typeof payload?.ref === "string" ? payload.ref : "";
            const afterSha = typeof payload?.after === "string" ? payload.after : null;

            if (!githubRepoId || !ref.startsWith("refs/heads/")) {
                await deliveryStore.markCompleted({
                    deliveryId,
                    claimTimestamp: claim.claimTimestamp,
                });
                return res.json({ ok: true, ignored: true, deliveryId });
            }

            const branch = ref.slice("refs/heads/".length);

            const matchingRepos = await db.repository.findMany({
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
                await deliveryStore.markCompleted({
                    deliveryId,
                    claimTimestamp: claim.claimTimestamp,
                });
                return res.json({ ok: true, queued: 0, branch, deliveryId });
            }

            await db.repository.updateMany({
                where: { id: { in: reposToSync.map((r) => r.id) } },
                data: { status: "PENDING", errorMessage: null },
            });

            await inngestClient.send(
                reposToSync.map((repo) => ({
                    name: INNGEST_EVENTS.REPO_INDEX_REQUESTED,
                    data: {
                        repositoryId: repo.id,
                        userId: repo.userId,
                    },
                }))
            );

            await deliveryStore.markCompleted({
                deliveryId,
                claimTimestamp: claim.claimTimestamp,
            });

            return res.status(202).json({
                ok: true,
                queued: reposToSync.length,
                branch,
                commitSha: afterSha,
                deliveryId,
            });
        } catch (error) {
            try {
                await deliveryStore.releaseClaim({
                    deliveryId,
                    claimTimestamp: claim.claimTimestamp,
                });
            } catch {
                // Lease expiration guarantees eventual recovery even if release fails.
            }
            return next(error);
        }
    };
}

export function createWebhooksRouter(deps = {}) {
    const router = Router();
    const webhookRateLimiter = deps.rateLimiter ?? createWebhookRateLimiter();
    const rawBodyLimit = deps.bodyLimit ?? resolveWebhookBodyLimit();

    router.post(
        "/github",
        webhookRateLimiter,
        express.raw({ type: "application/json", limit: rawBodyLimit }),
        createGithubWebhookHandler(deps)
    );

    return router;
}

export default createWebhooksRouter();
