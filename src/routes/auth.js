import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import {
    encryptText,
    generateRandomToken,
    hashToken,
    safeEqual,
} from "../lib/crypto.js";
import {
    fetchGitHubProfile,
    getGitHubOAuthApp,
    GITHUB_OAUTH_SCOPES,
} from "../lib/github.js";
import {
    getSessionCookieOptions,
    requireAuth,
    SESSION_COOKIE_NAME,
    SESSION_TTL_MS,
} from "../middleware/auth.js";
import { createAuthRateLimiter } from "../lib/rateLimit.js";
import { validateLogoutRequestOrigin } from "../lib/security.js";

const router = Router();
const authRateLimiter = createAuthRateLimiter();
const OAUTH_STATE_COOKIE = "autowiki_oauth_state";

function getStateCookieOptions() {
    return {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api/auth",
        maxAge: 10 * 60 * 1000,
    };
}

router.get("/github", authRateLimiter, (req, res, next) => {
    try {
        const oauthApp = getGitHubOAuthApp();
        const state = generateRandomToken(24);
        const redirectUrl =
            process.env.GITHUB_CALLBACK_URL ||
            `${req.protocol}://${req.get("host")}/api/auth/github/callback`;

        const { url } = oauthApp.getWebFlowAuthorizationUrl({
            state,
            redirectUrl,
            scopes: GITHUB_OAUTH_SCOPES,
        });

        res.cookie(OAUTH_STATE_COOKIE, state, getStateCookieOptions());
        return res.redirect(url);
    } catch (error) {
        return next(error);
    }
});

router.get("/github/callback", authRateLimiter, async (req, res, next) => {
    const storedState = req.cookies?.[OAUTH_STATE_COOKIE];
    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/api/auth" });

    if (req.query.error) {
        const message = String(req.query.error_description || req.query.error);
        if (process.env.FRONTEND_URL) {
            const redirectTarget = new URL(process.env.FRONTEND_URL);
            redirectTarget.searchParams.set("authError", message);
            return res.redirect(redirectTarget.toString());
        }
        return res.status(400).json({ error: message });
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!code || !safeEqual(state, storedState)) {
        return res.status(400).json({ error: "Invalid or expired OAuth state." });
    }

    try {
        const oauthApp = getGitHubOAuthApp();
        const { authentication } = await oauthApp.createToken({ code });
        const profile = await fetchGitHubProfile(authentication.token);
        const encryptedAccessToken = encryptText(authentication.token);
        const scope = Array.isArray(authentication.scopes)
            ? authentication.scopes.join(" ")
            : GITHUB_OAUTH_SCOPES.join(" ");

        const user = await prisma.user.upsert({
            where: { githubId: profile.githubId },
            update: {
                username: profile.username,
                name: profile.name,
                email: profile.email,
                avatarUrl: profile.avatarUrl,
                githubAccessToken: encryptedAccessToken,
                githubTokenScope: scope,
            },
            create: {
                githubId: profile.githubId,
                username: profile.username,
                name: profile.name,
                email: profile.email,
                avatarUrl: profile.avatarUrl,
                githubAccessToken: encryptedAccessToken,
                githubTokenScope: scope,
            },
        });

        const rawSessionToken = generateRandomToken(32);
        await prisma.session.create({
            data: {
                tokenHash: hashToken(rawSessionToken),
                userId: user.id,
                expiresAt: new Date(Date.now() + SESSION_TTL_MS),
            },
        });

        res.cookie(SESSION_COOKIE_NAME, rawSessionToken, getSessionCookieOptions());
        return res.redirect(process.env.FRONTEND_URL || "/");
    } catch (error) {
        return next(error);
    }
});

router.get("/me", requireAuth, (req, res) => {
    return res.json({ user: req.user });
});

export function createLogoutHandler(deps = {}) {
    const db = deps.prisma ?? prisma;
    const getEnv = deps.getEnv ?? (() => process.env);

    return async (req, res, next) => {
        const originCheck = validateLogoutRequestOrigin(req, getEnv());
        if (!originCheck.ok) {
            return res.status(originCheck.status).json({ error: originCheck.error });
        }

        try {
            const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
            if (rawToken) {
                await db.session.deleteMany({
                    where: { tokenHash: hashToken(rawToken) },
                });
            }

            res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
            return res.json({ ok: true });
        } catch (error) {
            return next(error);
        }
    };
}

router.post("/logout", authRateLimiter, createLogoutHandler());

export default router;
